import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { applications, certificates, cvDocuments, jobs, studentProfiles, users } from "@/db/schema";
import { getPlanFeatures } from "@/lib/access/features";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";

/**
 * CV builder. Plus: the Classic template. Pro: Classic, Modern and Compact.
 * CVs are kept after a downgrade and can still be viewed and printed; editing
 * and creating need the plan, and extra templates fall back to Classic.
 */

export const TEMPLATES = {
  classic: { label: "Classic", pro: false },
  modern: { label: "Modern", pro: true },
  compact: { label: "Compact", pro: true },
} as const;
export type TemplateId = keyof typeof TEMPLATES;

const str = (max: number) => z.string().trim().max(max).default("");
const httpsUrl = z.union([z.literal(""), z.string().trim().url().startsWith("https://", "Links must start with https://").max(200)]);

export const cvContentSchema = z.object({
  name: z.string().trim().min(2, "Add your name").max(80),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email").max(120)]).default(""),
  phone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, "Phone numbers can only contain digits, spaces and + ( ) -").default(""),
  location: str(80),
  links: z.array(z.object({ label: str(30), url: httpsUrl })).max(4).default([]),
  summary: str(800),
  education: z.array(z.object({ school: str(120), course: str(120), start: str(20), end: str(20) })).max(5).default([]),
  experience: z.array(z.object({ role: str(100), org: str(100), start: str(20), end: str(20), bullets: str(1500) })).max(8).default([]),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  certificateCodes: z.array(z.string().trim().max(20)).max(20).default([]),
  extras: str(1000),
});
export type CvContent = z.infer<typeof cvContentSchema>;

async function cvLevel(userId: string) {
  const v = (await getPlanFeatures(await getUserTier(userId))).cv_builder;
  return v === "extra_templates" ? "extra" : v === "standard" ? "standard" : "none";
}

async function requireBuilder(actor: Actor, template?: string) {
  if (actor.role !== "STUDENT") throw new UserError("Only students can build CVs.", "forbidden");
  const level = await cvLevel(actor.id);
  if (level === "none") throw new UserError("The CV builder is part of the Plus and Pro plans.", "forbidden");
  if (template) {
    const t = TEMPLATES[template as TemplateId];
    if (!t) throw new UserError("Choose a template.");
    if (t.pro && level !== "extra") throw new UserError(`The ${t.label} template is part of the Pro plan.`, "forbidden");
  }
  return level;
}

/** Starts a CV from the student's profile and certificates. */
export async function createCv(actor: Actor, template: string = "classic") {
  await requireBuilder(actor, template);
  if ((await db.$count(cvDocuments, eq(cvDocuments.userId, actor.id))) >= 5) throw new UserError("You can keep up to 5 CVs. Delete one first.");
  const [user, profile, certs] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, actor.id), columns: { name: true, email: true } }),
    db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, actor.id) }),
    db.query.certificates.findMany({ where: and(eq(certificates.userId, actor.id), isNull(certificates.revokedAt)), columns: { code: true } }),
  ]);
  const content: CvContent = cvContentSchema.parse({
    name: user?.name ?? "",
    email: user?.email ?? "",
    location: profile?.state ? `${profile.state}, Nigeria` : "",
    links: [
      ...(profile?.linkedinUrl ? [{ label: "LinkedIn", url: profile.linkedinUrl }] : []),
      ...(profile?.githubUrl ? [{ label: "GitHub", url: profile.githubUrl }] : []),
    ],
    summary: profile?.bio ?? profile?.headline ?? "",
    education: profile?.school ? [{ school: profile.school, course: profile.course ?? "", start: "", end: profile.graduationYear ? String(profile.graduationYear) : "" }] : [],
    skills: profile?.skills ?? [],
    certificateCodes: certs.map((c) => c.code),
  });
  const [row] = await db
    .insert(cvDocuments)
    .values({ userId: actor.id, title: `CV ${new Date().toLocaleDateString("en-NG", { month: "short", year: "numeric" })}`, template, content })
    .returning({ id: cvDocuments.id });
  return row.id;
}

