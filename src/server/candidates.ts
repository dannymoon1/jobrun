import "server-only";
import { and, desc, eq, ilike, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  applications,
  certificates,
  enrollments,
  jobs,
  modules,
  reviews,
  shortlistEntries,
  simulations,
  studentProfiles,
  submissions,
  tasks,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { companyIdOf } from "./guards";
import { notify } from "./notify";
import { visibleStudentIds } from "./reviews";

/**
 * Recruiter search and candidate profiles.
 *
 * Who a company can see: students who opted in to recruiter visibility, or who
 * applied to one of that company's roles. Nobody else, ever.
 *
 * Ranking: computed by rankCandidates() from skills and completed work only.
 * The candidate's plan is deliberately not an input, so paying can't change
 * anyone's position or score.
 */

// ───────────────────────────── ranking (pure) ─────────────────────────────

export type CandidateFacts = {
  userId: string;
  profileSkills: string[];
  completed: { simulationId: string; companyId: string; skills: string[]; completedAt: Date }[];
  reviewPct: number | null; // average rubric score across reviewed work, 0–100
  quizPct: number | null; // average passing quiz score, 0–100
};

const norm = (s: string) => s.trim().toLowerCase();

export function scoreCandidate(c: CandidateFacts, query: { skills: string[]; companyId: string }) {
  const have = new Set([...c.profileSkills, ...c.completed.flatMap((x) => x.skills)].map(norm));
  const wanted = [...new Set(query.skills.map(norm).filter(Boolean))];
  const matched = wanted.filter((s) => [...have].some((h) => h === s || h.includes(s)));
  const ownSims = c.completed.filter((x) => x.companyId === query.companyId).length;
  const score =
    matched.length * 3 +
    Math.min(c.completed.length, 10) * 2 +
    Math.min(ownSims, 3) * 3 +
    (c.reviewPct ?? 0) / 25 +
    (c.quizPct ?? 0) / 50;
  return { score: Math.round(score * 10) / 10, matchedSkills: matched };
}

export function rankCandidates(cands: CandidateFacts[], query: { skills: string[]; companyId: string }) {
  return cands
    .map((c) => ({ ...c, ...scoreCandidate(c, query), lastCompleted: Math.max(0, ...c.completed.map((x) => x.completedAt.getTime())) }))
    .sort((a, b) => b.score - a.score || b.lastCompleted - a.lastCompleted || a.userId.localeCompare(b.userId));
}

// ───────────────────────────── facts loader ─────────────────────────────

async function loadFacts(userIds: string[]): Promise<Map<string, CandidateFacts>> {
  const out = new Map<string, CandidateFacts>();
  if (!userIds.length) return out;
  const [profiles, done, reviewAvg, quizAvg] = await Promise.all([
    db.select({ userId: studentProfiles.userId, skills: studentProfiles.skills }).from(studentProfiles).where(inArray(studentProfiles.userId, userIds)),
    db
      .select({ userId: enrollments.userId, simulationId: simulations.id, companyId: simulations.companyId, skills: simulations.skills, completedAt: enrollments.completedAt })
      .from(enrollments)
      .innerJoin(simulations, eq(simulations.id, enrollments.simulationId))
      .where(and(inArray(enrollments.userId, userIds), isNotNull(enrollments.completedAt))),
    db
      .select({ userId: submissions.userId, pct: sql<number>`avg(100.0 * ${reviews.totalScore} / nullif(${reviews.maxScore}, 0))::float` })
      .from(reviews)
      .innerJoin(submissions, eq(submissions.id, reviews.submissionId))
      .where(inArray(submissions.userId, userIds))
      .groupBy(submissions.userId),
    db
      .select({ userId: submissions.userId, pct: sql<number>`avg(${submissions.scorePct})::float` })
      .from(submissions)
      .where(and(inArray(submissions.userId, userIds), eq(submissions.status, "PASSED")))
      .groupBy(submissions.userId),
  ]);
  for (const id of userIds) {
    out.set(id, {
      userId: id,
      profileSkills: profiles.find((p) => p.userId === id)?.skills ?? [],
      completed: done.filter((d) => d.userId === id).map((d) => ({ ...d, completedAt: d.completedAt! })),
      reviewPct: reviewAvg.find((r) => r.userId === id)?.pct ?? null,
      quizPct: quizAvg.find((r) => r.userId === id)?.pct ?? null,
    });
  }
  return out;
}

// ───────────────────────────── search ─────────────────────────────

export const searchSchema = z.object({
  skills: z.string().trim().max(200).optional().default(""),
  state: z.string().trim().max(40).optional().default(""),
  school: z.string().trim().max(80).optional().default(""),
  simulationId: z.string().trim().max(40).optional().default(""),
});

export async function searchCandidates(actor: Actor, raw: unknown) {
  const companyId = companyIdOf(actor);
  const q = searchSchema.parse(raw ?? {});
  const skills = q.skills.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
  const esc = (s: string) => `%${s.replace(/[%_\\]/g, "\\$&")}%`;

  const where: SQL[] = [eq(studentProfiles.recruiterOptIn, true), eq(users.role, "STUDENT"), eq(users.status, "ACTIVE")];
  if (q.state) where.push(ilike(studentProfiles.state, esc(q.state)));
  if (q.school) where.push(ilike(studentProfiles.school, esc(q.school)));
  if (q.simulationId) {
    where.push(sql`exists (select 1 from ${enrollments} e where e.user_id = ${users.id} and e.simulation_id = ${q.simulationId} and e.completed_at is not null)`);
  }
  if (skills.length) {
    // Any requested skill in the profile or in a completed simulation's skills.
    const conds = skills.map(
      (s) => sql`(exists (select 1 from unnest(${studentProfiles.skills}) k where k ilike ${esc(s)})
        or exists (select 1 from ${enrollments} e join ${simulations} s on s.id = e.simulation_id
                   where e.user_id = ${users.id} and e.completed_at is not null
                   and exists (select 1 from unnest(s.skills) k where k ilike ${esc(s)})))`,
    );
    where.push(sql`(${sql.join(conds, sql` or `)})`);
  }

  const people = await db
    .select({
      id: users.id, name: users.name, headline: studentProfiles.headline, school: studentProfiles.school,
      course: studentProfiles.course, state: studentProfiles.state, graduationYear: studentProfiles.graduationYear,
    })
    .from(users)
    .innerJoin(studentProfiles, eq(studentProfiles.userId, users.id))
    .where(and(...where))
    .limit(500);

  const facts = await loadFacts(people.map((p) => p.id));
  const ranked = rankCandidates([...facts.values()], { skills, companyId });
  const shortlisted = new Set(
    (await db.select({ id: shortlistEntries.userId }).from(shortlistEntries).where(eq(shortlistEntries.companyId, companyId))).map((r) => r.id),
  );
  return ranked.slice(0, 50).map((r) => {
    const p = people.find((x) => x.id === r.userId)!;
    return { ...p, score: r.score, matchedSkills: r.matchedSkills, completedCount: r.completed.length, reviewPct: r.reviewPct, shortlisted: shortlisted.has(r.userId) };
  });
}

// ───────────────────────────── profile view ─────────────────────────────

async function assertVisible(companyId: string, userId: string) {
  const visible = await visibleStudentIds(companyId, [userId]);
  if (!visible.has(userId)) throw new UserError("Candidate not found.", "not_found");
}

export async function loadCandidate(actor: Actor, userId: string) {
  const companyId = companyIdOf(actor);
  await assertVisible(companyId, userId);
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, name: true, email: true },
    with: { studentProfile: true },
  });
  if (!user) throw new UserError("Candidate not found.", "not_found");

  const [apps, certs, ownWork, shortlist, facts] = await Promise.all([
    db
      .select({ id: applications.id, status: applications.status, jobId: jobs.id, jobTitle: jobs.title, coverNote: applications.coverNote, createdAt: applications.createdAt })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(and(eq(applications.userId, userId), eq(jobs.companyId, companyId))),
    db.query.certificates.findMany({
      where: and(eq(certificates.userId, userId), sql`${certificates.revokedAt} is null`),
      orderBy: desc(certificates.issuedAt),
      with: { simulation: { columns: { title: true, skills: true }, with: { company: { columns: { name: true } } } } },
    }),
    // Work on THIS company's simulations only: other companies' reviews stay private.
    db
      .select({
        submissionId: submissions.id, simTitle: simulations.title, moduleTitle: modules.title, status: submissions.status,
        total: reviews.totalScore, max: reviews.maxScore, createdAt: submissions.createdAt,
      })
      .from(submissions)
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .innerJoin(modules, eq(modules.id, tasks.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .leftJoin(reviews, eq(reviews.submissionId, submissions.id))
      .where(and(eq(submissions.userId, userId), eq(simulations.companyId, companyId), sql`${tasks.type} <> 'QUIZ'`))
      .orderBy(desc(submissions.createdAt)),
    db.query.shortlistEntries.findFirst({ where: and(eq(shortlistEntries.companyId, companyId), eq(shortlistEntries.userId, userId)) }),
    loadFacts([userId]),
  ]);
  return {
    user: { id: user.id, name: user.name, profile: user.studentProfile },
    // Email only once they've applied to you; opted-in students are contacted via "invite to apply".
    email: apps.length ? user.email : null,
    applications: apps,
    certificates: certs,
    ownWork,
    shortlist: shortlist ?? null,
    facts: facts.get(userId)!,
  };
}

// ───────────────────────────── shortlist ─────────────────────────────

export async function shortlistAdd(actor: Actor, userId: string, raw: Record<string, unknown>) {
  const companyId = companyIdOf(actor);
  await assertVisible(companyId, userId);
  const note = z.string().trim().max(500).optional().default("").parse(raw.note ?? "");
  await db
    .insert(shortlistEntries)
    .values({ companyId, userId, note: note || null })
    .onConflictDoUpdate({ target: [shortlistEntries.companyId, shortlistEntries.userId], set: { note: note || null } });
}

export async function shortlistRemove(actor: Actor, userId: string) {
  const companyId = companyIdOf(actor);
  await db.delete(shortlistEntries).where(and(eq(shortlistEntries.companyId, companyId), eq(shortlistEntries.userId, userId)));
}

/** The shortlist, filtered by current visibility (someone who opts out disappears). */
export async function listShortlist(actor: Actor) {
  const companyId = companyIdOf(actor);
  const rows = await db.query.shortlistEntries.findMany({
    where: eq(shortlistEntries.companyId, companyId),
    orderBy: desc(shortlistEntries.createdAt),
    with: { user: { columns: { id: true, name: true }, with: { studentProfile: { columns: { headline: true, school: true, state: true } } } } },
  });
  const visible = await visibleStudentIds(companyId, rows.map((r) => r.userId));
  return rows.filter((r) => visible.has(r.userId));
}

export async function inviteToApply(actor: Actor, userId: string, jobId: string) {
  const companyId = companyIdOf(actor);
  await assertVisible(companyId, userId);
  const job = await db.query.jobs.findFirst({ where: eq(jobs.id, jobId), with: { company: { columns: { name: true } } } });
  if (!job || job.companyId !== companyId || job.status !== "OPEN") throw new UserError("Choose one of your open roles.");
  const rl = await rateLimit(`invite:${companyId}:${userId}`, 3, 7 * 24 * 3600);
  if (!rl.ok) throw new UserError("You've already invited this person recently.");
  await notify.inviteToApply(userId, job.company.name, job.title, job.id);
  await audit(db, { actorId: actor.id, action: "candidate.invited", targetType: "User", targetId: userId, data: { jobId } });
}
