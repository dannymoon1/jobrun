import "server-only";
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "@/db";
import {
  certificates,
  enrollments,
  moduleProgress,
  modules,
  quizOptions,
  quizQuestions,
  resources,
  reviews,
  rubricCriteria,
  simulations,
  submissions,
  users,
} from "@/db/schema";
import { featureOn, getPlanFeatures } from "@/lib/access/features";
import { decideAccess, type Access } from "@/lib/access/simulation";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import type { TierName } from "@/lib/auth/roles";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { newKey, storage } from "@/lib/storage";
import { checkUpload } from "@/lib/storage/files";

/**
 * Student-side learning. Every entry point resolves the student's access with
 * decideAccess() on the server before touching a module, resource or submission.
 */

// ───────────────────────────── access ─────────────────────────────

export async function studentTier(actor: Actor | null): Promise<TierName | null> {
  if (!actor || actor.role !== "STUDENT") return null;
  return getUserTier(actor.id);
}

async function enrollmentFor(userId: string, simulationId: string) {
  return db.query.enrollments.findFirst({
    where: and(eq(enrollments.userId, userId), eq(enrollments.simulationId, simulationId)),
  });
}

export async function accessFor(actor: Actor | null, sim: { id: string; status: string; requiredTier: TierName; earlyAccessUntil: Date | null }) {
  const [tier, enrollment] = await Promise.all([
    studentTier(actor),
    actor?.role === "STUDENT" ? enrollmentFor(actor.id, sim.id) : Promise.resolve(undefined),
  ]);
  return { tier, enrollment: enrollment ?? null, access: decideAccess(sim, tier, enrollment ?? null) };
}

function requireStudent(actor: Actor) {
  if (actor.role !== "STUDENT") throw new UserError("Only student accounts can take simulations.", "forbidden");
}

const lockedMessage = (a: Access) =>
  a.reason === "early_access"
    ? "This simulation is in early access for Pro members."
    : a.reason === "locked_tier"
      ? `This simulation needs the ${a.neededTier === "PRO" ? "Pro" : "Plus"} plan.`
      : "This simulation isn't available.";

/** Load a module for working on it, with the access check. Throws if locked. */
async function workableModule(actor: Actor, moduleId: string) {
  requireStudent(actor);
  const mod = await db.query.modules.findFirst({
    where: eq(modules.id, moduleId),
    with: { simulation: true, task: true },
  });
  if (!mod || !mod.task) throw new UserError("Module not found.", "not_found");
  const { access, enrollment } = await accessFor(actor, mod.simulation);
  if (!access.canPreview && !access.canWork) throw new UserError("Module not found.", "not_found");
  if (!enrollment) throw new UserError("Start the simulation first.", "forbidden");
  if (!access.canWork) throw new UserError(lockedMessage(access), "forbidden");
  return { mod, task: mod.task, sim: mod.simulation, enrollment, access };
}

// ───────────────────────────── catalogue & overview ─────────────────────────────

export async function loadSimulationForStudent(actor: Actor | null, slug: string) {
  const sim = await db.query.simulations.findFirst({
    where: eq(simulations.slug, slug),
    with: {
      company: { columns: { name: true, about: true, website: true } },
      modules: { orderBy: asc(modules.order), columns: { id: true, order: true, title: true, estimatedMins: true } },
    },
  });
  if (!sim) return null;
  const { tier, enrollment, access } = await accessFor(actor, sim);
  if (!access.canPreview && !access.canWork) return null;
  const done = enrollment
    ? await db
        .select({ moduleId: moduleProgress.moduleId })
        .from(moduleProgress)
        .where(and(eq(moduleProgress.enrollmentId, enrollment.id), isNotNull(moduleProgress.completedAt)))
    : [];
  return { sim, tier, enrollment, access, completedModuleIds: new Set(done.map((d) => d.moduleId)) };
}

export async function enroll(actor: Actor, simulationId: string) {
  requireStudent(actor);
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, simulationId) });
  if (!sim) throw new UserError("Simulation not found.", "not_found");
  const { access, enrollment } = await accessFor(actor, sim);
  if (enrollment) return enrollment.id; // idempotent
  if (!access.canEnroll) throw new UserError(lockedMessage(access), "forbidden");
  const [row] = await db
    .insert(enrollments)
    .values({ userId: actor.id, simulationId, tierAtEnrollment: sim.requiredTier })
    .onConflictDoNothing()
    .returning({ id: enrollments.id });
  return row?.id ?? (await enrollmentFor(actor.id, simulationId))!.id;
}

