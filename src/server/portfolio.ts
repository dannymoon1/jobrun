import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { certificates, modules, portfolioItems, simulations, studentProfiles, submissions, tasks, users } from "@/db/schema";
import { getPlanFeatures } from "@/lib/access/features";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";
import { storage } from "@/lib/storage";
import { slugify } from "./onboarding";

/**
 * Public portfolio. The plan's `portfolio` feature decides what's shown:
 *   basic       → profile, skills, certificates
 *   full        → + work samples
 *   custom_link → + a chosen link (/p/your-name)
 * Nothing is public until the student publishes. Downgrading hides extras
 * but never deletes them, so upgrading again restores everything.
 */

export type PortfolioLevel = "basic" | "full" | "custom_link";
const RESERVED = new Set(["admin", "api", "app", "company", "jobs", "simulations", "verify", "pricing", "help", "signin", "new", "edit", "settings"]);

export async function portfolioLevel(userId: string): Promise<PortfolioLevel> {
  const v = (await getPlanFeatures(await getUserTier(userId))).portfolio;
  return v === "full" || v === "custom_link" ? v : "basic";
}
const showsSamples = (l: PortfolioLevel) => l !== "basic";

function requireStudent(actor: Actor) {
  if (actor.role !== "STUDENT") throw new UserError("Only students have a portfolio.", "forbidden");
}

async function ensureDefaultSlug(userId: string) {
  const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId) });
  if (p?.portfolioDefaultSlug) return p.portfolioDefaultSlug;
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } });
  const base = slugify(user?.name ?? "student").slice(0, 30) || "student";
  for (let i = 0; i < 10; i++) {
    const slug = `${base}-${randomBytes(2).toString("hex")}`;
    const res = await db
      .insert(studentProfiles)
      .values({ userId, portfolioDefaultSlug: slug })
      .onConflictDoUpdate({ target: studentProfiles.userId, set: { portfolioDefaultSlug: slug }, setWhere: isNull(studentProfiles.portfolioDefaultSlug) })
      .returning({ slug: studentProfiles.portfolioDefaultSlug })
      .catch(() => []);
    if (res.length) return res[0].slug!;
    const again = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, userId), columns: { portfolioDefaultSlug: true } });
    if (again?.portfolioDefaultSlug) return again.portfolioDefaultSlug; // set concurrently
  }
  throw new Error("Could not create a portfolio link");
}

export async function setPublished(actor: Actor, on: boolean) {
  requireStudent(actor);
  if (on) await ensureDefaultSlug(actor.id);
  await db.update(studentProfiles).set({ portfolioPublic: on }).where(eq(studentProfiles.userId, actor.id));
}

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Use 3–40 letters, numbers or hyphens (not at the start or end).")
  .refine((s) => !RESERVED.has(s), "That link is reserved. Try another.");

export async function setCustomSlug(actor: Actor, raw: unknown) {
  requireStudent(actor);
  if ((await portfolioLevel(actor.id)) !== "custom_link") throw new UserError("A custom link is part of the Pro plan.", "forbidden");
  const r = slugSchema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  const slug = r.data;
  const taken = await db.query.studentProfiles.findFirst({
    where: and(or(eq(studentProfiles.portfolioSlug, slug), eq(studentProfiles.portfolioDefaultSlug, slug)), ne(studentProfiles.userId, actor.id)),
    columns: { id: true },
  });
  if (taken) throw new UserError("That link is taken. Try another.", "conflict");
  await ensureDefaultSlug(actor.id);
  await db.update(studentProfiles).set({ portfolioSlug: slug }).where(eq(studentProfiles.userId, actor.id));
}

// ───────────────────────────── work samples ─────────────────────────────

async function requireSamples(actor: Actor) {
  requireStudent(actor);
  if (!showsSamples(await portfolioLevel(actor.id))) throw new UserError("Work samples are part of the Plus and Pro plans.", "forbidden");
}

export async function addSampleFromSubmission(actor: Actor, raw: Record<string, unknown>) {
  await requireSamples(actor);
  const v = z.object({ submissionId: z.string().min(1, "Choose a piece of work."), description: z.string().trim().max(500).optional().default("") }).safeParse(raw);
  if (!v.success) throw new UserError(v.error.issues[0].message);
  const sub = await db
    .select({ id: submissions.id, userId: submissions.userId, type: tasks.type, simTitle: simulations.title, moduleTitle: modules.title })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(modules, eq(modules.id, tasks.moduleId))
    .innerJoin(simulations, eq(simulations.id, modules.simulationId))
    .where(eq(submissions.id, v.data.submissionId))
    .then((r) => r[0]);
  if (!sub || sub.userId !== actor.id) throw new UserError("Choose one of your own submissions.", "not_found");
  if (sub.type === "QUIZ") throw new UserError("Quiz answers can't be shown as work samples.");
  const count = await db.$count(portfolioItems, eq(portfolioItems.userId, actor.id));
  if (count >= 12) throw new UserError("You can show up to 12 work samples.");
  await db.insert(portfolioItems).values({
    userId: actor.id, submissionId: sub.id, title: `${sub.simTitle}: ${sub.moduleTitle}`, description: v.data.description || null, order: count,
  });
}

