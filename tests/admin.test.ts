import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, companies, enrollments, simulations, tierChangeLogs } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import * as admin from "@/server/admin";
import * as b from "@/server/simulations";
import { updateCompanyProfile, uploadVerificationDoc } from "@/server/companies";
import { actor, expectUserError, fakeFile } from "./helpers/actors";
import { placeholderPdf } from "../db/seed-files";

let adminA: Actor, ferrow: Actor, tolani: Actor, owode: Actor, student: Actor;
beforeAll(async () => {
  [adminA, ferrow, tolani, owode, student] = await Promise.all(["admin", "ferrow", "tolani", "owode", "free"].map(actor));
});

async function submittedSim(a: Actor, proposedTier = "PLUS") {
  const id = await b.createSimulation(a, {
    title: `Admin test simulation ${Math.random().toString(36).slice(2, 7)}`,
    summary: "A short summary line",
    overview: "An overview that is definitely longer than thirty characters.",
    skills: "Excel",
    estimatedHours: "2",
    difficulty: "BEGINNER",
    proposedTier,
  });
  const m = await b.addModule(a, id, { title: "Work" });
  await b.updateModule(a, m, { title: "Work", briefing: "A briefing long enough to pass.", videoUrl: "", estimatedMins: "20" });
  await b.updateTask(a, m, { type: "WRITTEN", prompt: "Write a short memo please.", modelAnswer: "A memo." });
  await b.addCriterion(a, m, { title: "Clarity", maxScore: "4" });
  await b.submitForApproval(a, id);
  return id;
}

const cleanup: string[] = [];
const getSim = (id: string) => db.query.simulations.findFirst({ where: eq(simulations.id, id) });

