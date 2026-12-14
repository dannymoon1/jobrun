import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/forms";
import { db } from "@/db";
import { jobs } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { loadCandidate } from "@/server/candidates";
import { inviteAction, shortlistAddAction, shortlistRemoveAction } from "../actions";

export const metadata = { title: "Candidate" };

const appLabel: Record<string, string> = { APPLIED: "Applied", SHORTLISTED: "Shortlisted", INTERVIEW: "Interview", OFFERED: "Offered", REJECTED: "Rejected" };

export default async function Candidate({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("company");
  const { id } = await params;
  const c = await loadCandidate(user, id).catch((e) => { if (e instanceof UserError) notFound(); throw e; });
  const p = c.user.profile;
  const openJobs = await db.query.jobs.findMany({ where: and(eq(jobs.companyId, user.companyId!), eq(jobs.status, "OPEN")), columns: { id: true, title: true } });
  const appliedJobIds = new Set(c.applications.map((a) => a.jobId));
  const invitable = openJobs.filter((j) => !appliedJobIds.has(j.id));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/company/candidates" className="text-sm text-brand">← Candidates</Link>
      <header className="card">
        <h1 className="text-2xl font-bold">{c.user.name}</h1>
        {p?.headline && <p className="text-muted">{p.headline}</p>}
        <p className="mt-2 text-sm text-muted">
          {[p?.course, p?.school, p?.graduationYear && `class of ${p.graduationYear}`, p?.state].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          {c.email ? <a href={`mailto:${c.email}`} className="text-brand underline">{c.email}</a> : <span className="text-muted">Email shared when they apply</span>}
          {p?.linkedinUrl && <a href={p.linkedinUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">LinkedIn</a>}
          {p?.githubUrl && <a href={p.githubUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand underline">GitHub</a>}
        </div>
        {p?.skills && p.skills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">{p.skills.map((s) => <span key={s} className="pill bg-brand-soft text-brand">{s}</span>)}</div>
        )}
        {p?.bio && <p className="mt-3 whitespace-pre-line text-sm">{p.bio}</p>}
      </header>

      <section className="card flex flex-col gap-3 sm:flex-row sm:items-end">
        {c.shortlist ? (
          <>
            <p className="flex-1 text-sm">★ On your shortlist{c.shortlist.note && `: “${c.shortlist.note}”`}</p>
            <ActionForm action={shortlistRemoveAction.bind(null, c.user.id)}><SubmitButton variant="secondary" pendingText="…">Remove from shortlist</SubmitButton></ActionForm>
          </>
        ) : (
          <ActionForm action={shortlistAddAction.bind(null, c.user.id)} className="flex flex-1 flex-wrap gap-2">
            <input name="note" maxLength={500} placeholder="Private note (optional)" className="input flex-1 py-2" aria-label="Note" />
            <SubmitButton pendingText="…">☆ Shortlist</SubmitButton>
          </ActionForm>
        )}
      </section>

      {invitable.length > 0 && !c.email && (
        <ActionForm action={inviteAction.bind(null, c.user.id)} className="card flex flex-wrap items-end gap-2">
          <div className="flex-1">
            <label htmlFor="jobId" className="label">Invite to apply</label>
            <select id="jobId" name="jobId" className="input">{invitable.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select>
          </div>
          <SubmitButton variant="secondary" pendingText="Sending…">Send invitation</SubmitButton>
        </ActionForm>
      )}

      {c.applications.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Applications to you</h2>
          <ul className="space-y-2 text-sm">
            {c.applications.map((a) => (
              <li key={a.id}>
                <Link href={`/company/jobs/${a.jobId}`} className="text-brand underline">{a.jobTitle}</Link> · {appLabel[a.status]} · {formatDate(a.createdAt)}
                {a.coverNote && <p className="mt-1 whitespace-pre-line text-muted">{a.coverNote}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="mb-2 font-semibold">Certificates ({c.certificates.length})</h2>
        {c.certificates.length === 0 ? <p className="text-sm text-muted">None yet.</p> : (
          <ul className="space-y-1 text-sm">
            {c.certificates.map((x) => (
              <li key={x.id}>
                <Link href={`/verify/${x.code}`} className="text-brand underline">{x.simulation.title}</Link>
                <span className="text-muted"> · {x.simulation.company.name} · {formatDate(x.issuedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Work on your simulations</h2>
        {c.ownWork.length === 0 ? <p className="text-sm text-muted">They haven&rsquo;t submitted work on your simulations.</p> : (
          <ul className="space-y-1 text-sm">
            {c.ownWork.map((w) => (
              <li key={w.submissionId}>
                <Link href={`/company/submissions/${w.submissionId}`} className="text-brand underline">{w.simTitle}: {w.moduleTitle}</Link>
                <span className="text-muted"> · {w.total != null ? `${w.total}/${w.max}` : "not reviewed"}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">Work and scores from other companies&rsquo; simulations stay private.</p>
      </section>
    </div>
  );
}
