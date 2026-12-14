import Link from "next/link";
import { formatDate } from "@/lib/format";
import { listOpenJobs } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Jobs and internships" };

export default async function Jobs({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; remote?: string; page?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, hasMore } = await listOpenJobs({ q, type: sp.type, remote: sp.remote === "1", page });
  const qs = (p: number) => `/jobs?${new URLSearchParams({ ...(q && { q }), ...(sp.type && { type: sp.type }), ...(sp.remote && { remote: sp.remote }), page: String(p) })}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Jobs and internships</h1>
      <p className="mt-2 text-muted">Roles from the verified companies behind our simulations. Applying is free on every plan.</p>
      <form className="mt-6 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" action="/jobs">
        <input name="q" defaultValue={q} placeholder="Search by role, company or city" className="input" aria-label="Search" />
        <select name="type" defaultValue={sp.type ?? ""} className="input" aria-label="Type">
          <option value="">Jobs and internships</option>
          <option value="INTERNSHIP">Internships</option>
          <option value="JOB">Jobs</option>
        </select>
        <label className="flex items-center gap-2 rounded-md border border-line bg-card px-3 text-sm">
          <input type="checkbox" name="remote" value="1" defaultChecked={sp.remote === "1"} className="h-4 w-4 accent-brand" /> Remote/hybrid
        </label>
        <button className="btn-primary">Search</button>
      </form>
      {rows.length === 0 ? (
        <p className="card mt-8 text-sm text-muted">No open roles match. <Link href="/jobs" className="text-brand underline">Clear filters</Link></p>
      ) : (
        <ul className="mt-8 space-y-3">
          {rows.map((j) => (
            <li key={j.id}>
              <Link href={`/jobs/${j.id}`} className="card block hover:border-brand">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm text-muted">{j.companyName}</p>
                    <h2 className="font-semibold">{j.title}</h2>
                  </div>
                  <span className="pill bg-brand-soft text-brand">{j.type === "JOB" ? "Job" : "Internship"}</span>
                </div>
                <p className="mt-2 text-sm text-muted">
                  {j.location}{j.remote && " · remote/hybrid"}{j.salaryRange && ` · ${j.salaryRange}`}{j.closesAt && ` · closes ${formatDate(j.closesAt)}`}
                </p>
                {j.simulationTitle && (
                  <p className="mt-2 text-xs font-semibold text-accent">
                    {j.requireCompletion ? "Required" : "Recommended"}: complete “{j.simulationTitle}”
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <nav className="mt-8 flex justify-between text-sm">
        {page > 1 ? <Link href={qs(page - 1)} className="btn-secondary">← Newer</Link> : <span />}
        {hasMore && <Link href={qs(page + 1)} className="btn-secondary">More →</Link>}
      </nav>
    </div>
  );
}
