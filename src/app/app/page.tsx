import Link from "next/link";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { TierBadge } from "@/components/tier-badge";
import { requireArea } from "@/lib/auth/session";
import { getUserTier } from "@/lib/access/user-tier";
import { decideAccess } from "@/lib/access/simulation";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { certificates, enrollments } from "@/db/schema";

export const metadata = { title: "Dashboard" };

export default async function StudentDashboard() {
  const user = await requireArea("student");
  const [tier, myEnrollments, [{ certCount }]] = await Promise.all([
    getUserTier(user.id),
    db.query.enrollments.findMany({
      where: eq(enrollments.userId, user.id),
      orderBy: desc(enrollments.startedAt),
      limit: 5,
      columns: { id: true, completedAt: true, tierAtEnrollment: true },
      with: {
        simulation: { columns: { title: true, slug: true, status: true, requiredTier: true, earlyAccessUntil: true }, with: { company: { columns: { name: true } } } },
        progress: { columns: { completedAt: true } },
      },
    }),
    db
      .select({ certCount: count() })
      .from(certificates)
      .where(and(eq(certificates.userId, user.id), isNull(certificates.revokedAt))),
  ]);

  return (
    <>
      <PageTitle title={`Hi, ${user.name?.split(" ")[0] ?? "there"}`} subtitle="Pick up where you left off." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card">
          <p className="text-sm text-muted">Your plan</p>
          <div className="mt-1"><TierBadge tier={tier} /></div>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Simulations</p>
          <p className="text-2xl font-bold">{myEnrollments.length}</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Certificates</p>
          <p className="text-2xl font-bold">{certCount}</p>
        </div>
      </div>
      {myEnrollments.length === 0 ? (
        <EmptyState
          title="No simulations yet"
          body="Start with a free simulation. Most take 2–5 hours, and you can stop and resume any time."
          action={<Link href="/simulations" className="btn-primary">Browse simulations</Link>}
        />
      ) : (
        <ul className="space-y-2">
          {myEnrollments.map((e) => (
            <li key={e.id}>
              <Link href={`/simulations/${e.simulation.slug}`} className="card flex items-center justify-between gap-3 hover:border-brand">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{e.simulation.title}</p>
                  <p className="text-sm text-muted">{e.simulation.company.name} · {e.progress.filter((p) => p.completedAt).length} modules done</p>
                </div>
                <span className={`shrink-0 text-sm ${e.completedAt ? "text-brand" : decideAccess(e.simulation, tier, e).canWork ? "text-ink" : "text-muted"}`}>
                  {e.completedAt ? "✓ Completed" : decideAccess(e.simulation, tier, e).canWork ? "Continue →" : "🔒 Locked"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
