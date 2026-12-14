import Link from "next/link";
import { asc, desc, eq, sql } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { SimStatusBadge } from "@/components/status-badge";
import { TierBadge } from "@/components/tier-badge";
import { db } from "@/db";
import { simulations, simulationStatus } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Simulations" };

const FILTERS = ["SUBMITTED", "PUBLISHED", "CHANGES_REQUESTED", "DRAFT", "ARCHIVED"] as const;
const label: Record<string, string> = {
  SUBMITTED: "To review", PUBLISHED: "Live", CHANGES_REQUESTED: "Sent back", DRAFT: "Drafts", ARCHIVED: "Archived",
};
type S = (typeof simulationStatus.enumValues)[number];

export default async function AdminSimulations({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireArea("admin");
  const sp = await searchParams;
  const status: S = (FILTERS as readonly string[]).includes(sp.status ?? "") ? (sp.status as S) : "SUBMITTED";
  const [rows, counts] = await Promise.all([
    db.query.simulations.findMany({
      where: eq(simulations.status, status),
      orderBy: status === "SUBMITTED" ? asc(simulations.submittedAt) : desc(simulations.updatedAt),
      limit: 100,
      columns: { id: true, title: true, status: true, proposedTier: true, requiredTier: true, submittedAt: true, updatedAt: true },
      with: { company: { columns: { name: true } } },
    }),
    db.select({ status: simulations.status, n: sql<number>`count(*)::int` }).from(simulations).groupBy(simulations.status),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  return (
    <>
      <PageTitle title="Simulations" subtitle="Review content, set the tier, publish." />
      <nav className="mb-4 flex flex-wrap gap-1 text-sm">
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/simulations?status=${f}`} className={f === status ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>
            {label[f]} ({countOf(f)})
          </Link>
        ))}
      </nav>
      {rows.length === 0 && <p className="card text-sm text-muted">Nothing here.</p>}
      <ul className="space-y-2">
        {rows.map((s) => (
          <li key={s.id}>
            <Link href={`/admin/simulations/${s.id}`} className="card flex flex-wrap items-center justify-between gap-2 hover:border-brand">
              <div className="min-w-0">
                <p className="truncate font-semibold">{s.title}</p>
                <p className="text-sm text-muted">
                  {s.company.name} · {s.status === "SUBMITTED" && s.submittedAt ? `submitted ${formatDate(s.submittedAt)}` : `updated ${formatDate(s.updatedAt)}`}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted">
                {s.status === "SUBMITTED" ? <>proposed <TierBadge tier={s.proposedTier} /></> : <TierBadge tier={s.requiredTier} />}
                <SimStatusBadge status={s.status} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
