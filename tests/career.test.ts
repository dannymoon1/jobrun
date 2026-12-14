import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, jobs, modules, portfolioItems, simulations, studentProfiles, submissions, subscriptions, tasks } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import * as CV from "@/server/cv";
import * as J from "@/server/jobs";
import * as L from "@/server/learning";
import * as P from "@/server/portfolio";
import { saveReview } from "@/server/reviews";
import { computeSkills, skillsReport } from "@/server/skills";
import { actor, expectUserError, fakeFile } from "./helpers/actors";
import { placeholderPdf } from "../db/seed-files";

let free: Actor, plus: Actor, pro: Actor, tolani: Actor, brightcast: Actor;
let plusWrittenSubmission: string;

/** Lapse / restore a test user's seeded subscription to simulate downgrades. */
async function setLapsed(a: Actor, lapsed: boolean) {
  await db
    .update(subscriptions)
    .set({ currentPeriodEnd: lapsed ? new Date(Date.now() - 1000) : new Date(Date.now() + 20 * 86_400_000) })
    .where(eq(subscriptions.userId, a.id));
}

beforeAll(async () => {
  [free, plus, pro, tolani, brightcast] = await Promise.all(["free", "plus", "pro", "tolani", "brightcast"].map(actor));
  // Plus student does module 3 (written) of the last-mile simulation; Tolani reviews it.
  const sim = (await db.query.simulations.findFirst({ where: eq(simulations.slug, "tolani-last-mile-routing") }))!;
  const mods = await db.query.modules.findMany({ where: eq(modules.simulationId, sim.id), orderBy: asc(modules.order), with: { task: { with: { criteria: true } } } });
  // (The seed already has this submission reviewed; Tolani re-scores it here.)
  plusWrittenSubmission = (await db.query.submissions.findFirst({ where: and(eq(submissions.userId, plus.id), eq(submissions.taskId, mods[2].task!.id)) }))!.id;
  const crit = mods[2].task!.criteria;
  await saveReview(tolani, plusWrittenSubmission, Object.fromEntries(crit.map((c, i) => [`score_${c.id}`, String(i === 0 ? c.maxScore : 1)])));
  // and a file upload on module 2, for file samples
  await L.submitWork(plus, mods[1].id, { file: fakeFile(placeholderPdf(["route plan"]), "route.pdf", "application/pdf") });

  // Pro student: a quiz attempt and a link submission on the frontend simulation
  const fe = (await db.query.simulations.findFirst({ where: eq(simulations.slug, "brightcast-frontend-landing") }))!;
  const feMods = await db.query.modules.findMany({ where: eq(modules.simulationId, fe.id), orderBy: asc(modules.order), with: { task: { with: { questions: { with: { options: true } } } } } });
  const answers = Object.fromEntries(feMods[0].task!.questions.map((q) => [q.id, q.options.filter((o) => o.isCorrect).map((o) => o.id)]));
  await L.submitQuiz(pro, feMods[0].id, answers);
  await L.submitWork(pro, feMods[1].id, { link: "https://github.com/tunde/landing" });
});

