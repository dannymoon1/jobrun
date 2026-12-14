import Link from "next/link";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { UpgradeNote } from "@/components/upgrade-note";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { skillsReport } from "@/server/skills";

export const metadata = { title: "Skills report" };

const levelColor = { Strong: "bg-brand", Solid: "bg-brand/70", Developing: "bg-accent", Early: "bg-muted/50" } as const;

export default async function Skills() {
  const user = await requireArea("student");
  let report: Awaited<ReturnType<typeof skillsReport>>;
  try {
    report = await skillsReport(user);
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    return (
      <>
        <PageTitle title="Skills report" subtitle="See how your assessed work adds up, skill by skill." />
        <UpgradeNote>Your skills report is part of Plus (scores) and Pro (detailed, with what to do next).</UpgradeNote>
      </>
    );
  }
  return (
    <>
      <PageTitle title="Skills report" subtitle="Built only from assessed work: company rubric scores, plus your quiz results." />
      {report.lines.length === 0 ? (
        <EmptyState title="Nothing assessed yet" body="Finish quizzes and submit work in simulations. Scores appear as companies review your work."
          action={<Link href="/simulations" className="btn-primary">Browse simulations</Link>} />
      ) : (
        <ul className="space-y-3">
          {report.lines.map((l) => (
            <li key={l.skill} className="card">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold">{l.skill}</p>
                <p className="text-sm"><strong>{l.pct}%</strong> <span className="text-muted">· {l.level}</span></p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={l.pct} aria-label={l.skill}>
                <div className={`h-full ${levelColor[l.level]}`} style={{ width: `${l.pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted">{l.evidence} piece{l.evidence === 1 ? "" : "s"} of evidence</p>
              {report.level === "detailed" && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-brand">Where this comes from</summary>
                  <ul className="mt-1 space-y-0.5 text-muted">
                    {l.sources.map((s, i) => <li key={i}>{s.source}: {s.pct}%{s.kind === "quiz" && " (counts half)"}</li>)}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      {report.level === "detailed" ? (
        report.suggestions.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-lg font-semibold">Suggested next</h2>
            <ul className="space-y-2">
              {report.suggestions.map((s) => (
                <li key={s.slug}>
                  <Link href={`/simulations/${s.slug}`} className="card flex items-center justify-between gap-3 hover:border-brand">
                    <div><p className="font-semibold">{s.title}</p><p className="text-sm text-muted">{s.reason}</p></div>
                    <span className="shrink-0 text-sm text-brand">{s.canStart ? "Start →" : "View →"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      ) : (
        <div className="mt-8"><UpgradeNote plan="Pro">See the evidence behind each score and get suggested next simulations with Pro.</UpgradeNote></div>
      )}
    </>
  );
}
