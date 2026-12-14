import "server-only";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "@/db";
import {
  companies,
  modules,
  quizOptions,
  quizQuestions,
  resources,
  rubricCriteria,
  simulations,
  tasks,
  type Tier,
} from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { newKey, storage } from "@/lib/storage";
import { checkUpload } from "@/lib/storage/files";
import { slugify } from "./onboarding";
import { companyIdOf } from "./guards";
import { notify } from "./notify";

/**
 * Company-side simulation builder. Every function:
 *  1. checks the actor is a company user,
 *  2. checks the simulation belongs to their company,
 *  3. checks the simulation is in an editable state.
 * Companies can only edit drafts and simulations sent back with changes requested.
 */

export const EDITABLE = ["DRAFT", "CHANGES_REQUESTED"] as const;
const isEditable = (status: string) => (EDITABLE as readonly string[]).includes(status);

// ───────────────────────────── loading & guards ─────────────────────────────

async function ownedSimulation(actor: Actor, simulationId: string) {
  const companyId = companyIdOf(actor);
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, simulationId) });
  // Same message for "missing" and "someone else's" so ids can't be probed.
  if (!sim || sim.companyId !== companyId) throw new UserError("Simulation not found.", "not_found");
  return sim;
}

async function editableSimulation(actor: Actor, simulationId: string) {
  const sim = await ownedSimulation(actor, simulationId);
  if (!isEditable(sim.status)) {
    throw new UserError(
      sim.status === "SUBMITTED"
        ? "This simulation is in review. Withdraw it from review to make changes."
        : "Live simulations can't be edited. Contact support if something needs fixing.",
      "conflict",
    );
  }
  return sim;
}

async function editableModule(actor: Actor, moduleId: string) {
  const mod = await db.query.modules.findFirst({ where: eq(modules.id, moduleId) });
  if (!mod) throw new UserError("Module not found.", "not_found");
  const sim = await editableSimulation(actor, mod.simulationId);
  return { mod, sim };
}

async function moduleOfQuestion(questionId: string) {
  const [row] = await db
    .select({ moduleId: tasks.moduleId })
    .from(quizQuestions)
    .innerJoin(tasks, eq(tasks.id, quizQuestions.taskId))
    .where(eq(quizQuestions.id, questionId));
  if (!row) throw new UserError("Question not found.", "not_found");
  return row.moduleId;
}

async function moduleOfCriterion(criterionId: string) {
  const [row] = await db
    .select({ moduleId: tasks.moduleId })
    .from(rubricCriteria)
    .innerJoin(tasks, eq(tasks.id, rubricCriteria.taskId))
    .where(eq(rubricCriteria.id, criterionId));
  if (!row) throw new UserError("Criterion not found.", "not_found");
  return row.moduleId;
}

const touch = (tx: Tx | typeof db, simulationId: string) =>
  tx.update(simulations).set({ updatedAt: new Date() }).where(eq(simulations.id, simulationId));

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  return r.data;
}

// ───────────────────────────── overview ─────────────────────────────

const tierEnum = z.enum(["FREE", "PLUS", "PRO"]);
const skillsField = z
  .string()
  .trim()
  .transform((s) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 10))
  .refine((a) => a.length > 0, "Add at least one skill");

export const overviewSchema = z.object({
  title: z.string().trim().min(5, "Title should be at least 5 characters").max(120),
  summary: z.string().trim().min(10, "Add a one-line summary").max(200),
  overview: z.string().trim().min(30, "The overview should be at least 30 characters").max(5000),
  skills: skillsField,
  estimatedHours: z.coerce.number().int().min(1, "At least 1 hour").max(40, "40 hours at most"),
  difficulty: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  proposedTier: tierEnum,
});

