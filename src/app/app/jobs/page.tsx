import Link from "next/link";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { myApplications } from "@/server/jobs";
import { withdrawAction } from "@/app/(public)/jobs/actions";

export const metadata = { title: "Your applications" };

const steps = ["APPLIED", "SHORTLISTED", "INTERVIEW", "OFFERED"] as const;
const label: Record<string, string> = { APPLIED: "Applied", SHORTLISTED: "Shortlisted", INTERVIEW: "Interview", OFFERED: "Offer", REJECTED: "Not progressing" };

export default async function MyApplications() {
  const user = await requireArea("student");
  const apps = await myApplications(user);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Your applications" />
        <Link href="/jobs" className="btn-primary">Browse roles</Link>
      </div>
      {apps.length === 0 ? (
        <EmptyState title="No applications yet" body="Roles linked to simulations let you show what you can do, not just your CV." action={<Link href="/jobs" className="btn-primary">See open roles</Link>} />
      ) : (
        <ul className="space-y-3">
          {apps.map((a) => {
            const idx = steps.indexOf(a.status as (typeof steps)[number]);
            return (
              <li key={a.id} className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/jobs/${a.job.id}`} className="font-semibold hover:underline">{a.job.title}</Link>
                    <p className="text-sm text-muted">{a.job.company.name} · applied {formatDate(a.createdAt)}</p>
                  </div>
                  <span className={`pill ${a.status === "REJECTED" ? "border border-line bg-paper text-muted" : a.status === "OFFERED" ? "bg-brand text-white" : "bg-brand-soft text-brand"}`}>{label[a.status]}</span>
                </div>
                {a.status !== "REJECTED" && (
                  <ol className="grid grid-cols-4 gap-1" aria-label="Progress">
                    {steps.map((s, i) => (
                      <li key={s} className={`h-1.5 rounded-full ${i <= idx ? "bg-brand" : "bg-line"}`} title={label[s]} />
                    ))}
                  </ol>
                )}
                {a.status !== "OFFERED" && (
                  <ActionForm action={withdrawAction.bind(null, a.id)} confirm="Withdraw this application? The company will no longer see it.">
                    <SubmitButton variant="ghost" pendingText="Withdrawing…" className="px-0 text-sm text-muted">Withdraw</SubmitButton>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
