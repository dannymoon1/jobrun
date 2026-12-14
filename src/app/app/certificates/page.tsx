import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { db } from "@/db";
import { certificates } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { brand } from "@/config/brand";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Certificates" };

export default async function Certificates() {
  const user = await requireArea("student");
  const rows = await db.query.certificates.findMany({
    where: eq(certificates.userId, user.id),
    orderBy: desc(certificates.issuedAt),
    with: { simulation: { columns: { title: true }, with: { company: { columns: { name: true } } } } },
  });
  return (
    <>
      <PageTitle title="Certificates" subtitle="Share the link on your CV or LinkedIn. Anyone can check it's real." />
      {rows.length === 0 ? (
        <EmptyState title="No certificates yet" body="Finish every module of a simulation to earn one."
          action={<Link href="/simulations" className="btn-primary">Browse simulations</Link>} />
      ) : (
        <ul className="space-y-2">
          {rows.map((c) => (
            <li key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{c.simulation.title}</p>
                <p className="text-sm text-muted">{c.simulation.company.name} · {formatDate(c.issuedAt)} · <span className="font-mono">{c.code}</span></p>
                <p className="mt-1 break-all text-xs text-muted">{brand.domain}/verify/{c.code}</p>
              </div>
              <Link href={`/verify/${c.code}`} className="btn-secondary">Open</Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
