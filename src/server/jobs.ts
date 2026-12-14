import "server-only";
import { and, desc, eq, ilike, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { applications, companies, cvDocuments, enrollments, jobs, simulations, type StatusChange } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { companyIdOf } from "./guards";
import { notify } from "./notify";

/**
 * Jobs and applications.
 * - Only verified companies can open roles.
 * - Students apply with an explicit consent to share their profile with that company.
 * - Status changes are recorded in the application's history and emailed to the student.
 */

export const APPLICATION_STATUSES = ["APPLIED", "SHORTLISTED", "INTERVIEW", "OFFERED", "REJECTED"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  return r.data;
}

// ───────────────────────────── company: posting ─────────────────────────────

export const jobSchema = z.object({
  title: z.string().trim().min(3, "Add a job title").max(120),
  type: z.enum(["INTERNSHIP", "JOB"]),
  location: z.string().trim().min(2, "Add a location, e.g. Lagos").max(80),
  remote: z.literal("on").optional().transform(Boolean),
  description: z.string().trim().min(30, "The description should be at least 30 characters").max(8000),
  requirements: z.string().trim().max(4000).optional().default(""),
  salaryRange: z.string().trim().max(80).optional().default(""),
  simulationId: z.string().trim().max(40).optional().default(""),
  requireCompletion: z.literal("on").optional().transform(Boolean),
  closesAt: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine((s) => s === "" || !Number.isNaN(Date.parse(s)), "Enter a valid closing date"),
});

async function checkLinkedSimulation(companyId: string, simulationId: string) {
  if (!simulationId) return null;
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, simulationId), columns: { companyId: true, status: true } });
  if (!sim || sim.companyId !== companyId) throw new UserError("Link one of your own simulations.");
  if (sim.status !== "PUBLISHED") throw new UserError("You can only link a simulation that's live.");
  return simulationId;
}

function toValues(v: z.infer<typeof jobSchema>, simulationId: string | null) {
  const closes = v.closesAt ? new Date(`${v.closesAt}T23:59:59+01:00`) : null; // end of day, Lagos
  return {
    title: v.title, type: v.type, location: v.location, remote: v.remote, description: v.description,
    requirements: v.requirements || null, salaryRange: v.salaryRange || null,
    simulationId, requireCompletion: Boolean(simulationId) && v.requireCompletion, closesAt: closes,
  };
}

async function ownedJob(actor: Actor, jobId: string) {
  const companyId = companyIdOf(actor);
  const job = await db.query.jobs.findFirst({ where: eq(jobs.id, jobId) });
  if (!job || job.companyId !== companyId) throw new UserError("Job not found.", "not_found");
  return job;
}

export async function createJob(actor: Actor, raw: unknown) {
  const companyId = companyIdOf(actor);
  const v = parse(jobSchema, raw);
  const simId = await checkLinkedSimulation(companyId, v.simulationId);
  const [row] = await db.insert(jobs).values({ ...toValues(v, simId), companyId, status: "DRAFT" }).returning({ id: jobs.id });
  await audit(db, { actorId: actor.id, action: "job.created", targetType: "Job", targetId: row.id });
  return row.id;
}

export async function updateJob(actor: Actor, jobId: string, raw: unknown) {
  const job = await ownedJob(actor, jobId);
  const v = parse(jobSchema, raw);
  const simId = await checkLinkedSimulation(job.companyId, v.simulationId);
  await db.update(jobs).set(toValues(v, simId)).where(eq(jobs.id, jobId));
}

export async function setJobStatus(actor: Actor, jobId: string, status: "OPEN" | "CLOSED" | "DRAFT") {
  const job = await ownedJob(actor, jobId);
  if (status === "OPEN") {
    const company = await db.query.companies.findFirst({ where: eq(companies.id, job.companyId), columns: { verificationStatus: true } });
    if (company?.verificationStatus !== "VERIFIED") throw new UserError("Your company must be verified before you can publish roles.", "forbidden");
    if (job.closesAt && job.closesAt < new Date()) throw new UserError("The closing date has passed. Change it first.");
  }
  if (status === "DRAFT" && (await db.$count(applications, eq(applications.jobId, jobId))) > 0) {
    throw new UserError("This role has applications. Close it instead.", "conflict");
  }
  await db.update(jobs).set({ status, ...(status === "OPEN" && !job.publishedAt ? { publishedAt: new Date() } : {}) }).where(eq(jobs.id, jobId));
  await audit(db, { actorId: actor.id, action: `job.${status.toLowerCase()}`, targetType: "Job", targetId: jobId });
}