async function uniqueSimSlug(title: string, companySlug: string) {
  const base = slugify(`${companySlug} ${title}`).slice(0, 60);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    if (!(await db.query.simulations.findFirst({ where: eq(simulations.slug, slug), columns: { id: true } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createSimulation(actor: Actor, raw: unknown) {
  const companyId = companyIdOf(actor);
  const v = parse(overviewSchema, raw);
  const company = await db.query.companies.findFirst({ where: eq(companies.id, companyId), columns: { slug: true } });
  const slug = await uniqueSimSlug(v.title, company!.slug);
  const [sim] = await db
    .insert(simulations)
    .values({ ...v, companyId, slug, status: "DRAFT", requiredTier: v.proposedTier })
    .returning({ id: simulations.id });
  await audit(db, { actorId: actor.id, action: "simulation.created", targetType: "Simulation", targetId: sim.id });
  return sim.id;
}

export async function updateOverview(actor: Actor, simulationId: string, raw: unknown) {
  await editableSimulation(actor, simulationId);
  const v = parse(overviewSchema, raw);
  // requiredTier mirrors the proposal until an admin decides.
  await db.update(simulations).set({ ...v, requiredTier: v.proposedTier }).where(eq(simulations.id, simulationId));
}

export async function deleteDraft(actor: Actor, simulationId: string) {
  const sim = await ownedSimulation(actor, simulationId);
  if (sim.status !== "DRAFT") throw new UserError("Only drafts that were never submitted can be deleted.", "conflict");
  if (sim.submittedAt) throw new UserError("This simulation has been reviewed before and can't be deleted.", "conflict");
  const keys = await db
    .select({ key: resources.fileKey })
    .from(resources)
    .innerJoin(modules, eq(modules.id, resources.moduleId))
    .where(eq(modules.simulationId, simulationId));
  await db.delete(simulations).where(eq(simulations.id, simulationId));
  await audit(db, { actorId: actor.id, action: "simulation.deleted", targetType: "Simulation", targetId: simulationId });
  await Promise.all(keys.filter((k) => k.key).map((k) => storage().remove(k.key!).catch(() => {})));
}

// ───────────────────────────── modules ─────────────────────────────

export const moduleSchema = z.object({
  title: z.string().trim().min(3, "Give the module a title").max(120),
  briefing: z.string().trim().min(20, "The briefing should be at least 20 characters").max(10000),
  videoUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (u) => u === "" || /^https:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)\//i.test(u),
      "Use a YouTube or Vimeo link starting with https://",
    ),
  estimatedMins: z.coerce.number().int().min(5, "At least 5 minutes").max(600),
});

export async function addModule(actor: Actor, simulationId: string, raw: unknown) {
  await editableSimulation(actor, simulationId);
  const title = parse(z.object({ title: moduleSchema.shape.title }), raw).title;
  return db.transaction(async (tx) => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${modules.order}), 0) + 1` })
      .from(modules)
      .where(eq(modules.simulationId, simulationId));
    if (next > 12) throw new UserError("A simulation can have at most 12 modules.");
    const [mod] = await tx
      .insert(modules)
      .values({ simulationId, order: next, title, briefing: "" })
      .returning({ id: modules.id });
    await tx.insert(tasks).values({ moduleId: mod.id, type: "WRITTEN", prompt: "" });
    await touch(tx, simulationId);
    return mod.id;
  });
}

export async function updateModule(actor: Actor, moduleId: string, raw: unknown) {
  const { sim } = await editableModule(actor, moduleId);
  const v = parse(moduleSchema, raw);
  await db.update(modules).set({ ...v, videoUrl: v.videoUrl || null }).where(eq(modules.id, moduleId));
  await touch(db, sim.id);
}

/** Swap with the neighbour above/below. Uses a temporary order to respect the unique index. */
export async function moveModule(actor: Actor, moduleId: string, direction: "up" | "down") {
  const { mod, sim } = await editableModule(actor, moduleId);
  const targetOrder = direction === "up" ? mod.order - 1 : mod.order + 1;
  await db.transaction(async (tx) => {
    const other = await tx.query.modules.findFirst({
      where: and(eq(modules.simulationId, sim.id), eq(modules.order, targetOrder)),
    });
    if (!other) return;
    await tx.update(modules).set({ order: -1 }).where(eq(modules.id, mod.id));
    await tx.update(modules).set({ order: mod.order }).where(eq(modules.id, other.id));
    await tx.update(modules).set({ order: targetOrder }).where(eq(modules.id, mod.id));
    await touch(tx, sim.id);
  });
}

export async function deleteModule(actor: Actor, moduleId: string) {
  const { mod, sim } = await editableModule(actor, moduleId);
  const files = await db.select({ key: resources.fileKey }).from(resources).where(eq(resources.moduleId, moduleId));
  await db.transaction(async (tx) => {
    await tx.delete(modules).where(eq(modules.id, moduleId));
    // Close the gap, one row at a time in order, to respect the unique index.
    const later = await tx
      .select({ id: modules.id, order: modules.order })
      .from(modules)
      .where(and(eq(modules.simulationId, sim.id), gt(modules.order, mod.order)))
      .orderBy(asc(modules.order));
    for (const m of later) await tx.update(modules).set({ order: m.order - 1 }).where(eq(modules.id, m.id));
    await touch(tx, sim.id);
  });
  await Promise.all(files.filter((f) => f.key).map((f) => storage().remove(f.key!).catch(() => {})));
}

// ───────────────────────────── resources ─────────────────────────────

const resourceTitle = z.string().trim().min(2, "Give the resource a title").max(120);

export async function addLinkResource(actor: Actor, moduleId: string, raw: unknown) {
  const { sim } = await editableModule(actor, moduleId);
  const v = parse(
    z.object({ title: resourceTitle, url: z.string().trim().url("Enter a full link starting with https://").startsWith("https://", "Links must start with https://").max(500) }),
    raw,
  );
  await db.insert(resources).values({ moduleId, title: v.title, kind: "LINK", url: v.url, order: await nextResourceOrder(moduleId) });
  await touch(db, sim.id);
}

export async function addFileResource(actor: Actor, moduleId: string, raw: { title: unknown; downloadable: unknown }, file: File | null) {
  const { sim } = await editableModule(actor, moduleId);
  const title = parse(resourceTitle, raw.title);
  const f = await checkUpload(file, "resource");
  const key = newKey(`companies/${sim.companyId}/simulations/${sim.id}`, f.ext);
  await storage().put(key, f.bytes, f.mimeType);
  try {
    await db.insert(resources).values({
      moduleId,
      title,
      kind: "FILE",
      fileKey: key,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      downloadable: raw.downloadable === "on",
      order: await nextResourceOrder(moduleId),
    });
  } catch (e) {
    await storage().remove(key).catch(() => {});
    throw e;
  }
  await touch(db, sim.id);
}

async function nextResourceOrder(moduleId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(max(${resources.order}), -1) + 1` })
    .from(resources)
    .where(eq(resources.moduleId, moduleId));
  return n;
}

