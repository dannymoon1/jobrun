import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { applications, auditLogs, certificates, jobs, payments, plans, reviews, sessions, submissions, subscriptions, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { DrizzleAdapter } from "@/lib/auth/adapter";
import { paystack } from "@/lib/paystack";
import { setSuspended } from "@/server/admin-users";
import * as J from "@/server/jobs";
import * as L from "@/server/learning";
import { adminDeleteAccount, deleteOwnAccount, deletionBlocker, exportUserData } from "@/server/privacy";
import { saveReview } from "@/server/reviews";
import { actor, expectUserError, fakeFile } from "./helpers/actors";
import { placeholderPdf } from "../db/seed-files";

let adminA: Actor, owode: Actor, ferrow: Actor;
const disable = vi.spyOn(paystack, "disableSubscription");

beforeAll(async () => {
  [adminA, owode, ferrow] = await Promise.all(["admin", "owode", "ferrow"].map(actor));
  disable.mockResolvedValue({});
});

async function studentWithHistory(label: string) {
  const [u] = await db.insert(users).values({ email: `${label}-${Date.now()}@example.com`, name: `${label} Person`, role: "STUDENT", onboardedAt: new Date() }).returning();
  const a: Actor = { id: u.id, role: "STUDENT", companyId: null };
  // complete the free Tolani simulation (quiz, file, written) → certificate
  const sim = (await db.query.simulations.findFirst({ where: (s, { eq }) => eq(s.slug, "tolani-last-mile-routing") }))!;
  await L.enroll(a, sim.id);
  const mods = await db.query.modules.findMany({ where: (m, { eq }) => eq(m.simulationId, sim.id), orderBy: (m, { asc }) => asc(m.order), with: { task: { with: { questions: { with: { options: true } } } } } });
  await L.submitQuiz(a, mods[0].id, Object.fromEntries(mods[0].task!.questions.map((q) => [q.id, q.options.filter((o) => o.isCorrect).map((o) => o.id)])));
  await L.submitWork(a, mods[1].id, { file: fakeFile(placeholderPdf(["mine"]), "plan.pdf", "application/pdf") });
  const { certificateCode } = await L.submitWork(a, mods[2].id, { text: "A written answer that is definitely long enough." });
  // a paid subscription with a payment
  const plus = (await db.query.plans.findFirst({ where: eq(plans.tier, "PLUS") }))!;
  const [sub] = await db.insert(subscriptions).values({
    userId: u.id, planId: plus.id, status: "ACTIVE", paystackSubCode: `SUB_del_${u.id}`, paystackEmailToken: "tok", paystackCustomerCode: "CUS_del",
    currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000),
  }).returning();
  await db.insert(payments).values({ userId: u.id, subscriptionId: sub.id, reference: `del_${u.id}`, purpose: "SUBSCRIPTION", planTier: "PLUS", amountKobo: 500000, status: "SUCCESS", paidAt: new Date(), raw: { customer: { email: u.email } } });
  await db.insert(sessions).values({ sessionToken: `del-${u.id}`, userId: u.id, expires: new Date(Date.now() + 86_400_000) });
  return { a, email: u.email, certificateCode: certificateCode!, subCode: sub.paystackSubCode! };
}

describe("data export", () => {
  it("returns this person's data and nobody else's", async () => {
    const s = await studentWithHistory("export");
    const data = await exportUserData(s.a);
    expect(data.account?.email).toBe(s.email);
    expect(data.certificates.map((c) => c.code)).toContain(s.certificateCode);
    expect(data.submissions.length).toBe(3);
    expect(data.payments[0]).toMatchObject({ amountKobo: 500000 });
    expect(JSON.stringify(data)).not.toContain("plus@test.jobrun.dev");
    expect(JSON.stringify(data)).not.toContain("paystackEmailToken"); // no secrets
  });
});