describe("admin: simulation approval", () => {
  it("only admins can approve, send back, change tiers or archive", async () => {
    const id = await submittedSim(ferrow);
    cleanup.push(id);
    for (const who of [ferrow, tolani, student]) {
      await expectUserError(admin.approveSimulation(who, id, { tier: "PLUS" }), "forbidden");
      await expectUserError(admin.requestChanges(who, id, { note: "Please fix the briefing text." }), "forbidden");
      await expectUserError(admin.changeTier(who, id, { tier: "PRO", reason: "because" }), "forbidden");
      await expectUserError(admin.setArchived(who, id, true), "forbidden");
    }
    expect((await getSim(id))?.status).toBe("SUBMITTED");
  });

  it("approves as proposed: publishes, logs the decision, sets 14-day Pro early access", async () => {
    const id = await submittedSim(ferrow, "PLUS");
    cleanup.push(id);
    await admin.approveSimulation(adminA, id, { tier: "PLUS", reason: "", earlyAccessDays: "14" });
    const sim = await getSim(id);
    expect(sim).toMatchObject({ status: "PUBLISHED", proposedTier: "PLUS", requiredTier: "PLUS" });
    const days = (sim!.earlyAccessUntil!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(14.1);
    const log = await db.query.tierChangeLogs.findFirst({ where: eq(tierChangeLogs.simulationId, id) });
    expect(log).toMatchObject({ fromTier: "PLUS", toTier: "PLUS", changedById: adminA.id });
    // Can't approve twice
    await expectUserError(admin.approveSimulation(adminA, id, { tier: "PLUS" }), "conflict");
  });

  it("overriding the tier needs a reason, and the override is logged and audited", async () => {
    const id = await submittedSim(tolani, "FREE");
    cleanup.push(id);
    await expectUserError(admin.approveSimulation(adminA, id, { tier: "PRO", reason: "" }), "invalid", /reason/);
    expect((await getSim(id))?.status).toBe("SUBMITTED");

    await admin.approveSimulation(adminA, id, { tier: "PRO", reason: "Five hours of advanced work", earlyAccessDays: "0" });
    const sim = await getSim(id);
    expect(sim).toMatchObject({ status: "PUBLISHED", proposedTier: "FREE", requiredTier: "PRO", earlyAccessUntil: null });
    const log = await db.query.tierChangeLogs.findFirst({ where: eq(tierChangeLogs.simulationId, id) });
    expect(log).toMatchObject({ fromTier: "FREE", toTier: "PRO", reason: "Five hours of advanced work" });
    const entry = await db.query.auditLogs.findFirst({
      where: and(eq(auditLogs.targetId, id), eq(auditLogs.action, "simulation.approved_with_tier_override")),
    });
    expect(entry?.actorId).toBe(adminA.id);
  });

  it("sends a simulation back with a note, after which the company can edit it again", async () => {
    const id = await submittedSim(ferrow);
    cleanup.push(id);
    await expectUserError(admin.requestChanges(adminA, id, { note: "short" }), "invalid");
    await admin.requestChanges(adminA, id, { note: "Module 1 needs a clearer briefing." });
    expect(await getSim(id)).toMatchObject({ status: "CHANGES_REQUESTED", reviewNote: "Module 1 needs a clearer briefing." });
    await b.updateOverview(ferrow, id, {
      title: "Now fixed per review", summary: "A short summary line",
      overview: "An overview that is definitely longer than thirty characters.",
      skills: "Excel", estimatedHours: "2", difficulty: "BEGINNER", proposedTier: "PLUS",
    });
    await b.submitForApproval(ferrow, id);
    expect((await getSim(id))?.status).toBe("SUBMITTED");
  });

  it("changing a live simulation's tier is logged and leaves enrolments alone", async () => {
    const live = (await db.query.simulations.findFirst({ where: eq(simulations.slug, "tolani-supply-chain-analysis") }))!;
    const before = await db.query.enrollments.findMany({ where: eq(enrollments.simulationId, live.id) });
    await expectUserError(admin.changeTier(adminA, live.id, { tier: "PRO", reason: "" }), "invalid");
    await admin.changeTier(adminA, live.id, { tier: "PRO", reason: "Expanded content" });
    expect((await getSim(live.id))?.requiredTier).toBe("PRO");
    const logs = await db.query.tierChangeLogs.findMany({ where: eq(tierChangeLogs.simulationId, live.id), orderBy: (t, { desc }) => desc(t.createdAt) });
    expect(logs[0]).toMatchObject({ fromTier: "PLUS", toTier: "PRO", reason: "Expanded content" });
    const after = await db.query.enrollments.findMany({ where: eq(enrollments.simulationId, live.id) });
    expect(after).toEqual(before); // tierAtEnrollment untouched: grandfathering works off this
    await admin.changeTier(adminA, live.id, { tier: "PLUS", reason: "Restore for other tests" });
  });

  it("archives and restores live simulations", async () => {
    const live = (await db.query.simulations.findFirst({ where: eq(simulations.slug, "tolani-last-mile-routing") }))!;
    await admin.setArchived(adminA, live.id, true);
    expect((await getSim(live.id))?.status).toBe("ARCHIVED");
    await expectUserError(admin.setArchived(adminA, live.id, true), "conflict");
    await admin.setArchived(adminA, live.id, false);
    expect((await getSim(live.id))?.status).toBe("PUBLISHED");
  });
});

describe("admin: company verification", () => {
  const getCo = (id: string) => db.query.companies.findFirst({ where: eq(companies.id, id) });

  it("rejecting needs a note; verifying lets the company submit", async () => {
    await expectUserError(admin.decideCompany(ferrow, owode.companyId!, { decision: "verify" }), "forbidden");
    await expectUserError(admin.decideCompany(adminA, owode.companyId!, { decision: "reject", note: "" }), "invalid");
    await admin.decideCompany(adminA, owode.companyId!, { decision: "reject", note: "The CAC number doesn't match the document." });
    expect(await getCo(owode.companyId!)).toMatchObject({ verificationStatus: "REJECTED", verificationNote: "The CAC number doesn't match the document." });

    // Company re-uploads → back in the queue
    await uploadVerificationDoc(owode, fakeFile(placeholderPdf(["CAC"]), "cac.pdf", "application/pdf"));
    expect((await getCo(owode.companyId!))?.verificationStatus).toBe("PENDING");

    await admin.decideCompany(adminA, owode.companyId!, { decision: "verify" });
    const co = await getCo(owode.companyId!);
    expect(co).toMatchObject({ verificationStatus: "VERIFIED", verifiedById: adminA.id });
  });

  it("changing a verified company's name or CAC number sends it back for review", async () => {
    // owode was verified in the previous test
    const r = await updateCompanyProfile(owode, { name: "Owode Agritech Ltd", website: "", industry: "Agriculture", about: "", cacNumber: "RC3301877" });
    expect(r.reverified).toBe(true);
    expect((await getCo(owode.companyId!))?.verificationStatus).toBe("PENDING");
    const r2 = await updateCompanyProfile(ferrow, { name: "Ferrow Bank", website: "https://ferrow.example", industry: "Fintech", about: "Updated", cacNumber: "RC1180021" });
    expect(r2.reverified).toBe(false);
    expect((await getCo(ferrow.companyId!))?.verificationStatus).toBe("VERIFIED");
  });

  it("verification uploads need a CAC number and an allowed file", async () => {
    await expectUserError(uploadVerificationDoc(ferrow, fakeFile(placeholderPdf(["x"]), "cac.pdf")), "conflict", /already verified/);
    await expectUserError(uploadVerificationDoc(owode, fakeFile("hello", "cac.txt", "text/plain")), "invalid", /isn't allowed/);
  });
});

afterAll(async () => {
  for (const id of cleanup) await db.delete(simulations).where(eq(simulations.id, id));
  await db.$client.end();
});