// ───────────────────────────── player ─────────────────────────────

/** Everything the player shows for one module. Correct answers are never included before submission. */
export async function loadModuleForStudent(actor: Actor, slug: string, order: number) {
  requireStudent(actor);
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.slug, slug), columns: { id: true } });
  if (!sim) throw new UserError("Simulation not found.", "not_found");
  const target = await db.query.modules.findFirst({
    where: and(eq(modules.simulationId, sim.id), eq(modules.order, order)),
    columns: { id: true },
  });
  if (!target) throw new UserError("Module not found.", "not_found");
  const { mod, task, enrollment, access } = await workableModule(actor, target.id);

  const [allModules, progressRows, resourceRows, questionRows, criteria, history, features] = await Promise.all([
    db.query.modules.findMany({ where: eq(modules.simulationId, sim.id), orderBy: asc(modules.order), columns: { id: true, order: true, title: true } }),
    db.query.moduleProgress.findMany({ where: eq(moduleProgress.enrollmentId, enrollment.id) }),
    db.query.resources.findMany({ where: eq(resources.moduleId, mod.id), orderBy: asc(resources.order) }),
    task.type === "QUIZ"
      ? db.query.quizQuestions.findMany({
          where: eq(quizQuestions.taskId, task.id),
          orderBy: asc(quizQuestions.order),
          with: { options: { orderBy: asc(quizOptions.order) } },
        })
      : Promise.resolve([]),
    db.query.rubricCriteria.findMany({ where: eq(rubricCriteria.taskId, task.id), orderBy: asc(rubricCriteria.order) }),
    db.query.submissions.findMany({
      where: and(eq(submissions.taskId, task.id), eq(submissions.userId, actor.id)),
      orderBy: desc(submissions.attempt),
    }),
    getPlanFeatures((await studentTier(actor)) ?? "FREE"),
  ]);
  const latest = history[0] ?? null;
  const review = latest
    ? await db.query.reviews.findFirst({ where: eq(reviews.submissionId, latest.id), with: { scores: true } })
    : null;
  const progress = progressRows.find((p) => p.moduleId === mod.id) ?? null;

  // Note that the student opened this module (progress is saved as they go).
  await db
    .insert(moduleProgress)
    .values({ enrollmentId: enrollment.id, moduleId: mod.id })
    .onConflictDoNothing();
  await db.update(enrollments).set({ lastModuleId: mod.id }).where(eq(enrollments.id, enrollment.id));

  const submitted = Boolean(latest);
  const cert = enrollment.completedAt
    ? await db.query.certificates.findFirst({ where: eq(certificates.enrollmentId, enrollment.id), columns: { code: true } })
    : null;
  const canDownloadTemplates = access.completed || featureOn(features.downloads);

  return {
    simId: sim.id,
    slug,
    module: { id: mod.id, order: mod.order, title: mod.title, briefing: mod.briefing, videoUrl: mod.videoUrl, estimatedMins: mod.estimatedMins },
    nav: allModules.map((m) => ({ ...m, completed: Boolean(progressRows.find((p) => p.moduleId === m.id)?.completedAt) })),
    resources: resourceRows.map((r) => ({
      id: r.id, title: r.title, kind: r.kind, url: r.url, mimeType: r.mimeType, sizeBytes: r.sizeBytes,
      downloadable: r.downloadable, locked: r.downloadable && !canDownloadTemplates,
    })),
    task: {
      type: task.type,
      prompt: task.prompt,
      passMark: task.passMark,
      config: task.config,
      // Revealed only once they've submitted something.
      modelAnswer: submitted && task.type !== "QUIZ" ? task.modelAnswer : null,
    },
    questions: questionRows.map((q) => ({
      id: q.id, order: q.order, prompt: q.prompt, multiSelect: q.multiSelect,
      explanation: latest ? q.explanation : null,
      options: q.options.map((o) => ({ id: o.id, label: o.label, ...(latest ? { isCorrect: o.isCorrect } : {}) })),
    })),
    criteria: criteria.map((c) => ({ id: c.id, title: c.title, description: c.description, maxScore: c.maxScore, skill: c.skill })),
    latest,
    attempts: history.length,
    review,
    progress: { completed: Boolean(progress?.completedAt), draft: (progress?.draft ?? null) as Draft | null },
    enrollment: { id: enrollment.id, completed: Boolean(enrollment.completedAt), certificateCode: cert?.code ?? null },
    readOnly: access.completed,
  };
}
export type PlayerModule = Awaited<ReturnType<typeof loadModuleForStudent>>;

