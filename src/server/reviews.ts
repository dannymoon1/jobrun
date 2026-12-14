import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  applications,
  jobs,
  modules,
  reviews,
  reviewScores,
  rubricCriteria,
  simulations,
  studentProfiles,
  submissions,
  tasks,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { companyIdOf } from "./guards";

/**
 * Company review of student work on its own simulations.
 *
 * Privacy (NDPA): a company sees a student's name only if the student opted in
 * to recruiter visibility or applied to one of the company's roles. Otherwise
 * the work is shown under a stable pseudonym that differs per company.
 */

export function pseudonym(userId: string, companyId: string) {
  return "Student " + createHash("sha256").update(`${companyId}:${userId}`).digest("hex").slice(0, 6).toUpperCase();
}

export async function visibleStudentIds(companyId: string, userIds: string[]) {
  if (!userIds.length) return new Set<string>();
  const [optedIn, applied] = await Promise.all([
    db
      .select({ id: studentProfiles.userId })
      .from(studentProfiles)
      .where(and(inArray(studentProfiles.userId, userIds), eq(studentProfiles.recruiterOptIn, true))),
    db
      .select({ id: applications.userId })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(and(inArray(applications.userId, userIds), eq(jobs.companyId, companyId))),
  ]);
  return new Set([...optedIn, ...applied].map((r) => r.id));
}

export async function listSubmissions(actor: Actor, filter: "pending" | "reviewed") {
  const companyId = companyIdOf(actor);
  const rows = await db
    .select({
      id: submissions.id,
      status: submissions.status,
      createdAt: submissions.createdAt,
      attempt: submissions.attempt,
      userId: submissions.userId,
      userName: users.name,
      taskType: tasks.type,
      moduleTitle: modules.title,
      moduleOrder: modules.order,
      simTitle: simulations.title,
    })
    .from(submissions)
    .innerJoin(tasks, eq(tasks.id, submissions.taskId))
    .innerJoin(modules, eq(modules.id, tasks.moduleId))
    .innerJoin(simulations, eq(simulations.id, modules.simulationId))
    .innerJoin(users, eq(users.id, submissions.userId))
    .where(
      and(
        eq(simulations.companyId, companyId),
        ne(tasks.type, "QUIZ"),
        eq(submissions.status, filter === "pending" ? "SUBMITTED" : "REVIEWED"),
      ),
    )
    .orderBy(filter === "pending" ? asc(submissions.createdAt) : desc(submissions.createdAt))
    .limit(200);
  const visible = await visibleStudentIds(companyId, [...new Set(rows.map((r) => r.userId))]);
  return rows.map(({ userId, userName, ...r }) => ({
    ...r,
    student: visible.has(userId) && userName ? userName : pseudonym(userId, companyId),
  }));
}

async function ownedSubmission(actor: Actor, submissionId: string) {
  const companyId = companyIdOf(actor);
  const sub = await db.query.submissions.findFirst({
    where: eq(submissions.id, submissionId),
    with: {
      user: { columns: { id: true, name: true } },
      review: { with: { scores: true } },
      task: {
        with: {
          criteria: { orderBy: asc(rubricCriteria.order) },
          module: { with: { simulation: { columns: { id: true, title: true, companyId: true } } } },
        },
      },
    },
  });
  if (!sub || sub.task.module.simulation.companyId !== companyId) throw new UserError("Submission not found.", "not_found");
  if (sub.task.type === "QUIZ") throw new UserError("Quizzes are graded automatically.", "conflict");
  return { sub, companyId };
}

export async function loadSubmissionForReview(actor: Actor, submissionId: string) {
  const { sub, companyId } = await ownedSubmission(actor, submissionId);
  const visible = await visibleStudentIds(companyId, [sub.userId]);
  const { user, ...rest } = sub;
  return { ...rest, student: visible.has(user.id) && user.name ? user.name : pseudonym(user.id, companyId), identified: visible.has(user.id) };
}

export async function saveReview(actor: Actor, submissionId: string, raw: Record<string, unknown>) {
  const { sub } = await ownedSubmission(actor, submissionId);
  const criteria = sub.task.criteria;
  if (!criteria.length) throw new UserError("This task has no rubric.", "conflict");

  const scores = criteria.map((c) => {
    const v = raw[`score_${c.id}`];
    const n = z.coerce.number().int().min(0).max(c.maxScore).safeParse(v);
    if (v === undefined || v === "" || !n.success) throw new UserError(`Give a score from 0 to ${c.maxScore} for “${c.title}”.`);
    return { criterionId: c.id, score: n.data };
  });
  const feedback = z.string().trim().max(3000, "Keep feedback under 3,000 characters.").safeParse(raw.feedback ?? "");
  if (!feedback.success) throw new UserError(feedback.error.issues[0].message);

  const totalScore = scores.reduce((a, s) => a + s.score, 0);
  const maxScore = criteria.reduce((a, c) => a + c.maxScore, 0);

  await db.transaction(async (tx) => {
    const [review] = await tx
      .insert(reviews)
      .values({ submissionId, reviewerId: actor.id, feedback: feedback.data || null, totalScore, maxScore })
      .onConflictDoUpdate({
        target: reviews.submissionId,
        set: { reviewerId: actor.id, feedback: feedback.data || null, totalScore, maxScore, createdAt: new Date() },
      })
      .returning({ id: reviews.id });
    await tx.delete(reviewScores).where(eq(reviewScores.reviewId, review.id));
    await tx.insert(reviewScores).values(scores.map((s) => ({ ...s, reviewId: review.id })));
    await tx.update(submissions).set({ status: "REVIEWED" }).where(eq(submissions.id, submissionId));
    await audit(tx, {
      actorId: actor.id,
      action: sub.review ? "submission.review_updated" : "submission.reviewed",
      targetType: "Submission",
      targetId: submissionId,
      data: { totalScore, maxScore },
    });
  });
}
