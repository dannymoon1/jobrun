import Link from "next/link";
import { eq } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { TierBadge } from "@/components/tier-badge";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { companyDashboard } from "@/server/dashboard";

export const metadata = { title: "Company overview" };

const banner = {
  UNVERIFIED: ["bg-accent-soft text-ink", "Your company isn't verified yet. Upload your CAC certificate in Company settings. You can build simulations and draft roles now, but you can't publish until you're verified."],
  PENDING: ["bg-accent-soft text-ink", "We're reviewing your company details. This usually takes 1–2 working days."],
  VERIFIED: null,
  REJECTED: ["bg-danger-soft text-danger", "We couldn't verify your company. See the note in Company settings and resubmit."],
} as const;

const stages = [
  ["APPLIED", "Applied"], ["SHORTLISTED", "Shortlisted"], ["INTERVIEW", "Interview"], ["OFFERED", "Offered"], ["REJECTED", "Rejected"],
] as const;

export default async function CompanyHome() {
  const user = await requireArea("company");
  if (!user.companyId) return <p>No company is linked to this account. Contact support.</p>;
  const company = await db.query.companies.findFirst({ where: eq(companies.id, user.companyId), columns: { name: true, verificationStatus: true } });
  if (!company) return null;
  const d = await companyDashboard(user.companyId);
  const b = banner[company.verificationStatus];
  const rate = d.totals.enrolments ? `${Math.round((d.totals.completions / d.totals.enrolments) * 100)}%` : "–";

  return (
    <>
      <PageTitle title={company.name} subtitle="Your simulations and hiring at a glance." />
      {b && <p className={`mb-6 rounded-md p-4 text-sm ${b[0]}`}>{b[1]}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Enrolments", d.totals.enrolments, "/company/simulations"],
          ["Completion rate", rate, "/company/simulations"],
          ["To review", d.totals.toReview, "/company/submissions"],
          ["Shortlisted", d.shortlist, "/company/candidates?tab=shortlist"],
        ].map(([l, v, href]) => (
          <Link key={l as string} href={href as string} className="card hover:border-brand">
            <p className="text-sm text-muted">{l}</p>
            <p className="text-2xl font-bold">{v}</p>
          </Link>
        ))}
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Applications</h2>
          <Link href="/company/jobs" className="text-sm text-brand">{d.openJobs} open role{d.openJobs === 1 ? "" : "s"} →</Link>
        </div>
        <div className="grid grid-cols-5 gap-1 text-center">
          {stages.map(([k, l]) => (
            <div key={k} className="rounded-md bg-card p-2 ring-1 ring-line">
              <p className="text-lg font-bold">{d.apps[k]}</p>
              <p className="text-[11px] text-muted">{l}</p>
            </div>
          ))}
        </div>
        {d.recent.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-lg bg-card ring-1 ring-line">
            {d.recent.map((r) => (
              <li key={r.id}>
                <Link href={`/company/jobs/${r.jobId}`} className="flex justify-between gap-2 p-3 text-sm hover:bg-paper">
                  <span className="truncate">{r.jobTitle}</span>
                  <span className="shrink-0 text-muted">{formatDate(r.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Simulations</h2>
        {d.perSim.length === 0 ? (
          <p className="card text-sm text-muted">No live simulations yet. <Link href="/company/simulations/new" className="text-brand underline">Build one</Link>.</p>
        ) : (
          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr><th className="p-3">Simulation</th><th className="p-3">Enrolled</th><th className="p-3">Completed</th><th className="p-3">Avg quiz</th><th className="p-3">To review</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.perSim.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3"><Link href={`/company/simulations/${s.id}`} className="font-medium hover:underline">{s.title}</Link> <TierBadge tier={s.tier} /></td>
                    <td className="p-3">{s.enrolments}</td>
                    <td className="p-3">{s.completions}{s.enrolments > 0 && <span className="text-muted"> ({Math.round((s.completions / s.enrolments) * 100)}%)</span>}</td>
                    <td className="p-3">{s.avgQuiz != null ? `${s.avgQuiz}%` : "–"}</td>
                    <td className="p-3">{s.toReview > 0 ? <Link href="/company/submissions" className="font-semibold text-brand">{s.toReview}</Link> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
