import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { applications, enrollments, jobs, modules, shortlistEntries, simulations, submissions, tasks } from "@/db/schema";
import { applicationCounts } from "./jobs";

// Qualified explicitly: inside correlated subqueries a bare "id" is ambiguous.
const SIM_ID = sql.raw('"simulations"."id"');

/** Company hiring dashboard: one query per metric family, all scoped to the company. */
export async function companyDashboard(companyId: string) {
  const perSim = await db
    .select({
      id: simulations.id,
      title: simulations.title,
      status: simulations.status,
      tier: simulations.requiredTier,
      enrolments: sql<number>`(select count(*) from ${enrollments} e where e.simulation_id = ${SIM_ID})::int`,
      completions: sql<number>`(select count(*) from ${enrollments} e where e.simulation_id = ${SIM_ID} and e.completed_at is not null)::int`,
      toReview: sql<number>`(select count(*) from ${submissions} s join ${tasks} t on t.id = s.task_id join ${modules} m on m.id = t.module_id
                             where m.simulation_id = ${SIM_ID} and s.status = 'SUBMITTED' and t.type <> 'QUIZ')::int`,
      avgQuiz: sql<number | null>`(select round(avg(s.score_pct)) from ${submissions} s join ${tasks} t on t.id = s.task_id join ${modules} m on m.id = t.module_id
                             where m.simulation_id = ${SIM_ID} and t.type = 'QUIZ')::int`,
    })
    .from(simulations)
    .where(and(eq(simulations.companyId, companyId), sql`${simulations.status} in ('PUBLISHED','ARCHIVED')`))
    .orderBy(desc(simulations.publishedAt));

  const [apps, shortlist, openJobs, recent] = await Promise.all([
    applicationCounts(companyId),
    db.$count(shortlistEntries, eq(shortlistEntries.companyId, companyId)),
    db.$count(jobs, and(eq(jobs.companyId, companyId), eq(jobs.status, "OPEN"))),
    db
      .select({ id: applications.id, status: applications.status, createdAt: applications.createdAt, jobId: jobs.id, jobTitle: jobs.title, userId: applications.userId })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(eq(jobs.companyId, companyId))
      .orderBy(desc(applications.createdAt))
      .limit(5),
  ]);

  const totals = perSim.reduce(
    (a, s) => ({ enrolments: a.enrolments + s.enrolments, completions: a.completions + s.completions, toReview: a.toReview + s.toReview }),
    { enrolments: 0, completions: 0, toReview: 0 },
  );
  return { perSim, totals, apps, shortlist, openJobs, recent };
}