export async function deleteDraftJob(actor: Actor, jobId: string) {
  const job = await ownedJob(actor, jobId);
  if (job.status !== "DRAFT") throw new UserError("Only drafts can be deleted. Close the role instead.", "conflict");
  await db.delete(jobs).where(eq(jobs.id, jobId));
}

export async function loadOwnedJob(actor: Actor, jobId: string) {
  await ownedJob(actor, jobId);
  return (await db.query.jobs.findFirst({ where: eq(jobs.id, jobId), with: { simulation: { columns: { id: true, title: true } } } }))!;
}

// ───────────────────────────── public board ─────────────────────────────

const isOpen = () => and(eq(jobs.status, "OPEN"), or(sql`${jobs.closesAt} is null`, sql`${jobs.closesAt} > now()`))!;

export async function listOpenJobs(filter: { q?: string; type?: string; remote?: boolean; page?: number }) {
  const where: SQL[] = [isOpen(), eq(companies.verificationStatus, "VERIFIED")];
  if (filter.type === "INTERNSHIP" || filter.type === "JOB") where.push(eq(jobs.type, filter.type));
  if (filter.remote) where.push(eq(jobs.remote, true));
  if (filter.q) {
    const like = `%${filter.q.replace(/[%_\\]/g, "\\$&")}%`;
    where.push(or(ilike(jobs.title, like), ilike(jobs.location, like), ilike(companies.name, like), ilike(jobs.description, like))!);
  }
  const page = Math.max(1, filter.page ?? 1);
  const rows = await db
    .select({
      id: jobs.id, title: jobs.title, type: jobs.type, location: jobs.location, remote: jobs.remote, salaryRange: jobs.salaryRange,
      closesAt: jobs.closesAt, publishedAt: jobs.publishedAt, companyName: companies.name, simulationTitle: simulations.title,
      simulationSlug: simulations.slug, requireCompletion: jobs.requireCompletion,
    })
    .from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .leftJoin(simulations, eq(simulations.id, jobs.simulationId))
    .where(and(...where))
    .orderBy(desc(jobs.publishedAt))
    .limit(21)
    .offset((page - 1) * 20);
  return { rows: rows.slice(0, 20), hasMore: rows.length > 20 };
}

export async function loadPublicJob(jobId: string, viewer: Actor | null) {
  const job = await db.query.jobs.findFirst({
    where: eq(jobs.id, jobId),
    with: {
      company: { columns: { name: true, about: true, website: true, verificationStatus: true } },
      simulation: { columns: { id: true, title: true, slug: true, status: true } },
    },
  });
  const ownerViewing = viewer?.role === "COMPANY" && viewer.companyId === job?.companyId;
  if (!job || job.company.verificationStatus !== "VERIFIED" || (job.status !== "OPEN" && !ownerViewing)) {
    // Students who applied can still see a closed role's page.
    if (!job || !viewer || viewer.role !== "STUDENT") return null;
    const mine = await db.query.applications.findFirst({ where: and(eq(applications.jobId, jobId), eq(applications.userId, viewer.id)) });
    if (!mine) return null;
  }
  const open = job.status === "OPEN" && (!job.closesAt || job.closesAt > new Date());
  let application = null;
  let completedSimulation = false;
  if (viewer?.role === "STUDENT") {
    application = (await db.query.applications.findFirst({ where: and(eq(applications.jobId, jobId), eq(applications.userId, viewer.id)) })) ?? null;
    if (job.simulationId) {
      completedSimulation = Boolean(
        await db.query.enrollments.findFirst({
          where: and(eq(enrollments.userId, viewer.id), eq(enrollments.simulationId, job.simulationId), isNotNull(enrollments.completedAt)),
        }),
      );
    }
  }
  return { job, open, application, completedSimulation };
}

// ───────────────────────────── students: applying ─────────────────────────────

