import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireArea } from "@/lib/auth/session";
import { listShortlist, searchCandidates } from "@/server/candidates";
import { ownedPublishedSimulations } from "@/server/jobs";
import { shortlistAddAction, shortlistRemoveAction } from "./actions";

export const metadata = { title: "Candidates" };

export default async function Candidates({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireArea("company");
  const sp = await searchParams;
  const tab = sp.tab === "shortlist" ? "shortlist" : "search";

  return (
    <>
      <PageTitle title="Candidates" subtitle="Students who chose to be visible to recruiters, ranked by skills and completed work." />
      <nav className="mb-4 flex gap-1 text-sm">
        <Link href="/company/candidates" className={tab === "search" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Search</Link>
        <Link href="/company/candidates?tab=shortlist" className={tab === "shortlist" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Shortlist</Link>
      </nav>
      {tab === "search" ? <Search sp={sp} companyId={user.companyId!} /> : <Shortlist />}
    </>
  );

  async function Search({ sp, companyId }: { sp: Record<string, string | undefined>; companyId: string }) {
    const sims = await ownedPublishedSimulations(companyId);
    const results = await searchCandidates(user, { skills: sp.skills, state: sp.state, school: sp.school, simulationId: sp.simulationId });
    return (
      <>
        <form className="card mb-4 grid gap-3 sm:grid-cols-4" action="/company/candidates">
          <div className="sm:col-span-2">
            <label htmlFor="skills" className="label">Skills</label>
            <input id="skills" name="skills" defaultValue={sp.skills} placeholder="e.g. Excel, Data analysis" className="input" />
          </div>
          <div>
            <label htmlFor="state" className="label">State</label>
            <input id="state" name="state" defaultValue={sp.state} placeholder="e.g. Lagos" className="input" />
          </div>
          <div>
            <label htmlFor="school" className="label">School</label>
            <input id="school" name="school" defaultValue={sp.school} placeholder="e.g. UNILAG" className="input" />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="simulationId" className="label">Completed one of your simulations</label>
            <select id="simulationId" name="simulationId" defaultValue={sp.simulationId ?? ""} className="input">
              <option value="">Any</option>
              {sims.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
          <div className="flex items-end"><button className="btn-primary w-full">Search</button></div>
        </form>
        <p className="mb-3 text-xs text-muted">
          Ranking uses matching skills, completed simulations (yours count extra), rubric scores and quiz scores. A student&rsquo;s plan never affects it.
        </p>
        {results.length === 0 ? (
          <p className="card text-sm text-muted">No visible candidates match. Try fewer filters.</p>
        ) : (
          <ul className="space-y-2">
            {results.map((c) => (
              <li key={c.id} className="card flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/company/candidates/${c.id}`} className="font-semibold text-brand underline">{c.name}</Link>
                  <p className="text-sm text-muted">{[c.headline, c.school, c.state].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-xs text-muted">
                    {c.completedCount} simulation{c.completedCount === 1 ? "" : "s"} completed
                    {c.reviewPct != null && ` · avg rubric ${Math.round(c.reviewPct)}%`}
                    {c.matchedSkills.length > 0 && ` · matches: ${c.matchedSkills.join(", ")}`}
                  </p>
                </div>
                {c.shortlisted ? (
                  <ActionForm action={shortlistRemoveAction.bind(null, c.id)}><SubmitButton variant="ghost" pendingText="…">★ Shortlisted</SubmitButton></ActionForm>
                ) : (
                  <ActionForm action={shortlistAddAction.bind(null, c.id)}><SubmitButton variant="secondary" pendingText="…">☆ Shortlist</SubmitButton></ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  async function Shortlist() {
    const rows = await listShortlist(user);
    if (!rows.length) return <p className="card text-sm text-muted">Your shortlist is empty. Shortlist people from search or from your applicants.</p>;
    return (
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <Link href={`/company/candidates/${r.userId}`} className="font-semibold text-brand underline">{r.user.name}</Link>
              <p className="text-sm text-muted">{[r.user.studentProfile?.headline, r.user.studentProfile?.school, r.user.studentProfile?.state].filter(Boolean).join(" · ")}</p>
              {r.note && <p className="mt-1 text-sm">“{r.note}”</p>}
            </div>
            <ActionForm action={shortlistRemoveAction.bind(null, r.userId)}><SubmitButton variant="ghost" pendingText="…">Remove</SubmitButton></ActionForm>
          </li>
        ))}
      </ul>
    );
  }
}