describe("account deletion", () => {
  it("needs typed confirmation", async () => {
    const s = await studentWithHistory("confirm");
    await expectUserError(deleteOwnAccount(s.a, "yes"), "invalid", /DELETE/);
  });

  it("erases personal data, keeps anonymised payments, stops certificates verifying and stops billing", async () => {
    const s = await studentWithHistory("erase");
    const fileKey = (await db.query.submissions.findFirst({ where: and(eq(submissions.userId, s.a.id), isNotNull(submissions.fileKey)), columns: { fileKey: true } }))!.fileKey!;
    expect(existsSync(path.join(process.env.STORAGE_LOCAL_DIR!, fileKey))).toBe(true);

    await deleteOwnAccount(s.a, "delete");

    expect(await db.query.users.findFirst({ where: eq(users.id, s.a.id) })).toBeUndefined();
    expect(await L.loadCertificate(s.certificateCode)).toBeUndefined();
    expect(await db.$count(submissions, eq(submissions.userId, s.a.id))).toBe(0);
    expect(await db.$count(sessions, eq(sessions.userId, s.a.id))).toBe(0);
    expect(existsSync(path.join(process.env.STORAGE_LOCAL_DIR!, fileKey))).toBe(false);
    const pay = await db.query.payments.findFirst({ where: eq(payments.reference, `del_${s.a.id}`) });
    expect(pay).toMatchObject({ userId: null, raw: null, amountKobo: 500000, status: "SUCCESS" });
    expect(disable).toHaveBeenCalledWith(s.subCode, "tok");
    const log = await db.query.auditLogs.findFirst({ where: and(eq(auditLogs.targetId, s.a.id), eq(auditLogs.action, "privacy.account_deleted")) });
    expect(log?.data ?? null).toBeNull();
    expect(JSON.stringify(log)).not.toContain(s.email);
  });

  it("a company reviewer deleting their account keeps students' reviews", async () => {
    const s = await studentWithHistory("reviewed");
    // add a second Tolani member who reviews, then deletes their account
    const tolaniCo = (await db.query.companies.findFirst({ where: (c, { eq }) => eq(c.slug, "tolani-freight") }))!;
    const [rev] = await db.insert(users).values({ email: `reviewer-${Date.now()}@example.com`, role: "COMPANY", onboardedAt: new Date() }).returning();
    await db.insert((await import("@/db/schema")).companyMembers).values({ companyId: tolaniCo.id, userId: rev.id, role: "MEMBER" });
    const reviewer: Actor = { id: rev.id, role: "COMPANY", companyId: tolaniCo.id };
    const sub = (await db.query.submissions.findFirst({ where: and(eq(submissions.userId, s.a.id), eq(submissions.status, "SUBMITTED")), with: { task: { with: { criteria: true } } } }))!;
    await saveReview(reviewer, sub.id, Object.fromEntries(sub.task.criteria.map((c) => [`score_${c.id}`, "2"])));
    await deleteOwnAccount(reviewer, "DELETE");
    const kept = await db.query.reviews.findFirst({ where: eq(reviews.submissionId, sub.id) });
    expect(kept).toMatchObject({ reviewerId: null });
  });

  it("the only member of a company can't self-delete; admins can't delete themselves", async () => {
    expect(await deletionBlocker(owode.id)).toMatch(/only person/);
    await expectUserError(deleteOwnAccount(owode, "DELETE"), "conflict");
    await expectUserError(adminDeleteAccount(adminA, adminA.id, "DELETE"), "conflict");
    await expectUserError(adminDeleteAccount(ferrow, owode.id, "DELETE"), "forbidden");
  });

  it("admins can delete an account on request", async () => {
    const s = await studentWithHistory("byadmin");
    await adminDeleteAccount(adminA, s.a.id, "DELETE");
    expect(await db.query.users.findFirst({ where: eq(users.id, s.a.id) })).toBeUndefined();
    expect(await db.$count(certificates, eq(certificates.code, s.certificateCode))).toBe(0);
  });

  it("deleting an applicant removes their application", async () => {
    const s = await studentWithHistory("applicant");
    const job = (await db.query.jobs.findFirst({ where: eq(jobs.title, "Graduate Trainee: Retail Banking") }))!;
    const appId = await J.applyToJob(s.a, job.id, { consent: "on" });
    await deleteOwnAccount(s.a, "DELETE");
    expect(await db.$count(applications, eq(applications.id, appId))).toBe(0);
  });
});

describe("suspension", () => {
  it("signs the user out everywhere and blocks sessions until restored", async () => {
    const s = await studentWithHistory("suspend");
    await expectUserError(setSuspended(ferrow, s.a.id, true, "spam"), "forbidden");
    await expectUserError(setSuspended(adminA, s.a.id, true, ""), "invalid", /reason/);
    await expectUserError(setSuspended(adminA, adminA.id, true, "testing self"), "conflict");
    await setSuspended(adminA, s.a.id, true, "Posting spam links");
    expect(await db.$count(sessions, eq(sessions.userId, s.a.id))).toBe(0);
    const adapter = DrizzleAdapter(db);
    await db.insert(sessions).values({ sessionToken: `again-${s.a.id}`, userId: s.a.id, expires: new Date(Date.now() + 60_000) });
    expect(await adapter.getSessionAndUser!(`again-${s.a.id}`)).toBeNull();
    await setSuspended(adminA, s.a.id, false, "");
    expect((await adapter.getSessionAndUser!(`again-${s.a.id}`))?.user.id).toBe(s.a.id);
  });
});

afterAll(async () => {
  await db.$client.end();
});