// ───────────────────────────── drafts ─────────────────────────────

export type Draft = { text?: string; link?: string };

export async function saveDraft(actor: Actor, moduleId: string, raw: unknown) {
  const { enrollment } = await workableModule(actor, moduleId);
  const draft = z
    .object({ text: z.string().max(20000).optional(), link: z.string().max(500).optional() })
    .parse(raw);
  await db
    .insert(moduleProgress)
    .values({ enrollmentId: enrollment.id, moduleId, draft })
    .onConflictDoUpdate({ target: [moduleProgress.enrollmentId, moduleProgress.moduleId], set: { draft } });
}

// ───────────────────────────── grading & submitting ─────────────────────────────

/** Pure quiz grading: a question is right only if exactly the correct options are chosen. */
export function gradeQuiz(
  questions: { id: string; options: { id: string; isCorrect: boolean }[] }[],
  answers: Record<string, string[]>,
) {
  let right = 0;
  const perQuestion: Record<string, boolean> = {};
  for (const q of questions) {
    const correct = new Set(q.options.filter((o) => o.isCorrect).map((o) => o.id));
    const chosen = new Set((answers[q.id] ?? []).filter((id) => q.options.some((o) => o.id === id)));
    const ok = correct.size === chosen.size && [...correct].every((id) => chosen.has(id));
    perQuestion[q.id] = ok;
    if (ok) right++;
  }
  const scorePct = questions.length ? Math.round((right / questions.length) * 100) : 0;
  return { scorePct, right, total: questions.length, perQuestion };
}

async function guardSubmissions(userId: string) {
  const rl = await rateLimit(`submit:${userId}`, 20, 10 * 60);
  if (!rl.ok) throw new UserError("You're submitting very quickly. Please wait a few minutes and try again.");
}

async function nextAttempt(tx: Tx, taskId: string, userId: string) {
  const [{ n }] = await tx
    .select({ n: sql<number>`coalesce(max(${submissions.attempt}), 0) + 1` })
    .from(submissions)
    .where(and(eq(submissions.taskId, taskId), eq(submissions.userId, userId)));
  return n;
}

export async function submitQuiz(actor: Actor, moduleId: string, answers: Record<string, string[]>) {
  const { task, enrollment, access } = await workableModule(actor, moduleId);
  if (access.completed) throw new UserError("You've finished this simulation. It's read-only now.", "conflict");
  if (task.type !== "QUIZ") throw new UserError("This task isn't a quiz.");
  await guardSubmissions(actor.id);
  const questions = await db.query.quizQuestions.findMany({
    where: eq(quizQuestions.taskId, task.id),
    with: { options: true },
  });
  const unanswered = questions.filter((q) => !(answers[q.id]?.length));
  if (unanswered.length) throw new UserError(`Answer every question first (${unanswered.length} left).`);

  const result = gradeQuiz(questions, answers);
  const passed = result.scorePct >= task.passMark;
  const certificate = await db.transaction(async (tx) => {
    await tx.insert(submissions).values({
      taskId: task.id,
      userId: actor.id,
      attempt: await nextAttempt(tx, task.id, actor.id),
      status: passed ? "PASSED" : "FAILED",
      answers,
      scorePct: result.scorePct,
    });
    return passed ? completeModule(tx, enrollment.id, moduleId, actor.id) : null;
  });
  return { ...result, passed, passMark: task.passMark, certificateCode: certificate };
}

const httpsUrl = z.string().trim().url("Enter a full link starting with https://").startsWith("https://", "Links must start with https://").max(500);

