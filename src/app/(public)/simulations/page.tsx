import Link from "next/link";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { SimCard } from "@/components/sim/sim-card";
import { db } from "@/db";
import { companies, enrollments, simulations } from "@/db/schema";
import { decideAccess } from "@/lib/access/simulation";
import { getCurrentUser } from "@/lib/auth/session";
import { studentTier } from "@/server/learning";

// Reads live data (admin-editable), so render per request rather than at build time.
export const dynamic = "force-dynamic";

export const metadata = { title: "Simulations" };

const PAGE = 24;
const tiers = ["FREE", "PLUS", "PRO"] as const;
const levels = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;

export default async function Simulations({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tier?: string; level?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const tier = tiers.find((t) => t === sp.tier);
  const level = levels.find((l) => l === sp.level);
  const page = Math.max(1, Number(sp.page) || 1);

  const where: SQL[] = [eq(simulations.status, "PUBLISHED")];
  if (tier) where.push(eq(simulations.requiredTier, tier));
  if (level) where.push(eq(simulations.difficulty, level));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    where.push(
      or(
        ilike(simulations.title, like),
        ilike(simulations.summary, like),
        ilike(companies.name, like),
        sql`exists (select 1 from unnest(${simulations.skills}) s where s ilike ${like})`,
      )!,
    );
  }

  const user = await getCurrentUser();
  const [rows, userTier, mine] = await Promise.all([
    db
      .select({
        id: simulations.id, slug: simulations.slug, title: simulations.title, summary: simulations.summary,
        requiredTier: simulations.requiredTier, estimatedHours: simulations.estimatedHours, difficulty: simulations.difficulty,
        skills: simulations.skills, status: simulations.status, earlyAccessUntil: simulations.earlyAccessUntil, companyName: companies.name,
      })
      .from(simulations)
      .innerJoin(companies, eq(companies.id, simulations.companyId))
      .where(and(...where))
      .orderBy(desc(simulations.publishedAt))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
    studentTier(user),
    user?.role === "STUDENT"
      ? db.query.enrollments.findMany({ where: eq(enrollments.userId, user.id) })
      : Promise.resolve([]),
  ]);
  const hasMore = rows.length > PAGE;
  const byId = new Map(mine.map((e) => [e.simulationId, e]));

  const cards = rows.slice(0, PAGE).map((s) => {
    let state: "locked" | "early" | "enrolled" | "completed" | null = null;
    if (userTier) {
      const e = byId.get(s.id) ?? null;
      const a = decideAccess(s, userTier, e);
      state = a.completed ? "completed" : e ? (a.canWork ? "enrolled" : "locked") : a.reason === "early_access" ? "early" : a.canEnroll ? null : "locked";
    }
    return { ...s, state };
  });

  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: q || undefined, tier, level, ...o })) if (v) p.set(k, v);
    return `/simulations?${p}`;
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Simulations</h1>
      <p className="mt-2 text-muted">Free to start. Pick something that matches the job you want.</p>

      <form className="mt-6 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" action="/simulations">
        <input name="q" defaultValue={q} placeholder="Search by skill, company or topic" className="input" aria-label="Search" />
        <select name="tier" defaultValue={tier ?? ""} className="input" aria-label="Plan">
          <option value="">All plans</option>
          <option value="FREE">Free</option>
          <option value="PLUS">Plus</option>
          <option value="PRO">Pro</option>
        </select>
        <select name="level" defaultValue={level ?? ""} className="input" aria-label="Difficulty">
          <option value="">Any level</option>
          <option value="BEGINNER">Beginner</option>
          <option value="INTERMEDIATE">Intermediate</option>
          <option value="ADVANCED">Advanced</option>
        </select>
        <button className="btn-primary">Search</button>
      </form>

      {cards.length === 0 ? (
        <p className="card mt-8 text-sm text-muted">No simulations match that. <Link href="/simulations" className="text-brand underline">Clear filters</Link></p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {cards.map((s) => <SimCard key={s.id} s={s} />)}
        </div>
      )}

      <nav className="mt-8 flex justify-between text-sm">
        {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn-secondary">← Newer</Link> : <span />}
        {hasMore && <Link href={qs({ page: String(page + 1) })} className="btn-secondary">More →</Link>}
      </nav>
    </div>
  );
}
