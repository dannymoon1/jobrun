import { TierBadge } from "@/components/tier-badge";
import { difficultyLabel } from "@/lib/format";
import { MIME_LABELS } from "@/lib/storage/files";
import type { SimulationTree } from "@/server/simulations";

const taskLabel = { QUIZ: "Quiz", WRITTEN: "Written answer", FILE_UPLOAD: "File upload", LINK_CODE: "Code / link" } as const;

const kb = (n?: number | null) => (n ? `${Math.max(1, Math.round(n / 1024)).toLocaleString()} KB` : "");

/**
 * Full read-only view of a simulation, including answers and rubrics.
 * For the owning company and admins only; students get the player (phase 3).
 */
export function SimulationPreview({ sim, tierToShow }: { sim: SimulationTree; tierToShow: "FREE" | "PLUS" | "PRO" }) {
  return (
    <article className="space-y-6">
      <header className="card">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>{sim.company.name}</span>·<span>{difficultyLabel[sim.difficulty]}</span>·<span>about {sim.estimatedHours} h</span>
          <TierBadge tier={tierToShow} />
        </div>
        <h1 className="mt-2 text-2xl font-bold">{sim.title}</h1>
        <p className="mt-1 text-muted">{sim.summary}</p>
        <p className="mt-4 whitespace-pre-line">{sim.overview}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {sim.skills.map((s) => <span key={s} className="pill bg-brand-soft text-brand">{s}</span>)}
        </div>
      </header>

      {sim.modules.map((m) => (
        <section key={m.id} className="card space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Module {m.order} · {m.estimatedMins} min</p>
            <h2 className="text-lg font-semibold">{m.title}</h2>
          </div>
          {m.briefing ? <p className="whitespace-pre-line">{m.briefing}</p> : <p className="text-sm italic text-danger">No briefing yet.</p>}
          {m.videoUrl && (
            <p className="text-sm">Video: <a href={m.videoUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">{m.videoUrl}</a></p>
          )}
          {m.resources.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Resources</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {m.resources.map((r) => (
                  <li key={r.id}>
                    {r.kind === "LINK" ? (
                      <a href={r.url!} target="_blank" rel="noopener noreferrer" className="text-brand underline">{r.title}</a>
                    ) : (
                      <a href={`/api/files/resource/${r.id}`} className="text-brand underline">{r.title}</a>
                    )}
                    <span className="text-muted">
                      {r.kind === "FILE" && ` · ${MIME_LABELS[r.mimeType ?? ""] ?? "File"} ${kb(r.sizeBytes)}`}
                      {r.downloadable && " · template (Plus/Pro download)"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {m.task && (
            <div className="rounded-md border border-line bg-paper p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Task · {taskLabel[m.task.type]}</p>
              <p className="mt-1 whitespace-pre-line">{m.task.prompt || <em className="text-danger">No instructions yet.</em>}</p>
              {m.task.type === "QUIZ" ? (
                <ol className="mt-3 space-y-3">
                  <p className="text-xs text-muted">Pass mark: {m.task.passMark}%</p>
                  {m.task.questions.map((q) => (
                    <li key={q.id}>
                      <p className="font-medium">{q.order}. {q.prompt} {q.multiSelect && <span className="text-xs text-muted">(select all that apply)</span>}</p>
                      <ul className="mt-1 space-y-0.5 text-sm">
                        {q.options.map((o) => (
                          <li key={o.id} className={o.isCorrect ? "font-semibold text-brand" : ""}>
                            {o.isCorrect ? "✓" : "○"} {o.label}
                          </li>
                        ))}
                      </ul>
                      {q.explanation && <p className="mt-1 text-xs text-muted">Explanation: {q.explanation}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <>
                  {m.task.type === "FILE_UPLOAD" && <p className="mt-2 text-xs text-muted">Max file size: {m.task.config.maxMb ?? 10} MB</p>}
                  {m.task.type === "LINK_CODE" && m.task.config.hint && <p className="mt-2 text-xs text-muted">Example: {m.task.config.hint}</p>}
                  <h3 className="mt-3 text-sm font-semibold">Model answer (shown after submission)</h3>
                  <p className="whitespace-pre-line text-sm">{m.task.modelAnswer || <em className="text-danger">Missing.</em>}</p>
                  <h3 className="mt-3 text-sm font-semibold">Rubric</h3>
                  <ul className="text-sm">
                    {m.task.criteria.map((c) => (
                      <li key={c.id}>
                        <strong>{c.title}</strong> (out of {c.maxScore}){c.skill && <span className="text-muted"> · {c.skill}</span>}
                        {c.description && <span className="text-muted">: {c.description}</span>}
                      </li>
                    ))}
                    {m.task.criteria.length === 0 && <li className="italic text-danger">No criteria.</li>}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      ))}
    </article>
  );
}
