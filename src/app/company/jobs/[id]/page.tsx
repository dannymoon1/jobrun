import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { JobForm } from "@/components/job-form";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { APPLICATION_STATUSES, listApplicants, loadOwnedJob, ownedPublishedSimulations } from "@/server/jobs";
import { applicationStatusAction, deleteJobAction, jobStatusAction, updateJobAction } from "../actions";

export const metadata = { title: "Role" };

const label: Record<string, string> = { APPLIED: "Applied", SHORTLISTED: "Shortlisted", INTERVIEW: "Interview", OFFERED: "Offered", REJECTED: "Rejected" };
const color: Record<string, string> = {
  APPLIED: "bg-accent-soft text-accent", SHORTLISTED: "bg-brand-soft text-brand", INTERVIEW: "bg-brand-soft text-brand",
  OFFERED: "bg-brand text-white", REJECTED: "bg-paper text-muted border border-line",
};

export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; tab?: string }> }) {
  const user = await requireArea("company");
  const { id } = await params;
  const sp = await searchParams;
  const job = await loadOwnedJob(user, id).catch((e) => { if (e instanceof UserError) notFound(); throw e; });
  const tab = sp.tab === "edit" ? "edit" : "applicants";
  const [applicants, sims] = await Promise.all([listApplicants(user, id, sp.status), ownedPublishedSimulations(user.companyId!)]);

  return (
    <>
      <Link href="/company/jobs" className="text-sm text-brand">← Jobs</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={job.title} subtitle={`${job.status === "OPEN" ? "Open" : job.status === "DRAFT" ? "Draft" : "Closed"}${job.publishedAt ? ` · published ${formatDate(job.publishedAt)}` : ""}`} />
        <div className="flex flex-wrap gap-2">
          {job.status === "OPEN" && <Link href={`/jobs/${job.id}`} className="btn-secondary">View public page</Link>}
          {job.status !== "OPEN" && (
            <ActionForm action={jobStatusAction.bind(null, job.id, "OPEN")}><SubmitButton pendingText="Publishing…">{job.status === "CLOSED" ? "Reopen" : "Publish"}</SubmitButton></ActionForm>
          )}
          {job.status === "OPEN" && (
            <ActionForm action={jobStatusAction.bind(null, job.id, "CLOSED")} confirm="Close this role to new applications?"><SubmitButton variant="secondary" pendingText="Closing…">Close</SubmitButton></ActionForm>
          )}
          {job.status === "DRAFT" && (
            <ActionForm action={deleteJobAction.bind(null, job.id)} confirm="Delete this draft?"><SubmitButton variant="danger" pendingText="Deleting…">Delete</SubmitButton></ActionForm>
          )}
        </div>
      </div>

      <nav className="mb-4 flex gap-1 text-sm">
        <Link href={`/company/jobs/${id}`} className={tab === "applicants" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Applicants</Link>
        <Link href={`/company/jobs/${id}?tab=edit`} className={tab === "edit" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Edit role</Link>
      </nav>

      {tab === "edit" ? (
        <div className="card"><JobForm action={updateJobAction.bind(null, job.id)} sims={sims} job={job} submitLabel="Save changes" /></div>
      ) : (
        <>
          <nav className="mb-3 flex flex-wrap gap-1 text-xs">
            <Link href={`/company/jobs/${id}`} className={!sp.status ? "pill bg-ink text-white" : "pill border border-line bg-card"}>All</Link>
            {APPLICATION_STATUSES.map((s) => (
              <Link key={s} href={`/company/jobs/${id}?status=${s}`} className={sp.status === s ? "pill bg-ink text-white" : "pill border border-line bg-card"}>{label[s]}</Link>
            ))}
          </nav>
          {applicants.length === 0 ? (
            <p className="card text-sm text-muted">{job.status === "OPEN" ? "No applicants here yet." : "Publish the role to start receiving applications."}</p>
          ) : (
            <ul className="space-y-3">
              {applicants.map((a) => (
                <li key={a.id} className="card space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/company/candidates/${a.user.id}`} className="font-semibold text-brand underline">{a.user.name ?? a.user.email}</Link>
                      <p className="text-sm text-muted">
                        {[a.user.studentProfile?.headline, a.user.studentProfile?.school, a.user.studentProfile?.state].filter(Boolean).join(" · ") || a.user.email}
                      </p>
                      <p className="text-xs text-muted">Applied {formatDate(a.createdAt)} · {a.user.email}</p>
                    </div>
                    <span className={`pill ${color[a.status]}`}>{label[a.status]}</span>
                  </div>
                  {a.coverNote && <p className="whitespace-pre-line rounded-md bg-paper p-3 text-sm">{a.coverNote}</p>}
                  {a.cvDocumentId && <Link href={`/cv/${a.cvDocumentId}`} className="text-sm text-brand underline">View CV</Link>}
                  <ActionForm action={applicationStatusAction.bind(null, job.id, a.id)} className="flex flex-wrap items-center gap-2">
                    <label htmlFor={`st-${a.id}`} className="sr-only">Status</label>
                    <select id={`st-${a.id}`} name="status" defaultValue={a.status} className="input w-auto py-2">
                      {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{label[s]}</option>)}
                    </select>
                    <SubmitButton variant="secondary" pendingText="Saving…">Update</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
