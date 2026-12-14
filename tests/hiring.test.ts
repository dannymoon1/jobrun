import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, consentRecords, jobs, passes, payments, plans, simulations, studentProfiles, subscriptions } from "@/db/schema";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import * as C from "@/server/candidates";
import { companyDashboard } from "@/server/dashboard";
import * as J from "@/server/jobs";
import { setRecruiterVisibility, updateProfile } from "@/server/profile";
import { actor, expectUserError } from "./helpers/actors";

let free: Actor, plus: Actor, pro: Actor, pass: Actor, expired: Actor, ferrow: Actor, tolani: Actor, brightcast: Actor, owode: Actor, adminA: Actor;
beforeAll(async () => {
  [free, plus, pro, pass, expired, ferrow, tolani, brightcast, owode, adminA] = await Promise.all(
    ["free", "plus", "pro", "pass", "expired", "ferrow", "tolani", "brightcast", "owode", "admin"].map(actor),
  );
});

const jobInput = (o: Record<string, string> = {}) => ({
  title: "Test role", type: "INTERNSHIP", location: "Abuja",
  description: "A description that is comfortably longer than thirty characters.", ...o,
});
const jobByTitle = async (t: string) => (await db.query.jobs.findFirst({ where: eq(jobs.title, t) }))!;
const simId = async (slug: string) => (await db.query.simulations.findFirst({ where: eq(simulations.slug, slug) }))!.id;

describe("posting roles", () => {
  it("only verified companies can open roles, and only with their own live simulations", async () => {
    await expectUserError(J.createJob(free, jobInput()), "forbidden");
    const owodeJob = await J.createJob(owode, jobInput({ title: "Owode field intern" }));
    await expectUserError(J.setJobStatus(owode, owodeJob, "OPEN"), "forbidden", /verified/);
    await expectUserError(J.createJob(tolani, jobInput({ simulationId: await simId("ferrow-customer-onboarding") })), "invalid", /your own/);
    await expectUserError(J.createJob(brightcast, jobInput({ simulationId: await simId("brightcast-brand-copywriting") })), "invalid", /live/);
    const id = await J.createJob(tolani, jobInput({ title: "Dispatch intern", simulationId: await simId("tolani-last-mile-routing"), requireCompletion: "on" }));
    await J.setJobStatus(tolani, id, "OPEN");
    await expectUserError(J.setJobStatus(ferrow, id, "CLOSED"), "not_found");
    await expectUserError(J.updateJob(ferrow, id, jobInput()), "not_found");
    expect((await db.query.jobs.findFirst({ where: eq(jobs.id, id) }))).toMatchObject({ status: "OPEN", requireCompletion: true, publishedAt: expect.any(Date) });
  });

  it("the public board shows open roles from verified companies only", async () => {
    const { rows } = await J.listOpenJobs({});
    const titles = rows.map((r) => r.title);
    expect(titles).toContain("Graduate Trainee: Retail Banking");
    expect(titles).not.toContain("Social Media Intern"); // draft
    expect(titles).not.toContain("Owode field intern"); // unverified + draft
    expect((await J.listOpenJobs({ type: "JOB", remote: true })).rows.map((r) => r.title)).toEqual(["Junior Frontend Developer"]);
    expect(await J.loadPublicJob((await jobByTitle("Social Media Intern")).id, null)).toBeNull();
  });
});

