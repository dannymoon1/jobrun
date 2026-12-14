import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificates, enrollments, modules, quizQuestions, resources, simulations, submissions, tasks, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import * as admin from "@/server/admin";
import { fileUrlFor } from "@/server/files";
import * as L from "@/server/learning";
import { loadSubmissionForReview, saveReview, listSubmissions } from "@/server/reviews";
import { actor, expectUserError, fakeFile } from "./helpers/actors";
import { placeholderPdf } from "../db/seed-files";

let free: Actor, plus: Actor, pro: Actor, pass: Actor, expired: Actor, ferrow: Actor, tolani: Actor, adminA: Actor;

beforeAll(async () => {
  [free, plus, pro, pass, expired, ferrow, tolani, adminA] = await Promise.all(
    ["free", "plus", "pro", "pass", "expired", "ferrow", "tolani", "admin"].map(actor),
  );
});

const simBySlug = async (slug: string) => (await db.query.simulations.findFirst({ where: eq(simulations.slug, slug) }))!;
const modulesOf = async (simId: string) =>
  db.query.modules.findMany({ where: eq(modules.simulationId, simId), orderBy: asc(modules.order), with: { task: true } });

async function correctAnswers(taskId: string) {
  const qs = await db.query.quizQuestions.findMany({ where: eq(quizQuestions.taskId, taskId), with: { options: true } });
  return Object.fromEntries(qs.map((q) => [q.id, q.options.filter((o) => o.isCorrect).map((o) => o.id)]));
}

/** Does every module of a simulation the "right" way. Returns the certificate code if one was issued. */
async function completeAll(a: Actor, slug: string) {
  const sim = await simBySlug(slug);
  await L.enroll(a, sim.id);
  let code: string | null = null;
  for (const m of await modulesOf(sim.id)) {
    const t = m.task!;
    if (t.type === "QUIZ") code = (await L.submitQuiz(a, m.id, await correctAnswers(t.id))).certificateCode ?? code;
    else if (t.type === "WRITTEN") code = (await L.submitWork(a, m.id, { text: "This is my considered written answer to the task." })).certificateCode ?? code;
    else if (t.type === "LINK_CODE") code = (await L.submitWork(a, m.id, { link: "https://github.com/me/landing" })).certificateCode ?? code;
    else code = (await L.submitWork(a, m.id, { file: fakeFile(placeholderPdf(["plan"]), "plan.pdf", "application/pdf") })).certificateCode ?? code;
  }
  return code;
}

describe("enrolling", () => {
  it("free students can start free simulations but not paid ones", async () => {
    const freeSim = await simBySlug("ferrow-customer-onboarding");
    const plusSim = await simBySlug("brightcast-social-launch");
    const proSim = await simBySlug("ferrow-sme-credit-risk");
    await expectUserError(L.enroll(free, plusSim.id), "forbidden", /Plus/);
    await expectUserError(L.enroll(free, proSim.id), "forbidden", /Pro/);
    await expectUserError(L.enroll(plus, proSim.id), "forbidden");
    // free already has an enrolment from the seed: idempotent
    const id1 = await L.enroll(free, freeSim.id);
    expect(await L.enroll(free, freeSim.id)).toBe(id1);
  });

  it("a 30-day pass counts like a subscription", async () => {
    const plusSim = await simBySlug("brightcast-social-launch");
    await L.enroll(pass, plusSim.id);
    const e = await db.query.enrollments.findFirst({ where: and(eq(enrollments.userId, pass.id), eq(enrollments.simulationId, plusSim.id)) });
    expect(e?.tierAtEnrollment).toBe("PLUS");
  });

  it("companies and admins can't enrol", async () => {
    const freeSim = await simBySlug("ferrow-customer-onboarding");
    await expectUserError(L.enroll(ferrow, freeSim.id), "forbidden");
    await expectUserError(L.enroll(adminA, freeSim.id), "forbidden");
  });

  it("early access: only Pro can start until the date passes", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    await db.update(simulations).set({ earlyAccessUntil: new Date(Date.now() + 86_400_000) }).where(eq(simulations.id, sim.id));
    await expectUserError(L.enroll(free, sim.id), "forbidden", /early access/);
    await L.enroll(pro, sim.id);
    await db.update(simulations).set({ earlyAccessUntil: null }).where(eq(simulations.id, sim.id));
  });
});

