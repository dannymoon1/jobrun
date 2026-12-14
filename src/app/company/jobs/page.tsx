import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { db } from "@/db";
import { applications, jobs } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Jobs" };

const badge = { DRAFT: "bg-paper text-muted border border-line", OPEN: "bg-brand text-white", CLOSED: "bg-paper text-muted border border-line" } as const;

export default async function CompanyJobs() {
  const user = await requireArea("company");
  const rows = await db
    .select({
      id: jobs.id, title: jobs.title, status: jobs.status, type: jobs.type, closesAt: jobs.closesAt,
      total: sql<number>`(select count(*) from ${applications} a where a.job_id = "jobs"."id")::int`,
      fresh: sql<number>`(select count(*) from ${applications} a where a.job_id = "jobs"."id" and a.status = 'APPLIED')::int`,
    })
    .from(jobs)
    .where(eq(jobs.companyId, user.companyId!))
    .orderBy(desc(jobs.createdAt));
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Jobs and internships" />
        <Link href="/company/jobs/new" className="btn-primary">Post a role</Link>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No roles yet" body="Link a role to one of your simulations so applicants can show they can do the work." action={<Link href="/company/jobs/new" className="btn-primary">Post a role</Link>} />
      ) : (
        <ul className="space-y-2">
          {rows.map((j) => (
            <li key={j.id}>
              <Link href={`/company/jobs/${j.id}`} className="card flex flex-wrap items-center justify-between gap-2 hover:border-brand">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{j.title}</p>
                  <p className="text-sm text-muted">{j.type === "JOB" ? "Job" : "Internship"}{j.closesAt && ` · closes ${formatDate(j.closesAt)}`}</p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted">{j.total} applicants{j.fresh > 0 && <strong className="text-brand"> · {j.fresh} new</strong>}</span>
                  <span className={`pill ${badge[j.status]}`}>{j.status === "OPEN" ? "Open" : j.status === "DRAFT" ? "Draft" : "Closed"}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