describe("applying", () => {
  it("needs consent, can't be repeated, and respects 'must complete the simulation'", async () => {
    const tolaniJob = await jobByTitle("Operations Intern (6 months)");
    await expectUserError(J.applyToJob(pass, tolaniJob.id, { coverNote: "Hi" }), "invalid", /share your profile/);
    await expectUserError(J.applyToJob(pass, tolaniJob.id, { consent: "on" }), "forbidden", /Finish/);
    await expectUserError(J.applyToJob(ferrow, tolaniJob.id, { consent: "on" }), "forbidden");

    const ferrowJob = await jobByTitle("Graduate Trainee: Retail Banking"); // linked but not required
    const id = await J.applyToJob(pass, ferrowJob.id, { consent: "on", coverNote: "Keen to learn." });
    await expectUserError(J.applyToJob(pass, ferrowJob.id, { consent: "on" }), "conflict");
    const app = await db.query.applications.findFirst({ where: eq(applications.id, id) });
    expect(app?.history).toEqual([expect.objectContaining({ status: "APPLIED", by: pass.id })]);
  });

  it("closed or expired roles don't take applications", async () => {
    const id = await J.createJob(ferrow, jobInput({ title: "Closing soon" }));
    await J.setJobStatus(ferrow, id, "OPEN");
    await db.update(jobs).set({ closesAt: new Date(Date.now() - 1000) }).where(eq(jobs.id, id));
    await expectUserError(J.applyToJob(pro, id, { consent: "on" }), "conflict");
    await expectUserError(J.setJobStatus(ferrow, id, "OPEN"), "invalid", /closing date/);
  });

  it("students can withdraw, but not after an offer", async () => {
    const ferrowJob = await jobByTitle("Graduate Trainee: Retail Banking");
    const id = await J.applyToJob(pro, ferrowJob.id, { consent: "on" });
    await expectUserError(J.withdrawApplication(plus, id), "not_found");
    await J.setApplicationStatus(ferrow, id, "OFFERED");
    await expectUserError(J.withdrawApplication(pro, id), "conflict");
    await J.setApplicationStatus(ferrow, id, "REJECTED");
    await J.withdrawApplication(pro, id);
    expect(await db.$count(applications, eq(applications.id, id))).toBe(0);
  });
});

describe("the pipeline", () => {
  it("moves through statuses with history; only the owning company can change them", async () => {
    const app = (await db.query.applications.findFirst({ where: eq(applications.userId, plus.id), with: { job: true } }))!; // Tolani intern
    await expectUserError(J.setApplicationStatus(ferrow, app.id, "SHORTLISTED"), "not_found");
    await expectUserError(J.setApplicationStatus(plus, app.id, "OFFERED"), "forbidden");
    await expectUserError(J.setApplicationStatus(tolani, app.id, "HIRED"), "invalid");
    for (const s of ["SHORTLISTED", "INTERVIEW", "OFFERED"]) await J.setApplicationStatus(tolani, app.id, s);
    const after = (await db.query.applications.findFirst({ where: eq(applications.id, app.id) }))!;
    expect(after.status).toBe("OFFERED");
    expect(after.history.map((h) => h.status)).toEqual(["APPLIED", "SHORTLISTED", "INTERVIEW", "OFFERED"]);
    await expectUserError(J.listApplicants(ferrow, app.jobId), "not_found");
    expect((await J.listApplicants(tolani, app.jobId)).map((a) => a.user.id)).toContain(plus.id);
  });

  it("dashboard numbers are scoped to the company", async () => {
    const d = await companyDashboard(tolani.companyId!);
    expect(d.perSim.map((s) => s.title).sort()).toEqual(["Logistics: Plan Last-Mile Deliveries in Lagos", "Supply Chain Data Analysis with Spreadsheets"].sort());
    const lastMile = d.perSim.find((s) => s.title.startsWith("Logistics"))!;
    expect(lastMile.enrolments).toBeGreaterThanOrEqual(1);
    expect(d.apps.OFFERED).toBeGreaterThanOrEqual(1);
    expect(d.totals.enrolments).toBe(d.perSim.reduce((a, s) => a + s.enrolments, 0));
  });
});

describe("candidate visibility (consent)", () => {
  it("search returns only students who opted in", async () => {
    const ids = (await C.searchCandidates(brightcast, {})).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining([free.id, plus.id, pro.id]));
    expect(ids).not.toContain(pass.id); // not opted in
    expect(ids).not.toContain(expired.id);
  });

  it("a company sees a non-opted-in student only after they apply to that company", async () => {
    await expectUserError(C.loadCandidate(brightcast, pass.id), "not_found");
    await expectUserError(C.shortlistAdd(brightcast, pass.id, {}), "not_found");
    const view = await C.loadCandidate(ferrow, pass.id); // pass applied to Ferrow above
    expect(view.email).toBe("pass@test.jobrun.dev");
    expect(view.applications).toHaveLength(1);
  });

  it("opted-in students' emails stay hidden until they apply; invitations go through us", async () => {
    const view = await C.loadCandidate(brightcast, plus.id);
    expect(view.email).toBeNull();
    const fe = await jobByTitle("Junior Frontend Developer");
    await C.inviteToApply(brightcast, plus.id, fe.id);
    await expectUserError(C.inviteToApply(brightcast, plus.id, (await jobByTitle("Operations Intern (6 months)")).id), "invalid");
  });

  it("companies only see review scores from their own simulations", async () => {
    const view = await C.loadCandidate(brightcast, free.id);
    expect(view.ownWork.every((w) => w.simTitle.includes("Landing") || w.simTitle.includes("Social") || w.simTitle.includes("Copywriting"))).toBe(true);
  });

  it("opting out removes a student from search and from shortlists (unless they applied)", async () => {
    await C.shortlistAdd(brightcast, pro.id, { note: "Strong frontend" });
    expect((await C.listShortlist(brightcast)).map((s) => s.userId)).toContain(pro.id);
    await setRecruiterVisibility(pro, false, "1.1.1.1");
    expect((await C.searchCandidates(brightcast, {})).map((c) => c.id)).not.toContain(pro.id);
    expect((await C.listShortlist(brightcast)).map((s) => s.userId)).not.toContain(pro.id);
    await expectUserError(C.loadCandidate(brightcast, pro.id), "not_found");
    const consent = await db.query.consentRecords.findFirst({
      where: and(eq(consentRecords.userId, pro.id), eq(consentRecords.type, "RECRUITER_VISIBILITY")),
      orderBy: (c, { desc }) => desc(c.grantedAt),
    });
    expect(consent?.withdrawnAt).not.toBeNull();
    await setRecruiterVisibility(pro, true, "1.1.1.1");
  });
});