describe("the player never leaks answers early", () => {
  it("hides correct options, explanations and model answers until a submission exists", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    await L.enroll(free, sim.id);
    const quiz = await L.loadModuleForStudent(free, sim.slug, 1);
    expect(quiz.task.type).toBe("QUIZ");
    for (const q of quiz.questions) {
      expect(q.explanation).toBeNull();
      for (const o of q.options) expect("isCorrect" in o).toBe(false);
    }
    const written = await L.loadModuleForStudent(free, sim.slug, 3);
    expect(written.task.type).toBe("WRITTEN");
    expect(written.task.modelAnswer).toBeNull();
  });
});

describe("quizzes", () => {
  it("must be fully answered, grades all-or-nothing per question, and passes at the pass mark", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    const [m1] = await modulesOf(sim.id);
    const right = await correctAnswers(m1.task!.id);
    const qIds = Object.keys(right);
    await expectUserError(L.submitQuiz(free, m1.id, { [qIds[0]]: right[qIds[0]] }), "invalid", /Answer every question/);

    // Wrong on one of two questions → 50% < 70% → failed, module not complete.
    const wrongOpt = (await db.query.quizQuestions.findFirst({ where: eq(quizQuestions.id, qIds[1]), with: { options: true } }))!
      .options.find((o) => !o.isCorrect)!.id;
    const r1 = await L.submitQuiz(free, m1.id, { ...right, [qIds[1]]: [wrongOpt] });
    expect(r1).toMatchObject({ passed: false, scorePct: 50 });
    expect((await L.loadModuleForStudent(free, sim.slug, 1)).progress.completed).toBe(false);

    // Options from another question are ignored, not counted as right.
    const r2 = await L.submitQuiz(free, m1.id, { ...right, [qIds[1]]: right[qIds[0]] });
    expect(r2.passed).toBe(false);

    const r3 = await L.submitQuiz(free, m1.id, right);
    expect(r3).toMatchObject({ passed: true, scorePct: 100 });
    const after = await L.loadModuleForStudent(free, sim.slug, 1);
    expect(after.progress.completed).toBe(true);
    expect(after.attempts).toBe(3);
    expect(after.questions[0].options.some((o) => "isCorrect" in o)).toBe(true);
  });

  it("gradeQuiz needs exactly the correct set for multi-answer questions", () => {
    const qs = [{ id: "q", options: [{ id: "a", isCorrect: true }, { id: "b", isCorrect: true }, { id: "c", isCorrect: false }] }];
    expect(L.gradeQuiz(qs, { q: ["a"] }).scorePct).toBe(0);
    expect(L.gradeQuiz(qs, { q: ["a", "b", "c"] }).scorePct).toBe(0);
    expect(L.gradeQuiz(qs, { q: ["b", "a"] }).scorePct).toBe(100);
  });
});

describe("written, file and link work", () => {
  it("validates, saves drafts, then reveals the model answer once submitted", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    const [, , m3] = await modulesOf(sim.id);
    await L.saveDraft(free, m3.id, { text: "half-written thoughts" });
    expect((await L.loadModuleForStudent(free, sim.slug, 3)).progress.draft).toEqual({ text: "half-written thoughts" });
    await expectUserError(L.submitWork(free, m3.id, { text: "too short" }), "invalid", /20 characters/);
    await L.submitWork(free, m3.id, { text: "Yaba first, then Surulere, Ikeja last after traffic eases." });
    const after = await L.loadModuleForStudent(free, sim.slug, 3);
    expect(after.task.modelAnswer).toMatch(/Yaba cluster/);
    expect(after.progress.draft).toBeNull();
    expect(after.progress.completed).toBe(true);
  });

  it("rejects non-https links and disallowed files", async () => {
    const sim = await simBySlug("brightcast-frontend-landing");
    const [, m2] = await modulesOf(sim.id);
    await expectUserError(L.submitWork(pro, m2.id, { link: "http://example.com" }), "invalid");
    const sub = await simBySlug("tolani-last-mile-routing");
    const [, m2b] = await modulesOf(sub.id);
    await expectUserError(L.submitWork(free, m2b.id, { file: fakeFile(Buffer.concat([Buffer.from("MZ"), Buffer.alloc(100)]), "plan.pdf") }), "invalid", /isn't allowed/);
  });
});