export async function submitWork(
  actor: Actor,
  moduleId: string,
  input: { text?: unknown; link?: unknown; file?: File | null },
) {
  const { task, sim, enrollment, access } = await workableModule(actor, moduleId);
  if (access.completed) throw new UserError("You've finished this simulation. It's read-only now.", "conflict");
  if (task.type === "QUIZ") throw new UserError("Use the quiz form for this task.");
  await guardSubmissions(actor.id);

  const latest = await db.query.submissions.findFirst({
    where: and(eq(submissions.taskId, task.id), eq(submissions.userId, actor.id)),
    orderBy: desc(submissions.attempt),
  });
  if (latest?.status === "REVIEWED") throw new UserError("This answer has already been reviewed, so it can't be changed.", "conflict");

  const values: Partial<typeof submissions.$inferInsert> = {};
  let uploadedKey: string | null = null;
  if (task.type === "WRITTEN") {
    const r = z.string().trim().min(20, "Write at least 20 characters.").max(20000, "Keep it under 20,000 characters.").safeParse(input.text);
    if (!r.success) throw new UserError(r.error.issues[0].message);
    values.textAnswer = r.data;
  } else if (task.type === "LINK_CODE") {
    const r = httpsUrl.safeParse(input.link);
    if (!r.success) throw new UserError(r.error.issues[0].message);
    values.linkUrl = r.data;
    const note = z.string().trim().max(2000).safeParse(input.text ?? "");
    values.textAnswer = note.success && note.data ? note.data : null;
  } else {
    const f = await checkUpload(input.file, "resource");
    const maxMb = task.config.maxMb ?? 10;
    if (f.sizeBytes > maxMb * 1024 * 1024) throw new UserError(`That file is too big. The limit for this task is ${maxMb} MB.`);
    uploadedKey = newKey(`submissions/${sim.id}/${actor.id}`, f.ext);
    await storage().put(uploadedKey, f.bytes, f.mimeType);
    values.fileKey = uploadedKey;
    values.fileName = f.originalName;
  }

  try {
    return await db.transaction(async (tx) => {
      await tx.insert(submissions).values({
        ...values,
        taskId: task.id,
        userId: actor.id,
        attempt: await nextAttempt(tx, task.id, actor.id),
        status: "SUBMITTED",
      });
      await tx
        .update(moduleProgress)
        .set({ draft: null })
        .where(and(eq(moduleProgress.enrollmentId, enrollment.id), eq(moduleProgress.moduleId, moduleId)));
      return { certificateCode: await completeModule(tx, enrollment.id, moduleId, actor.id) };
    });
  } catch (e) {
    if (uploadedKey) await storage().remove(uploadedKey).catch(() => {});
    throw e;
  }
}

// ───────────────────────────── completion & certificates ─────────────────────────────

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export function certificateCode() {
  const pick = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `JR-${pick()}-${pick()}`;
}

/**
 * Marks a module done; when every module is done, completes the enrolment and
 * issues the certificate. Returns the certificate code when one is issued.
 */
async function completeModule(tx: Tx, enrollmentId: string, moduleId: string, userId: string): Promise<string | null> {
  await tx
    .insert(moduleProgress)
    .values({ enrollmentId, moduleId, completedAt: new Date() })
    .onConflictDoUpdate({
      target: [moduleProgress.enrollmentId, moduleProgress.moduleId],
      set: { completedAt: sql`coalesce(${moduleProgress.completedAt}, now())` },
    });

  const enrollment = await tx.query.enrollments.findFirst({ where: eq(enrollments.id, enrollmentId) });
  if (!enrollment || enrollment.completedAt) return null;

  const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(modules).where(eq(modules.simulationId, enrollment.simulationId));
  const [{ done }] = await tx
    .select({ done: sql<number>`count(*)::int` })
    .from(moduleProgress)
    .innerJoin(modules, eq(modules.id, moduleProgress.moduleId))
    .where(and(eq(moduleProgress.enrollmentId, enrollmentId), isNotNull(moduleProgress.completedAt), eq(modules.simulationId, enrollment.simulationId)));
  if (done < total) return null;

  // Conditional update: two racing final submissions can't issue two certificates.
  const updated = await tx
    .update(enrollments)
    .set({ completedAt: new Date() })
    .where(and(eq(enrollments.id, enrollmentId), sql`${enrollments.completedAt} is null`))
    .returning({ id: enrollments.id });
  if (!updated.length) return null;

  const user = await tx.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true, email: true } });
  for (let i = 0; i < 5; i++) {
    const code = certificateCode();
    const inserted = await tx
      .insert(certificates)
      .values({ code, userId, simulationId: enrollment.simulationId, enrollmentId, holderName: user?.name || user!.email })
      .onConflictDoNothing()
      .returning({ code: certificates.code });
    if (inserted.length) return inserted[0].code;
  }
  throw new Error("Could not generate a unique certificate code");
}

export async function loadCertificate(code: string) {
  return db.query.certificates.findFirst({
    where: eq(certificates.code, code.trim().toUpperCase()),
    with: { simulation: { columns: { title: true, skills: true, estimatedHours: true, slug: true }, with: { company: { columns: { name: true } } } } },
  });
}