describe("ranking ignores what students pay", () => {
  it("rankCandidates scores skills and completed work, nothing else", () => {
    const base = { profileSkills: [], completed: [], reviewPct: null, quizPct: null };
    const ranked = C.rankCandidates(
      [
        { ...base, userId: "a", profileSkills: ["Excel"] },
        { ...base, userId: "b", profileSkills: ["Excel", "SQL"] },
        { ...base, userId: "c", completed: [{ simulationId: "s", companyId: "co", skills: ["SQL"], completedAt: new Date() }] },
      ],
      { skills: ["sql"], companyId: "co" },
    );
    expect(ranked.map((r) => r.userId)).toEqual(["c", "b", "a"]);
  });

  it("upgrading a student to Pro changes neither their score nor their position", async () => {
    const q = { skills: "Excel, KYC" };
    const before = await C.searchCandidates(ferrow, q);
    const target = before.find((c) => c.id === free.id)!;
    expect(await getUserTier(free.id)).toBe("FREE");

    // Give the free student a Pro subscription
    const pro = (await db.query.plans.findFirst({ where: eq(plans.tier, "PRO") }))!;
    const [sub] = await db.insert(subscriptions).values({
      userId: free.id, planId: pro.id, status: "ACTIVE", currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
    }).returning();
    expect(await getUserTier(free.id)).toBe("PRO");

    const after = await C.searchCandidates(ferrow, q);
    expect(after.map((c) => [c.id, c.score])).toEqual(before.map((c) => [c.id, c.score]));
    expect(after.find((c) => c.id === free.id)?.score).toBe(target.score);

    // And a pass for someone else changes nothing either
    const [pay] = await db.insert(payments).values({ userId: plus.id, reference: `rank_${Date.now()}`, purpose: "PASS", planTier: "PRO", amountKobo: 900000, status: "SUCCESS" }).returning();
    await db.insert(passes).values({ userId: plus.id, planId: pro.id, startsAt: new Date(), endsAt: new Date(Date.now() + 86_400_000), paymentId: pay.id });
    expect((await C.searchCandidates(ferrow, q)).map((c) => [c.id, c.score])).toEqual(before.map((c) => [c.id, c.score]));
    await db.delete(passes).where(eq(passes.paymentId, pay.id));
    await db.delete(payments).where(eq(payments.id, pay.id));

    await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
  });
});

describe("student profile", () => {
  it("validates and saves; only students", async () => {
    await expectUserError(updateProfile(ferrow, { name: "X Y" }), "forbidden");
    await expectUserError(updateProfile(pass, { name: "Hauwa Musa", linkedinUrl: "javascript:alert(1)" }), "invalid");
    await updateProfile(pass, { name: "Hauwa Musa", headline: "Accountant in training", skills: "Excel, IFRS, Excel", graduationYear: "2027", state: "Kaduna" });
    const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, pass.id) });
    expect(p).toMatchObject({ headline: "Accountant in training", skills: ["Excel", "IFRS"], graduationYear: 2027 });
    expect(adminA.role).toBe("ADMIN");
  });
});

afterAll(async () => {
  await db.$client.end();
});
