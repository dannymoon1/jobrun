import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { simulations } from "@/db/schema";
import { difficultyLabel } from "@/lib/format";
import { TierBadge } from "@/components/tier-badge";

// Reads live data (admin-editable), so render per request rather than at build time.
export const dynamic = "force-dynamic";

export const metadata = { title: "Simulations" };

// Phase 1: read-only catalogue. The full catalogue, filters and player arrive in phase 3.
export default async function Simulations() {
  const sims = await db.query.simulations.findMany({
    where: eq(simulations.status, "PUBLISHED"),
    orderBy: desc(simulations.publishedAt),
    columns: { id: true, title: true, summary: true, requiredTier: true, estimatedHours: true, difficulty: true, skills: true },
    with: { company: { columns: { name: true } } },
  });
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold tracking-tight">Simulations</h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {sims.map((s) => (
          <article key={s.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-muted">{s.company.name}</p>
              <TierBadge tier={s.requiredTier} />
            </div>
            <h2 className="mt-1 font-semibold">{s.title}</h2>
            <p className="mt-1 text-sm text-muted">{s.summary}</p>
            <p className="mt-3 text-xs text-muted">
              {difficultyLabel[s.difficulty]} · about {s.estimatedHours} h · {s.skills.slice(0, 3).join(", ")}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