export async function applyToJob(actor: Actor, jobId: string, raw: Record<string, unknown>) {
  if (actor.role !== "STUDENT") throw new UserError("Only student accounts can apply.", "forbidden");
  const v = parse(
    z.object({
      coverNote: z.string().trim().max(2000, "Keep your note under 2,000 characters.").optional().default(""),
      consent: z.literal("on", { message: "Tick the box to share your profile with this company." }),
      cvDocumentId: z.string().trim().max(40).optional().default(""),
    }),
    raw,
  );
  const rl = await rateLimit(`apply:${actor.id}`, 20, 60 * 60);
  if (!rl.ok) throw new UserError("You've sent a lot of applications in the last hour. Please try again later.");

  const data = await loadPublicJob(jobId, actor);
  if (!data || !data.open) throw new UserError("This role isn't open for applications.", "conflict");
  if (data.application) throw new UserError("You've already applied for this role.", "conflict");
  if (data.job.requireCompletion && !data.completedSimulation) {
    throw new UserError(`Finish “${data.job.simulation?.title}” first: this company asks applicants to complete it.`, "forbidden");
  }

  if (v.cvDocumentId) {
    const cv = await db.query.cvDocuments.findFirst({ where: eq(cvDocuments.id, v.cvDocumentId), columns: { userId: true } });
    if (!cv || cv.userId !== actor.id) throw new UserError("Choose one of your own CVs.");
  }

  const now = new Date().toISOString();
  const [row] = await db
    .insert(applications)
    .values({
      jobId, userId: actor.id, status: "APPLIED", coverNote: v.coverNote || null, cvDocumentId: v.cvDocumentId || null,
      history: [{ status: "APPLIED", at: now, by: actor.id }],
    })
    .onConflictDoNothing()
    .returning({ id: applications.id });
  if (!row) throw new UserError("You've already applied for this role.", "conflict");
  await audit(db, { actorId: actor.id, action: "application.created", targetType: "Application", targetId: row.id, data: { jobId, consentToShare: true } });
  await notify.applicationReceived(data.job.companyId, data.job.title, jobId);
  return row.id;
}

export async function withdrawApplication(actor: Actor, applicationId: string) {
  const app = await db.query.applications.findFirst({ where: eq(applications.id, applicationId) });
  if (!app || app.userId !== actor.id) throw new UserError("Application not found.", "not_found");
  if (app.status === "OFFERED") throw new UserError("You have an offer for this role. Reply to the company directly.", "conflict");
  await db.delete(applications).where(eq(applications.id, applicationId));
  await audit(db, { actorId: actor.id, action: "application.withdrawn", targetType: "Application", targetId: applicationId, data: { jobId: app.jobId } });
}

export async function myApplications(actor: Actor) {
  return db.query.applications.findMany({
    where: eq(applications.userId, actor.id),
    orderBy: desc(applications.updatedAt),
    with: { job: { columns: { id: true, title: true, type: true, location: true, status: true }, with: { company: { columns: { name: true } } } } },
  });
}

// ───────────────────────────── company: pipeline ─────────────────────────────

export async function listApplicants(actor: Actor, jobId: string, status?: string) {
  await ownedJob(actor, jobId);
  const where = [eq(applications.jobId, jobId)];
  if ((APPLICATION_STATUSES as readonly string[]).includes(status ?? "")) where.push(eq(applications.status, status as ApplicationStatus));
  return db.query.applications.findMany({
    where: and(...where),
    orderBy: desc(applications.createdAt),
    with: { user: { columns: { id: true, name: true, email: true }, with: { studentProfile: { columns: { headline: true, school: true, state: true } } } } },
  });
}

export async function setApplicationStatus(actor: Actor, applicationId: string, status: string) {
  const companyId = companyIdOf(actor);
  if (!(APPLICATION_STATUSES as readonly string[]).includes(status)) throw new UserError("Choose a valid status.");
  const app = await db.query.applications.findFirst({ where: eq(applications.id, applicationId), with: { job: true } });
  if (!app || app.job.companyId !== companyId) throw new UserError("Application not found.", "not_found");
  if (app.status === status) return;
  const history: StatusChange[] = [...app.history, { status, at: new Date().toISOString(), by: actor.id }];
  await db.update(applications).set({ status: status as ApplicationStatus, history }).where(eq(applications.id, applicationId));
  await audit(db, { actorId: actor.id, action: "application.status_changed", targetType: "Application", targetId: applicationId, data: { from: app.status, to: status } });
  await notify.applicationStatus(app.userId, app.job.title, status);
}

export async function applicationCounts(companyId: string) {
  const rows = await db
    .select({ status: applications.status, n: sql<number>`count(*)::int` })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .where(eq(jobs.companyId, companyId))
    .groupBy(applications.status);
  return Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<ApplicationStatus, number>;
}

export async function ownedPublishedSimulations(companyId: string) {
  return db.query.simulations.findMany({
    where: and(eq(simulations.companyId, companyId), inArray(simulations.status, ["PUBLISHED"])),
    columns: { id: true, title: true },
  });
}