describe("completion and certificates", () => {
  it("issues exactly one certificate when the last module is done, then goes read-only", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    const [, m2] = await modulesOf(sim.id);
    const r = await L.submitWork(free, m2.id, { file: fakeFile(placeholderPdf(["route"]), "route.pdf", "application/pdf") });
    expect(r.certificateCode).toMatch(/^JR-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const cert = await L.loadCertificate(r.certificateCode!.toLowerCase());
    expect(cert).toMatchObject({ holderName: "Chidi Okeke", revokedAt: null });
    expect(cert?.simulation.company.name).toBe("Tolani Freight");
    expect(await db.$count(certificates, and(eq(certificates.userId, free.id), eq(certificates.simulationId, sim.id)))).toBe(1);
    await expectUserError(L.submitWork(free, m2.id, { text: "x".repeat(30) }), "conflict", /read-only/);
    // Still viewable
    expect((await L.loadModuleForStudent(free, sim.slug, 2)).readOnly).toBe(true);
  });

  it("completes a whole Pro simulation end to end", async () => {
    const code = await completeAll(pro, "ferrow-sme-credit-risk");
    expect(code).toBeTruthy();
  });
});

describe("locking after expiry and tier changes (enforced on the server)", () => {
  it("expired subscriber: unfinished Plus work is locked everywhere, finished work stays open", async () => {
    const locked = await simBySlug("tolani-supply-chain-analysis");
    const [m1] = await modulesOf(locked.id);
    await expectUserError(L.loadModuleForStudent(expired, locked.slug, 1), "forbidden", /Plus/);
    await expectUserError(L.submitQuiz(expired, m1.id, await correctAnswers(m1.task!.id)), "forbidden");
    await expectUserError(L.saveDraft(expired, m1.id, { text: "x" }), "forbidden");
    const res = await db.query.resources.findFirst({ where: eq(resources.moduleId, m1.id) });
    await expectUserError(fileUrlFor(expired, "resource", res!.id), "forbidden");
    // progress kept
    expect(await db.$count(enrollments, and(eq(enrollments.userId, expired.id), eq(enrollments.simulationId, locked.id)))).toBe(1);

    const done = await simBySlug("brightcast-social-launch");
    const view = await L.loadModuleForStudent(expired, done.slug, 1);
    expect(view.readOnly).toBe(true);
  });

  it("raising a simulation's tier doesn't lock out students already enrolled", async () => {
    const sim = await simBySlug("ferrow-customer-onboarding"); // FREE; plus user not enrolled yet
    await L.enroll(plus, sim.id);
    await admin.changeTier(adminA, sim.id, { tier: "PRO", reason: "test raise" });
    expect((await L.loadModuleForStudent(plus, sim.slug, 1)).module.order).toBe(1);
    // ...but someone new on Plus can't start it now
    await expectUserError(L.enroll(pass, sim.id), "forbidden", /Pro/);
    await admin.changeTier(adminA, sim.id, { tier: "FREE", reason: "restore" });
  });

  it("students can't open modules of simulations they haven't started", async () => {
    await expectUserError(L.loadModuleForStudent(pass, "ferrow-sme-credit-risk", 1), "forbidden");
    const sim = await simBySlug("tolani-supply-chain-analysis");
    await expectUserError(L.loadModuleForStudent(free, sim.slug, 1), "forbidden");
  });

  it("drafts and unpublished simulations are invisible", async () => {
    const draft = await simBySlug("brightcast-brand-copywriting"); // SUBMITTED, not live
    expect(await L.loadSimulationForStudent(pro, draft.slug)).toBeNull();
    expect(await L.loadSimulationForStudent(null, draft.slug)).toBeNull();
  });
});

describe("templates (downloadable resources) are a paid feature", () => {
  it("Free can open working files but not templates; Plus can", async () => {
    const sim = await simBySlug("tolani-last-mile-routing");
    const [, m2] = await modulesOf(sim.id);
    const template = await db.query.resources.findFirst({ where: and(eq(resources.moduleId, m2.id), eq(resources.downloadable, true)) });
    // free completed this sim above → completed students keep everything
    await expectUserError(fileUrlFor(pass, "resource", template!.id), "forbidden"); // not enrolled
    await L.enroll(plus, sim.id).catch(() => {});
    expect(await fileUrlFor(plus, "resource", template!.id)).toMatch(/sig=/);
    // A free student mid-way sees it as locked in the player
    const other = await simBySlug("ferrow-customer-onboarding");
    const kyc = await db.query.resources.findFirst({ where: eq(resources.fileKey, "seed/ferrow/kyc-tiers.pdf") });
    await L.enroll(pass, other.id);
    expect(await fileUrlFor(pass, "resource", kyc!.id)).toMatch(/sig=/); // not a template: allowed
  });

  it("the player marks templates as locked for Free students", async () => {
    const [newbie] = await db.insert((await import("@/db/schema")).users).values({ email: "tmpl-free@example.com", role: "STUDENT", onboardedAt: new Date() }).returning();
    const a: Actor = { id: newbie.id, role: "STUDENT", companyId: null };
    const sim = await simBySlug("tolani-last-mile-routing");
    await L.enroll(a, sim.id);
    const view = await L.loadModuleForStudent(a, sim.slug, 2);
    expect(view.resources.find((r) => r.downloadable)?.locked).toBe(true);
    const r = await db.query.resources.findFirst({ where: and(eq(resources.downloadable, true), eq(resources.moduleId, view.module.id)) });
    await expectUserError(fileUrlFor(a, "resource", r!.id), "forbidden", /Plus and Pro/);
  });
});