describe("portfolio", () => {
  it("stays private until published; Free gets the basic page without samples or a custom link", async () => {
    await expectUserError(P.addSampleLink(free, { title: "My site", url: "https://example.com" }), "forbidden", /Plus and Pro/);
    await expectUserError(P.setCustomSlug(free, "chidi"), "forbidden", /Pro/);
    await P.setPublished(free, true);
    const slug = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, free.id) }))!.portfolioDefaultSlug!;
    expect(slug).toMatch(/^chidi-okeke-[0-9a-f]{4}$/);
    const page = (await P.loadPublicPortfolio(slug))!;
    expect(page.name).toBe("Chidi Okeke");
    expect(page.certificates.length).toBeGreaterThan(0);
    expect(page.items).toEqual([]);
    await P.setPublished(free, false);
    expect(await P.loadPublicPortfolio(slug)).toBeNull();
  });

  it("Plus can add work samples from their own non-quiz work and https links", async () => {
    await expectUserError(P.addSampleLink(plus, { title: "Bad", url: "http://example.com" }), "invalid");
    await P.addSampleLink(plus, { title: "Campus campaign", url: "https://example.com/campaign", description: "Ran socials for a student event" });
    await P.addSampleFromSubmission(plus, { submissionId: plusWrittenSubmission });
    const proSub = await db.query.submissions.findFirst({ where: eq(submissions.userId, pro.id) });
    await expectUserError(P.addSampleFromSubmission(plus, { submissionId: proSub!.id }), "not_found");
    const quiz = await db
      .select({ id: submissions.id }).from(submissions).innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .where(and(eq(submissions.userId, pro.id), eq(tasks.type, "QUIZ"))).then((r) => r[0]);
    await expectUserError(P.addSampleFromSubmission(pro, { submissionId: quiz.id }), "invalid", /Quiz/);

    await P.setPublished(plus, true);
    const slug = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, plus.id) }))!.portfolioDefaultSlug!;
    const page = (await P.loadPublicPortfolio(slug))!;
    expect(page.items.map((i) => i.title)).toEqual(["Campus campaign", expect.stringContaining("Logistics")]);
    expect(page.items[1].submission?.textAnswer).toMatch(/Yaba/);
  });

  it("sample files are public only while published and on a plan with samples", async () => {
    const fileSub = await db
      .select({ id: submissions.id }).from(submissions).innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .where(and(eq(submissions.userId, plus.id), eq(tasks.type, "FILE_UPLOAD"))).then((r) => r[0]);
    await P.addSampleFromSubmission(plus, { submissionId: fileSub.id });
    const item = (await db.query.portfolioItems.findFirst({ where: eq(portfolioItems.submissionId, fileSub.id) }))!;
    expect(await P.portfolioFileUrl(item.id)).toMatch(/sig=/);
    await setLapsed(plus, true);
    await expectUserError(P.portfolioFileUrl(item.id), "not_found");
    const slug = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, plus.id) }))!.portfolioDefaultSlug!;
    expect((await P.loadPublicPortfolio(slug))!.items).toEqual([]); // hidden, not deleted
    expect(await db.$count(portfolioItems, eq(portfolioItems.userId, plus.id))).toBe(3);
    await setLapsed(plus, false);
    expect((await P.loadPublicPortfolio(slug))!.items).toHaveLength(3);
  });

  it("Pro custom links: validated, unique, and only live while on Pro", async () => {
    await expectUserError(P.setCustomSlug(pro, "admin"), "invalid", /reserved/);
    await expectUserError(P.setCustomSlug(pro, "-bad"), "invalid");
    const plusDefault = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, plus.id) }))!.portfolioDefaultSlug!;
    await expectUserError(P.setCustomSlug(pro, plusDefault), "conflict");
    await P.setCustomSlug(pro, "Tunde-Builds");
    await P.setPublished(pro, true);
    const page = (await P.loadPublicPortfolio("tunde-builds"))!;
    expect(page.canonical).toBe("tunde-builds");

    await setLapsed(pro, true);
    expect(await P.loadPublicPortfolio("tunde-builds")).toBeNull();
    const def = (await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, pro.id) }))!.portfolioDefaultSlug!;
    expect((await P.loadPublicPortfolio(def))?.canonical).toBe(def);
    await setLapsed(pro, false);
    expect(await P.loadPublicPortfolio("tunde-builds")).not.toBeNull();
  });
});

describe("skills report", () => {
  it("computeSkills weighs rubric evidence over quiz evidence", () => {
    const lines = computeSkills([
      { skill: "Excel", pct: 100, weight: 1, source: "a", kind: "rubric" },
      { skill: "excel ", pct: 40, weight: 0.5, source: "b", kind: "quiz" },
      { skill: "Writing", pct: 50, weight: 1, source: "c", kind: "rubric" },
    ]);
    expect(lines.map((l) => [l.skill, l.pct, l.evidence, l.level])).toEqual([["Excel", 80, 2, "Strong"], ["Writing", 50, 1, "Developing"]]);
  });

  it("Free is locked; Plus gets scores; Pro also gets evidence-based suggestions", async () => {
    await expectUserError(skillsReport(free), "forbidden", /Plus and Pro/);
    const basic = await skillsReport(plus);
    expect(basic.level).toBe("basic");
    expect(basic.suggestions).toEqual([]);
    const analysis = basic.lines.find((l) => l.skill === "Analysis");
    expect(analysis?.pct).toBe(100); // Tolani gave full marks on that criterion
    expect(basic.lines.find((l) => l.skill === "Communication")?.pct).toBe(25);

    const detailed = await skillsReport(pro);
    expect(detailed.level).toBe("detailed");
    const enrolled = await db.query.enrollments.findMany({ where: (e, { eq }) => eq(e.userId, pro.id), with: { simulation: { columns: { slug: true } } } });
    for (const s of detailed.suggestions) expect(enrolled.map((e) => e.simulation.slug)).not.toContain(s.slug);
    expect(detailed.suggestions.length).toBeGreaterThan(0);
  });
});