async function ownCv(actor: Actor, id: string) {
  const cv = await db.query.cvDocuments.findFirst({ where: eq(cvDocuments.id, id) });
  if (!cv || cv.userId !== actor.id) throw new UserError("CV not found.", "not_found");
  return cv;
}

export async function updateCv(actor: Actor, id: string, raw: { title?: unknown; template?: unknown; content?: unknown }) {
  await ownCv(actor, id);
  const template = String(raw.template ?? "classic");
  await requireBuilder(actor, template);
  const title = z.string().trim().min(1, "Give the CV a name").max(60).safeParse(raw.title);
  if (!title.success) throw new UserError(title.error.issues[0].message);
  let json: unknown;
  try {
    json = typeof raw.content === "string" ? JSON.parse(raw.content) : raw.content;
  } catch {
    throw new UserError("Something went wrong reading your CV. Please try again.");
  }
  const content = cvContentSchema.safeParse(json);
  if (!content.success) {
    const i = content.error.issues[0];
    throw new UserError(`${i.path.join(" › ")}: ${i.message}`);
  }
  await db.update(cvDocuments).set({ title: title.data, template, content: content.data }).where(eq(cvDocuments.id, id));
}

export async function deleteCv(actor: Actor, id: string) {
  await ownCv(actor, id);
  await db.update(applications).set({ cvDocumentId: null }).where(eq(applications.cvDocumentId, id));
  await db.delete(cvDocuments).where(eq(cvDocuments.id, id));
}

export async function listCvs(actor: Actor) {
  return db.query.cvDocuments.findMany({
    where: eq(cvDocuments.userId, actor.id),
    orderBy: desc(cvDocuments.updatedAt),
    columns: { id: true, title: true, template: true, updatedAt: true },
  });
}

export async function loadCvForEditing(actor: Actor, id: string) {
  const cv = await ownCv(actor, id);
  const level = await cvLevel(actor.id);
  const certs = await db.query.certificates.findMany({
    where: and(eq(certificates.userId, actor.id), isNull(certificates.revokedAt)),
    with: { simulation: { columns: { title: true }, with: { company: { columns: { name: true } } } } },
  });
  return { cv: { ...cv, content: cvContentSchema.parse(cv.content) }, level, certificates: certs };
}

/**
 * View/print. Allowed for the owner, admins, and a company that received an
 * application with this CV attached.
 */
export async function loadCvForViewing(viewer: Actor, id: string) {
  const cv = await db.query.cvDocuments.findFirst({ where: eq(cvDocuments.id, id) });
  if (!cv) throw new UserError("CV not found.", "not_found");
  let allowed = viewer.role === "ADMIN" || viewer.id === cv.userId;
  if (!allowed && viewer.role === "COMPANY" && viewer.companyId) {
    const [hit] = await db
      .select({ id: applications.id })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(and(eq(applications.cvDocumentId, id), eq(jobs.companyId, viewer.companyId)))
      .limit(1);
    allowed = Boolean(hit);
  }
  if (!allowed) throw new UserError("CV not found.", "not_found");
  const content = cvContentSchema.parse(cv.content);
  const level = await cvLevel(cv.userId);
  const t = TEMPLATES[cv.template as TemplateId];
  const template: TemplateId = t && (!t.pro || level === "extra") ? (cv.template as TemplateId) : "classic";
  const certs = content.certificateCodes.length
    ? await db.query.certificates.findMany({
        where: and(eq(certificates.userId, cv.userId), isNull(certificates.revokedAt)),
        with: { simulation: { columns: { title: true }, with: { company: { columns: { name: true } } } } },
      })
    : [];
  return {
    title: cv.title,
    template,
    content,
    certificates: certs.filter((c) => content.certificateCodes.includes(c.code)),
    isOwner: viewer.id === cv.userId,
  };
}