export async function deleteResource(actor: Actor, resourceId: string) {
  const r = await db.query.resources.findFirst({ where: eq(resources.id, resourceId) });
  if (!r) throw new UserError("Resource not found.", "not_found");
  const { sim } = await editableModule(actor, r.moduleId);
  await db.delete(resources).where(eq(resources.id, resourceId));
  if (r.fileKey) await storage().remove(r.fileKey).catch(() => {});
  await touch(db, sim.id);
}

// ───────────────────────────── task ─────────────────────────────

export const taskSchema = z.object({
  type: z.enum(["QUIZ", "WRITTEN", "FILE_UPLOAD", "LINK_CODE"]),
  prompt: z.string().trim().min(10, "The task instructions should be at least 10 characters").max(5000),
  modelAnswer: z.string().trim().max(10000).optional().default(""),
  passMark: z.coerce.number().int().min(0).max(100).optional().default(70),
  maxMb: z.coerce.number().int().min(1).max(10).optional().default(10),
  hint: z.string().trim().max(200).optional().default(""),
});

export async function updateTask(actor: Actor, moduleId: string, raw: unknown) {
  const { sim } = await editableModule(actor, moduleId);
  const v = parse(taskSchema, raw);
  const config =
    v.type === "FILE_UPLOAD" ? { maxMb: v.maxMb } : v.type === "LINK_CODE" ? (v.hint ? { hint: v.hint } : {}) : {};
  await db
    .update(tasks)
    .set({ type: v.type, prompt: v.prompt, modelAnswer: v.modelAnswer || null, passMark: v.passMark, config })
    .where(eq(tasks.moduleId, moduleId));
  await touch(db, sim.id);
}

async function taskIdFor(moduleId: string) {
  const t = await db.query.tasks.findFirst({ where: eq(tasks.moduleId, moduleId), columns: { id: true } });
  if (!t) throw new UserError("Task not found.", "not_found");
  return t.id;
}

// ───────────────────────────── quiz ─────────────────────────────

/** Form shape: prompt, explanation, option0..option5, correct0..correct5 ("on"). */
export const questionSchema = z
  .record(z.string(), z.unknown())
  .transform((r) => {
    const options: { label: string; isCorrect: boolean }[] = [];
    for (let i = 0; i < 6; i++) {
      const label = String(r[`option${i}`] ?? "").trim();
      if (label) options.push({ label: label.slice(0, 300), isCorrect: r[`correct${i}`] === "on" });
    }
    return {
      prompt: String(r.prompt ?? "").trim(),
      explanation: String(r.explanation ?? "").trim(),
      options,
    };
  })
  .superRefine((v, ctx) => {
    if (v.prompt.length < 5) ctx.addIssue({ code: "custom", message: "Write the question (at least 5 characters)." });
    if (v.prompt.length > 1000) ctx.addIssue({ code: "custom", message: "Keep the question under 1,000 characters." });
    if (v.options.length < 2) ctx.addIssue({ code: "custom", message: "Add at least two answer options." });
    if (!v.options.some((o) => o.isCorrect)) ctx.addIssue({ code: "custom", message: "Tick at least one correct answer." });
  });

