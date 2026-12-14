import Link from "next/link";
import { asc, desc, eq, sql } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { CompanyStatusBadge } from "@/components/status-badge";
import { db } from "@/db";
import { companies, verificationStatus } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { decideCompanyAction } from "../actions";

export const metadata = { title: "Companies" };

const FILTERS = ["PENDING", "UNVERIFIED", "VERIFIED", "REJECTED"] as const;
type Filter = (typeof verificationStatus.enumValues)[number];

export default async function AdminCompanies({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireArea("admin");
  const sp = await searchParams;
  const status: Filter = (FILTERS as readonly string[]).includes(sp.status ?? "") ? (sp.status as Filter) : "PENDING";

  const [rows, counts] = await Promise.all([
    db.query.companies.findMany({
      where: eq(companies.verificationStatus, status),
      orderBy: status === "PENDING" ? asc(companies.updatedAt) : desc(companies.updatedAt),
      limit: 100,
      with: { members: { with: { user: { columns: { email: true, name: true } } } } },
    }),
    db
      .select({ status: companies.verificationStatus, n: sql<number>`count(*)::int` })
      .from(companies)
      .groupBy(companies.verificationStatus),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  return (
    <>
      <PageTitle title="Companies" subtitle="Check each company against its CAC certificate before verifying." />
      <nav className="mb-4 flex flex-wrap gap-1 text-sm">
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/companies?status=${f}`}
            className={f === status ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>
            {f.charAt(0) + f.slice(1).toLowerCase()} ({countOf(f)})
          </Link>
        ))}
      </nav>
      {rows.length === 0 && <p className="card text-sm text-muted">Nothing here.</p>}
      <ul className="space-y-3">
        {rows.map((c) => (
          <li key={c.id} className="card space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-muted">
                  {c.industry ?? "No industry"} · CAC {c.cacNumber ?? "not given"} · joined {formatDate(c.createdAt)}
                </p>
              </div>
              <CompanyStatusBadge status={c.verificationStatus} />
            </div>
            <div className="text-sm">
              {c.website && <p>Website: <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-brand underline">{c.website}</a></p>}
              <p>Team: {c.members.map((m) => `${m.user.name ?? ""} <${m.user.email}>`).join(", ")}</p>
              {c.verificationDocKey ? (
                <p><a href={`/api/files/verification/${c.id}`} className="text-brand underline">Open CAC document</a></p>
              ) : (
                <p className="text-muted">No document uploaded.</p>
              )}
              {c.verificationNote && <p className="text-muted">Last note: {c.verificationNote}</p>}
            </div>
            {c.verificationStatus !== "VERIFIED" ? (
              <div className="flex flex-col gap-3 sm:flex-row">
                <ActionForm action={decideCompanyAction.bind(null, c.id)} confirm={`Verify ${c.name}?`}>
                  <input type="hidden" name="decision" value="verify" />
                  <SubmitButton pendingText="Verifying…">Verify</SubmitButton>
                </ActionForm>
                <ActionForm action={decideCompanyAction.bind(null, c.id)} className="flex flex-1 gap-2">
                  <input type="hidden" name="decision" value="reject" />
                  <input name="note" required minLength={5} maxLength={1000} placeholder="Reason (sent to the company)" className="input py-2" />
                  <SubmitButton variant="danger" pendingText="Rejecting…">Reject</SubmitButton>
                </ActionForm>
              </div>
            ) : (
              <ActionForm action={decideCompanyAction.bind(null, c.id)} className="flex gap-2">
                <input type="hidden" name="decision" value="reject" />
                <input name="note" required minLength={5} maxLength={1000} placeholder="Reason for revoking verification" className="input py-2" />
                <SubmitButton variant="danger" pendingText="Revoking…">Revoke</SubmitButton>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
