import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { SimStatusBadge } from "@/components/status-badge";
import { TierBadge } from "@/components/tier-badge";
import { db } from "@/db";
import { simulations } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Simulations" };

export default async function CompanySimulations() {
  const user = await requireArea("company");
  const rows = await db.query.simulations.findMany({
    where: eq(simulations.companyId, user.companyId!),
    orderBy: desc(simulations.updatedAt),
    columns: { id: true, title: true, status: true, proposedTier: true, requiredTier: true, updatedAt: true },
    with: { modules: { columns: { id: true } } },
  });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Simulations" subtitle="Build, submit for review, and track your simulations." />
        <Link href="/company/simulations/new" className="btn-primary">New simulation</Link>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No simulations yet" body="A good simulation has 3–5 short modules based on real work your team does."
          action={<Link href="/company/simulations/new" className="btn-primary">Create your first</Link>} />
      ) : (
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/company/simulations/${s.id}`} className="card flex flex-wrap items-center justify-between gap-2 hover:border-brand">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.title}</p>
                  <p className="text-sm text-muted">{s.modules.length} module{s.modules.length === 1 ? "" : "s"} · updated {formatDate(s.updatedAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <TierBadge tier={s.status === "PUBLISHED" || s.status === "ARCHIVED" ? s.requiredTier : s.proposedTier} />
                  <SimStatusBadge status={s.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