async function writeOptions(tx: Tx, questionId: string, opts: { label: string; isCorrect: boolean }[]) {
  await tx.delete(quizOptions).where(eq(quizOptions.questionId, questionId));
  await tx.insert(quizOptions).values(opts.map((o, i) => ({ questionId, order: i + 1, ...o })));
}

export async function addQuestion(actor: Actor, moduleId: string, raw: unknown) {
  const { sim } = await editableModule(actor, moduleId);
  const v = parse(questionSchema, raw);
  const taskId = await taskIdFor(moduleId);
  await db.transaction(async (tx) => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${quizQuestions.order}), 0) + 1` })
      .from(quizQuestions)
      .where(eq(quizQuestions.taskId, taskId));
    if (next > 30) throw new UserError("A quiz can have at most 30 questions.");
    const [q] = await tx
      .insert(quizQuestions)
      .values({
        taskId,
        order: next,
        prompt: v.prompt,
        explanation: v.explanation || null,
        multiSelect: v.options.filter((o) => o.isCorrect).length > 1,
      })
      .returning({ id: quizQuestions.id });
    await writeOptions(tx, q.id, v.options);
    await touch(tx, sim.id);
  });
}

export async function updateQuestion(actor: Actor, questionId: string, raw: unknown) {
  const { sim } = await editableModule(actor, await moduleOfQuestion(questionId));
  const v = parse(questionSchema, raw);
  await db.transaction(async (tx) => {
    await tx
      .update(quizQuestions)
      .set({
        prompt: v.prompt,
        explanation: v.explanation || null,
        multiSelect: v.options.filter((o) => o.isCorrect).length > 1,
      })
      .where(eq(quizQuestions.id, questionId));
    await writeOptions(tx, questionId, v.options);
    await touch(tx, sim.id);
  });
}

export async function deleteQuestion(actor: Actor, questionId: string) {
  const { sim } = await editableModule(actor, await moduleOfQuestion(questionId));
  await db.transaction(async (tx) => {
    const [q] = await tx.delete(quizQuestions).where(eq(quizQuestions.id, questionId)).returning();
    const later = await tx
      .select({ id: quizQuestions.id, order: quizQuestions.order })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.taskId, q.taskId), gt(quizQuestions.order, q.order)))
      .orderBy(asc(quizQuestions.order));
    for (const l of later) await tx.update(quizQuestions).set({ order: l.order - 1 }).where(eq(quizQuestions.id, l.id));
    await touch(tx, sim.id);
  });
}

// ───────────────────────────── rubric ─────────────────────────────

export const criterionSchema = z.object({
  title: z.string().trim().min(2, "Name the criterion").max(80),
  description: z.string().trim().max(500).optional().default(""),
  skill: z.string().trim().max(60).optional().default(""),
  maxScore: z.coerce.number().int().min(1, "Max score must be 1–10").max(10, "Max score must be 1–10"),
});

export async function addCriterion(actor: Actor, moduleId: string, raw: unknown) {
  const { sim } = await editableModule(actor, moduleId);
  const v = parse(criterionSchema, raw);
  const taskId = await taskIdFor(moduleId);
  const count = await db.$count(rubricCriteria, eq(rubricCriteria.taskId, taskId));
  if (count >= 8) throw new UserError("A rubric can have at most 8 criteria.");
  await db.insert(rubricCriteria).values({
    taskId,
    order: count + 1,
    title: v.title,
    description: v.description || null,
    skill: v.skill || null,
    maxScore: v.maxScore,
  });
  await touch(db, sim.id);
}

export async function updateCriterion(actor: Actor, criterionId: string, raw: unknown) {
  const { sim } = await editableModule(actor, await moduleOfCriterion(criterionId));
  const v = parse(criterionSchema, raw);
  await db
    .update(rubricCriteria)
    .set({ title: v.title, description: v.description || null, skill: v.skill || null, maxScore: v.maxScore })
    .where(eq(rubricCriteria.id, criterionId));
  await touch(db, sim.id);
}

export async function deleteCriterion(actor: Actor, criterionId: string) {
  const { sim } = await editableModule(actor, await moduleOfCriterion(criterionId));
  await db.delete(rubricCriteria).where(eq(rubricCriteria.id, criterionId));
  await touch(db, sim.id);
}

// ───────────────────────────── full load + readiness ─────────────────────────────

/** Everything about a simulation, for the builder, preview and admin review. No access check: callers check. */
export async function loadSimulationTree(simulationId: string) {
  return db.query.simulations.findFirst({
    where: eq(simulations.id, simulationId),
    with: {
      company: { columns: { id: true, name: true, slug: true, verificationStatus: true } },
      tierChanges: {
        orderBy: (t, { desc }) => desc(t.createdAt),
        with: { changedBy: { columns: { name: true, email: true } } },
      },
      modules: {
        orderBy: asc(modules.order),
        with: {
          resources: { orderBy: asc(resources.order) },
          task: {
            with: {
              questions: { orderBy: asc(quizQuestions.order), with: { options: { orderBy: asc(quizOptions.order) } } },
              criteria: { orderBy: asc(rubricCriteria.order) },
            },
          },
        },
      },
    },
  });
}
export type SimulationTree = NonNullable<Awaited<ReturnType<typeof loadSimulationTree>>>;

export async function loadOwnedTree(actor: Actor, simulationId: string) {
  await ownedSimulation(actor, simulationId);
  return (await loadSimulationTree(simulationId))!;
}

/** Problems that block submission. Pure: easy to test, shown as a checklist in the builder. */
export function readinessProblems(sim: SimulationTree): string[] {
  const p: string[] = [];
  if (sim.modules.length === 0) p.push("Add at least one module.");
  for (const m of sim.modules) {
    const where = `Module ${m.order} (“${m.title}”)`;
    if (m.briefing.trim().length < 20) p.push(`${where}: write the briefing.`);
    const t = m.task;
    if (!t) {
      p.push(`${where}: add a task.`);
      continue;
    }
    if (t.prompt.trim().length < 10) p.push(`${where}: write the task instructions.`);
    if (t.type === "QUIZ") {
      if (t.questions.length === 0) p.push(`${where}: add at least one quiz question.`);
      for (const q of t.questions) {
        if (q.options.length < 2 || !q.options.some((o) => o.isCorrect)) {
          p.push(`${where}: question ${q.order} needs two or more options and a correct answer.`);
        }
      }
    } else {
      if (!t.modelAnswer?.trim()) p.push(`${where}: add a model answer (students see it after submitting).`);
      if (t.criteria.length === 0) p.push(`${where}: add at least one rubric criterion.`);
    }
  }
  return p;
}

// ───────────────────────────── submit / withdraw ─────────────────────────────

export async function submitForApproval(actor: Actor, simulationId: string) {
  const sim = await editableSimulation(actor, simulationId);
  const company = await db.query.companies.findFirst({ where: eq(companies.id, sim.companyId) });
  if (company?.verificationStatus !== "VERIFIED") {
    throw new UserError("Your company must be verified before you can submit simulations. Upload your CAC certificate in Company settings.", "forbidden");
  }
  const tree = (await loadSimulationTree(simulationId))!;
  const problems = readinessProblems(tree);
  if (problems.length) throw new UserError(`Not ready yet: ${problems[0]}`);

  await db.transaction(async (tx) => {
    // Conditional update guards against double-submits racing each other.
    const updated = await tx
      .update(simulations)
      .set({ status: "SUBMITTED", submittedAt: new Date(), reviewNote: null })
      .where(and(eq(simulations.id, simulationId), inArray(simulations.status, [...EDITABLE])))
      .returning({ id: simulations.id });
    if (!updated.length) throw new UserError("This simulation was already submitted.", "conflict");
    await audit(tx, {
      actorId: actor.id,
      action: "simulation.submitted",
      targetType: "Simulation",
      targetId: simulationId,
      data: { proposedTier: sim.proposedTier },
    });
  });
  await notify.simulationSubmitted(sim.title, sim.id);
}

export async function withdrawSubmission(actor: Actor, simulationId: string) {
  const sim = await ownedSimulation(actor, simulationId);
  if (sim.status !== "SUBMITTED") throw new UserError("Only simulations in review can be withdrawn.", "conflict");
  await db.update(simulations).set({ status: "DRAFT" }).where(eq(simulations.id, simulationId));
  await audit(db, { actorId: actor.id, action: "simulation.withdrawn", targetType: "Simulation", targetId: simulationId });
}

export type { Tier };