describe("company review", () => {
  it("only the owning company reviews, scores are validated, and names stay hidden without consent", async () => {
    // A fresh student with no recruiter opt-in and no applications (independent of other suites)
    const [u] = await db.insert(users).values({ email: `review-${Date.now()}@example.com`, name: "Hidden Student", role: "STUDENT", onboardedAt: new Date() }).returning();
    const hidden: Actor = { id: u.id, role: "STUDENT", companyId: null };
    const sim = await simBySlug("ferrow-customer-onboarding");
    await L.enroll(hidden, sim.id);
    const [, m2] = await modulesOf(sim.id);
    await L.submitWork(hidden, m2.id, { text: "Name mismatch, old bill, missing photo, income flag." });
    const sub = (await db.query.submissions.findFirst({
      where: and(eq(submissions.userId, hidden.id), eq(submissions.taskId, m2.task!.id)),
    }))!;

    await expectUserError(loadSubmissionForReview(tolani, sub.id), "not_found");
    await expectUserError(saveReview(tolani, sub.id, {}), "not_found");
    await expectUserError(saveReview(free, sub.id, {}), "forbidden");

    const view = await loadSubmissionForReview(ferrow, sub.id);
    expect(view.identified).toBe(false);
    expect(view.student).toMatch(/^Student [0-9A-F]{6}$/);
    expect(JSON.stringify(await listSubmissions(ferrow, "pending"))).not.toContain("Hidden Student");

    const crit = view.task.criteria;
    await expectUserError(saveReview(ferrow, sub.id, { [`score_${crit[0].id}`]: "99" }), "invalid");
    const form = Object.fromEntries(crit.map((c) => [`score_${c.id}`, String(c.maxScore - 1)]));
    await saveReview(ferrow, sub.id, { ...form, feedback: "Good catch on the bill date." });
    const saved = await db.query.submissions.findFirst({ where: eq(submissions.id, sub.id), with: { review: { with: { scores: true } } } });
    expect(saved?.status).toBe("REVIEWED");
    expect(saved?.review?.scores).toHaveLength(crit.length);
    expect(saved?.review?.totalScore).toBe(crit.reduce((a, c) => a + c.maxScore - 1, 0));

    // Reviewed work can't be swapped out afterwards
    await expectUserError(L.submitWork(hidden, m2.id, { text: "A completely different answer now." }), "conflict", /reviewed/);
    // The student sees the review
    const player = await L.loadModuleForStudent(hidden, sim.slug, 2);
    expect(player.review?.feedback).toBe("Good catch on the bill date.");
  });

  it("opted-in students are shown by name", async () => {
    const list = await listSubmissions(tolani, "pending");
    expect(list.some((s) => s.student === "Chidi Okeke")).toBe(true); // free opted in
  });

  it("submission files: the student, the owning company and admins only", async () => {
    const sub = (await db
      .select({ id: submissions.id })
      .from(submissions)
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .where(and(eq(submissions.userId, free.id), eq(tasks.type, "FILE_UPLOAD"))))[0];
    expect(await fileUrlFor(free, "submission", sub.id)).toMatch(/sig=/);
    expect(await fileUrlFor(tolani, "submission", sub.id)).toMatch(/sig=/);
    expect(await fileUrlFor(adminA, "submission", sub.id)).toMatch(/sig=/);
    await expectUserError(fileUrlFor(plus, "submission", sub.id), "forbidden");
    await expectUserError(fileUrlFor(ferrow, "submission", sub.id), "forbidden");
  });
});

afterAll(async () => {
  await db.$client.end();
});
