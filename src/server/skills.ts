import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { enrollments, modules, reviews, reviewScores, rubricCriteria, simulations, studentProfiles, submissions, tasks } from "@/db/schema";
import { featureOn, getPlanFeatures } from "@/lib/access/features";
import { decideAccess } from "@/lib/access/simulation";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";

/**
 * Skills report, built only from assessed work:
 *  - rubric scores on criteria tagged with a skill (weight 1)
 *  - best quiz score per quiz, credited to the simulation's skills (weight 0.5)
 * Plus plan: scores per skill. Pro plan: plus the evidence behind each score
 * and suggested next simulations for weaker or untested skills.
 */

export type Evidence = { skill: string; pct: number; weight: number; source: string; kind: "rubric" | "quiz" };
export type SkillLine = { skill: string; pct: number; evidence: number; level: "Strong" | "Solid" | "Developing" | "Early"; sources: Evidence[] };

const key = (s: string) => s.trim().toLowerCase();
export const levelFor = (pct: number): SkillLine["level"] => (pct >= 80 ? "Strong" : pct >= 60 ? "Solid" : pct >= 40 ? "Developing" : "Early");

/** Pure: weighted average per skill, strongest first. */
export function computeSkills(evidence: Evidence[]): SkillLine[] {
  const groups = new Map<string, { name: string; sum: number; w: number; items: Evidence[] }>();
  for (const e of evidence) {
    if (!e.skill.trim()) continue;
    const g = groups.get(key(e.skill)) ?? { name: e.skill.trim(), sum: 0, w: 0, items: [] };
    g.sum += e.pct * e.weight;
    g.w += e.weight;
    g.items.push(e);
    groups.set(key(e.skill), g);
  }
  return [...groups.values()]
    .map((g) => {
      const pct = Math.round(g.sum / g.w);
      return { skill: g.name, pct, evidence: g.items.length, level: levelFor(pct), sources: g.items };
    })
    .sort((a, b) => b.pct - a.pct || b.evidence - a.evidence || a.skill.localeCompare(b.skill));
}

async function gatherEvidence(userId: string): Promise<Evidence[]> {
  const [rubric, quiz] = await Promise.all([
    db
      .select({ skill: rubricCriteria.skill, score: reviewScores.score, max: rubricCriteria.maxScore, sim: simulations.title, module: modules.title })
      .from(reviewScores)
      .innerJoin(rubricCriteria, eq(rubricCriteria.id, reviewScores.criterionId))
      .innerJoin(reviews, eq(reviews.id, reviewScores.reviewId))
      .innerJoin(submissions, eq(submissions.id, reviews.submissionId))
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .innerJoin(modules, eq(modules.id, tasks.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .where(and(eq(submissions.userId, userId), isNotNull(rubricCriteria.skill))),
    db
      .select({ best: sql<number>`max(${submissions.scorePct})::int`, skills: simulations.skills, sim: simulations.title, module: modules.title })
      .from(submissions)
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .innerJoin(modules, eq(modules.id, tasks.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .where(and(eq(submissions.userId, userId), eq(tasks.type, "QUIZ")))
      .groupBy(tasks.id, simulations.skills, simulations.title, modules.title),
  ]);
  return [
    ...rubric.map((r) => ({ skill: r.skill!, pct: Math.round((100 * r.score) / r.max), weight: 1, source: `${r.sim}: ${r.module}`, kind: "rubric" as const })),
    ...quiz.flatMap((q) => q.skills.map((s) => ({ skill: s, pct: q.best ?? 0, weight: 0.5, source: `${q.sim}: ${q.module} (quiz)`, kind: "quiz" as const }))),
  ];
}

export async function skillsReport(actor: Actor) {
  if (actor.role !== "STUDENT") throw new UserError("Only students have a skills report.", "forbidden");
  const tier = await getUserTier(actor.id);
  const level = (await getPlanFeatures(tier)).skills_report;
  if (!featureOn(level)) throw new UserError("The skills report is part of the Plus and Pro plans.", "forbidden");
  const lines = computeSkills(await gatherEvidence(actor.id));
  const detailed = level === "detailed";

  let suggestions: { slug: string; title: string; reason: string; canStart: boolean }[] = [];
  if (detailed) {
    const profile = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, actor.id), columns: { skills: true } });
    const tested = new Set(lines.map((l) => key(l.skill)));
    const weak = lines.filter((l) => l.pct < 60).map((l) => key(l.skill));
    const untested = (profile?.skills ?? []).map(key).filter((s) => !tested.has(s));
    const wanted = new Set([...weak, ...untested]);

    const mine = await db.select({ id: enrollments.simulationId }).from(enrollments).where(eq(enrollments.userId, actor.id));
    const enrolled = new Set(mine.map((m) => m.id));
    const sims = await db.query.simulations.findMany({
      where: inArray(simulations.status, ["PUBLISHED"]),
      columns: { id: true, slug: true, title: true, skills: true, status: true, requiredTier: true, earlyAccessUntil: true },
    });
    suggestions = sims
      .filter((s) => !enrolled.has(s.id))
      .map((s) => {
        const hits = s.skills.filter((k) => wanted.has(key(k)) || [...wanted].some((w) => key(k).includes(w)));
        const canStart = decideAccess(s, tier, null).canEnroll;
        return { s, hits, canStart };
      })
      .filter((x) => x.hits.length > 0 || wanted.size === 0)
      .sort((a, b) => b.hits.length - a.hits.length || Number(b.canStart) - Number(a.canStart))
      .slice(0, 3)
      .map(({ s, hits, canStart }) => ({
        slug: s.slug,
        title: s.title,
        canStart,
        reason: hits.length ? `Practises ${hits.join(", ")}` : "A good next step",
      }));
  }
  return { level: detailed ? ("detailed" as const) : ("basic" as const), lines, suggestions };
}