describe("CV builder", () => {
  it("is Plus and up; Classic for Plus, extra templates for Pro", async () => {
    await expectUserError(CV.createCv(free), "forbidden");
    await expectUserError(CV.createCv(plus, "modern"), "forbidden", /Pro/);
    const id = await CV.createCv(plus);
    const { cv } = await CV.loadCvForEditing(plus, id);
    expect(cv.content).toMatchObject({ name: "Amaka Eze", email: "plus@test.jobrun.dev", skills: expect.arrayContaining(["Copywriting"]) });
    expect(cv.content.education[0]).toMatchObject({ school: "University of Lagos" });

    await expectUserError(CV.updateCv(plus, id, { title: "Main", template: "modern", content: cv.content }), "forbidden");
    await expectUserError(CV.updateCv(plus, id, { title: "Main", template: "classic", content: { ...cv.content, links: [{ label: "x", url: "javascript:alert(1)" }] } }), "invalid");
    await expectUserError(CV.updateCv(plus, id, { title: "Main", template: "classic", content: "{not json" }), "invalid");
    await CV.updateCv(plus, id, { title: "Main CV", template: "classic", content: JSON.stringify({ ...cv.content, experience: [{ role: "Social media lead", org: "UNILAG Press Club", start: "2025", end: "Now", bullets: "Grew followers 3x\nRan 4 campaigns" }] }) });
    expect((await CV.loadCvForViewing(plus, id)).content.experience[0].role).toBe("Social media lead");
    await expectUserError(CV.loadCvForEditing(pro, id), "not_found");

    const proCv = await CV.createCv(pro, "modern");
    expect((await CV.loadCvForViewing(pro, proCv)).template).toBe("modern");
    await setLapsed(pro, true);
    await expectUserError(CV.updateCv(pro, proCv, { title: "x", template: "classic", content: (await CV.loadCvForViewing(pro, proCv)).content }), "forbidden");
    expect((await CV.loadCvForViewing(pro, proCv)).template).toBe("classic"); // falls back, still printable
    await setLapsed(pro, false);
  });

  it("a CV attached to an application can be viewed by that company only", async () => {
    const cvId = (await CV.listCvs(plus))[0].id;
    const job = (await db.query.jobs.findFirst({ where: eq(jobs.title, "Junior Frontend Developer") }))!;
    const otherCv = await CV.createCv(pro);
    await expectUserError(J.applyToJob(plus, job.id, { consent: "on", cvDocumentId: otherCv }), "invalid", /own CVs/);
    const appId = await J.applyToJob(plus, job.id, { consent: "on", cvDocumentId: cvId });
    expect((await db.query.applications.findFirst({ where: eq(applications.id, appId) }))?.cvDocumentId).toBe(cvId);
    expect((await CV.loadCvForViewing(brightcast, cvId)).isOwner).toBe(false);
    await expectUserError(CV.loadCvForViewing(tolani, cvId), "not_found");
    await expectUserError(CV.loadCvForViewing(pro, cvId), "not_found");
    await CV.deleteCv(plus, cvId);
    expect((await db.query.applications.findFirst({ where: eq(applications.id, appId) }))?.cvDocumentId).toBeNull();
    await J.withdrawApplication(plus, appId); // leave other suites' assumptions intact
  });
});

afterAll(async () => {
  await db.$client.end();
});