export async function addSampleLink(actor: Actor, raw: Record<string, unknown>) {
  await requireSamples(actor);
  const v = z
    .object({
      title: z.string().trim().min(2, "Give it a title").max(120),
      url: z.string().trim().url("Enter a full link starting with https://").startsWith("https://", "Links must start with https://").max(500),
      description: z.string().trim().max(500).optional().default(""),
    })
    .safeParse(raw);
  if (!v.success) throw new UserError(v.error.issues[0].message);
  const count = await db.$count(portfolioItems, eq(portfolioItems.userId, actor.id));
  if (count >= 12) throw new UserError("You can show up to 12 work samples.");
  await db.insert(portfolioItems).values({ userId: actor.id, title: v.data.title, url: v.data.url, description: v.data.description || null, order: count });
}

export async function removeSample(actor: Actor, itemId: string) {
  requireStudent(actor);
  await db.delete(portfolioItems).where(and(eq(portfolioItems.id, itemId), eq(portfolioItems.userId, actor.id)));
}

export async function moveSample(actor: Actor, itemId: string, dir: "up" | "down") {
  requireStudent(actor);
  const items = await db.query.portfolioItems.findMany({ where: eq(portfolioItems.userId, actor.id), orderBy: [asc(portfolioItems.order), asc(portfolioItems.createdAt)] });
  const i = items.findIndex((x) => x.id === itemId);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  await db.transaction(async (tx) => {
    for (const [order, it] of items.entries()) await tx.update(portfolioItems).set({ order }).where(eq(portfolioItems.id, it.id));
  });
}

/** Submissions a student can turn into samples. */
export async function sampleCandidates(userId: string) {
  return db
    .select({ id: submissions.id, simTitle: simulations.title, moduleTitle: modules.title, createdAt: submissions.createdAt })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(modules, eq(modules.id, tasks.moduleId))
    .innerJoin(simulations, eq(simulations.id, modules.simulationId))
    .where(and(eq(submissions.userId, userId), ne(tasks.type, "QUIZ")))
    .orderBy(desc(submissions.createdAt));
}

// ───────────────────────────── reading ─────────────────────────────

export async function loadPortfolioSettings(actor: Actor) {
  requireStudent(actor);
  const [profile, level, items, candidates] = await Promise.all([
    db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, actor.id) }),
    portfolioLevel(actor.id),
    db.query.portfolioItems.findMany({ where: eq(portfolioItems.userId, actor.id), orderBy: [asc(portfolioItems.order), asc(portfolioItems.createdAt)] }),
    sampleCandidates(actor.id),
  ]);
  const used = new Set(items.map((i) => i.submissionId).filter(Boolean));
  return { profile, level, items, candidates: candidates.filter((c) => !used.has(c.id)) };
}

/**
 * Resolves /p/<slug>. The generated link always works while published; a
 * custom link works only while the owner is on a plan that includes it.
 */
export async function loadPublicPortfolio(slug: string) {
  const s = slug.toLowerCase();
  const profile = await db.query.studentProfiles.findFirst({
    where: or(eq(studentProfiles.portfolioDefaultSlug, s), eq(studentProfiles.portfolioSlug, s)),
    with: { user: { columns: { id: true, name: true, status: true, role: true } } },
  });
  if (!profile || !profile.portfolioPublic || profile.user.status !== "ACTIVE" || profile.user.role !== "STUDENT") return null;
  const level = await portfolioLevel(profile.userId);
  const viaCustom = profile.portfolioSlug === s && profile.portfolioDefaultSlug !== s;
  if (viaCustom && level !== "custom_link") return null;

  const [certs, items] = await Promise.all([
    db.query.certificates.findMany({
      where: and(eq(certificates.userId, profile.userId), isNull(certificates.revokedAt)),
      orderBy: desc(certificates.issuedAt),
      with: { simulation: { columns: { title: true, skills: true }, with: { company: { columns: { name: true } } } } },
    }),
    showsSamples(level)
      ? db.query.portfolioItems.findMany({
          where: eq(portfolioItems.userId, profile.userId),
          orderBy: [asc(portfolioItems.order), asc(portfolioItems.createdAt)],
          with: { submission: { columns: { id: true, textAnswer: true, linkUrl: true, fileKey: true, fileName: true } } },
        })
      : Promise.resolve([]),
  ]);
  const canonical = level === "custom_link" && profile.portfolioSlug ? profile.portfolioSlug : profile.portfolioDefaultSlug!;
  return {
    name: profile.user.name ?? "Student",
    profile: {
      headline: profile.headline, bio: profile.bio, school: profile.school, course: profile.course,
      graduationYear: profile.graduationYear, state: profile.state, skills: profile.skills,
      linkedinUrl: profile.linkedinUrl, githubUrl: profile.githubUrl,
    },
    certificates: certs,
    items,
    canonical,
    level,
  };
}

/** Public file for a work sample: only while the portfolio is public and the plan shows samples. */
export async function portfolioFileUrl(itemId: string) {
  const item = await db.query.portfolioItems.findFirst({
    where: eq(portfolioItems.id, itemId),
    with: { submission: { columns: { fileKey: true, fileName: true } } },
  });
  if (!item?.submission?.fileKey) throw new UserError("File not found.", "not_found");
  const profile = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, item.userId) });
  if (!profile?.portfolioPublic || !showsSamples(await portfolioLevel(item.userId))) throw new UserError("File not found.", "not_found");
  return storage().signedUrl(item.submission.fileKey, { downloadName: item.submission.fileName ?? undefined });
}


