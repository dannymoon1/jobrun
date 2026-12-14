import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Prose } from "@/components/prose";
import { AutosaveField } from "@/components/sim/autosave";
import { Video } from "@/components/sim/video";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { MIME_LABELS } from "@/lib/storage/files";
import { loadModuleForStudent, type PlayerModule } from "@/server/learning";
import { saveDraftAction, submitQuizAction, submitWorkAction } from "../../actions";

export const metadata = { title: "Simulation" };

export default async function Player({ params }: { params: Promise<{ slug: string; n: string }> }) {
  const user = await requireArea("student");
  const { slug, n } = await params;
  const order = Number(n);
  if (!Number.isInteger(order) || order < 1) notFound();

  let m: PlayerModule;
  try {
    m = await loadModuleForStudent(user, slug, order);
  } catch (e) {
    if (e instanceof UserError) {
      if (e.code === "not_found") notFound();
      redirect(`/simulations/${slug}`); // locked or not started: the overview explains why
    }
    throw e;
  }

  const path = `/app/sim/${slug}/${order}`;
  const total = m.nav.length;
  const prev = m.nav.find((x) => x.order === order - 1);
  const next = m.nav.find((x) => x.order === order + 1);
  const doneCount = m.nav.filter((x) => x.completed).length;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/simulations/${slug}`} className="text-sm text-brand">← Overview</Link>

      {/* progress */}
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>Module {order} of {total}</span>
          <span>{doneCount}/{total} done</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Modules completed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount}>
          <div className="h-full bg-brand" style={{ width: `${(doneCount / total) * 100}%` }} />
        </div>
        <nav className="mt-3 flex gap-1.5 overflow-x-auto pb-1" aria-label="Modules">
          {m.nav.map((x) => (
            <Link key={x.id} href={`/app/sim/${slug}/${x.order}`} aria-current={x.order === order ? "page" : undefined} title={x.title}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                x.order === order ? "border-brand bg-brand text-white" : x.completed ? "border-brand bg-brand-soft text-brand" : "border-line bg-card text-muted"
              }`}>
              {x.completed && x.order !== order ? "✓" : x.order}
            </Link>
          ))}
        </nav>
      </div>

      {m.enrollment.completed && (
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 border-brand bg-brand-soft">
          <p className="font-semibold text-brand">You&rsquo;ve finished this simulation.</p>
          {m.enrollment.certificateCode && <Link href={`/verify/${m.enrollment.certificateCode}`} className="btn-primary">View certificate</Link>}
        </div>
      )}

      <h1 className="mt-6 text-2xl font-bold">{m.module.title}</h1>
      <p className="mb-4 text-sm text-muted">About {m.module.estimatedMins} minutes</p>

      <section className="card space-y-4">
        <Prose text={m.module.briefing} />
        {m.module.videoUrl && <Video url={m.module.videoUrl} />}
        {m.resources.length > 0 && (
          <div>
            <h2 className="mb-1 text-sm font-semibold">Resources</h2>
            <ul className="space-y-1 text-sm">
              {m.resources.map((r) => (
                <li key={r.id}>
                  {r.kind === "LINK" ? (
                    <a href={r.url!} target="_blank" rel="noopener noreferrer" className="text-brand underline">{r.title}</a>
                  ) : r.locked ? (
                    <span className="text-muted">🔒 {r.title} <Link href="/app/billing" className="text-brand underline">Templates are on Plus and Pro</Link></span>
                  ) : (
                    <a href={`/api/files/resource/${r.id}`} className="text-brand underline">{r.title}</a>
                  )}
                  {r.kind === "FILE" && !r.locked && (
                    <span className="text-muted"> · {MIME_LABELS[r.mimeType ?? ""] ?? "File"}{r.sizeBytes ? `, ${Math.max(1, Math.round(r.sizeBytes / 1024))} KB` : ""}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card mt-6 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Your task</p>
          <Prose text={m.task.prompt} className="mt-1" />
        </div>
        {m.task.type === "QUIZ" ? <Quiz m={m} path={path} /> : <Work m={m} path={path} />}
      </section>

      <nav className="mt-6 flex justify-between">
        {prev ? <Link href={`/app/sim/${slug}/${prev.order}`} className="btn-secondary">← Module {prev.order}</Link> : <span />}
        {next ? <Link href={`/app/sim/${slug}/${next.order}`} className="btn-primary">Module {next.order} →</Link> : <Link href={`/simulations/${slug}`} className="btn-secondary">Overview</Link>}
      </nav>
    </div>
  );
}

function Quiz({ m, path }: { m: PlayerModule; path: string }) {
  const last = m.latest;
  const chosen = (last?.answers ?? {}) as Record<string, string[]>;
  const passed = last?.status === "PASSED";
  const canAnswer = !m.readOnly && !passed;

  return (
    <>
      {last && (
        <div className={`rounded-md p-3 text-sm ${passed ? "bg-brand-soft text-brand" : "bg-accent-soft"}`}>
          Last attempt ({formatDate(last.createdAt)}): <strong>{last.scorePct}%</strong>.{" "}
          {passed ? "Passed." : `You need ${m.task.passMark}% to pass.`} {m.attempts > 1 && `${m.attempts} attempts so far.`}
        </div>
      )}
      <ActionForm action={submitQuizAction.bind(null, m.module.id, path)} className="space-y-5">
        {m.questions.map((q) => {
          const mine = new Set(chosen[q.id] ?? []);
          const answeredRight = last && q.options.every((o) => ("isCorrect" in o ? o.isCorrect === mine.has(o.id) : true));
          return (
            <fieldset key={q.id} disabled={!canAnswer}>
              <legend className="font-medium">
                {q.order}. {q.prompt}
                {q.multiSelect && <span className="ml-1 text-xs font-normal text-muted">(select all that apply)</span>}
                {last && <span className={`ml-2 text-xs ${answeredRight ? "text-brand" : "text-danger"}`}>{answeredRight ? "✓ correct" : "✗ not quite"}</span>}
              </legend>
              <div className="mt-2 space-y-1.5">
                {q.options.map((o) => (
                  <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm ${
                    last && "isCorrect" in o && o.isCorrect && passed ? "border-brand bg-brand-soft" : "border-line bg-card"
                  }`}>
                    <input type={q.multiSelect ? "checkbox" : "radio"} name={`q_${q.id}`} value={o.id}
                      defaultChecked={mine.has(o.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-brand" />
                    <span>{o.label}</span>
                  </label>
                ))}
              </div>
              {last && q.explanation && <p className="mt-2 text-sm text-muted">{q.explanation}</p>}
            </fieldset>
          );
        })}
        {canAnswer && <SubmitButton pendingText="Marking…">{last ? "Try again" : "Submit answers"}</SubmitButton>}
      </ActionForm>
    </>
  );
}

function Work({ m, path }: { m: PlayerModule; path: string }) {
  const last = m.latest;
  const reviewed = last?.status === "REVIEWED";
  const canSubmit = !m.readOnly && !reviewed;
  const draft = m.progress.draft ?? {};
  const save = saveDraftAction.bind(null, m.module.id);
  const scoreOf = (criterionId: string) => m.review?.scores.find((s) => s.criterionId === criterionId)?.score;

  return (
    <>
      {m.criteria.length > 0 && !last && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">How this is assessed</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            {m.criteria.map((c) => <li key={c.id}><strong className="text-ink">{c.title}</strong>{c.description && `: ${c.description}`}</li>)}
          </ul>
        </details>
      )}

      {last && (
        <div className="space-y-4">
          <div className="rounded-md border border-line bg-paper p-4 text-sm">
            <p className="mb-2 font-semibold">Your submission <span className="font-normal text-muted">· {formatDate(last.createdAt)}</span></p>
            {last.textAnswer && <Prose text={last.textAnswer} />}
            {last.linkUrl && <p><a href={last.linkUrl} target="_blank" rel="noopener noreferrer" className="break-all text-brand underline">{last.linkUrl}</a></p>}
            {last.fileKey && <p><a href={`/api/files/submission/${last.id}`} className="text-brand underline">{last.fileName ?? "Your file"}</a></p>}
          </div>
          {m.task.modelAnswer && (
            <div className="rounded-md border border-brand/30 bg-brand-soft/50 p-4 text-sm">
              <p className="mb-2 font-semibold text-brand">Model answer</p>
              <Prose text={m.task.modelAnswer} />
            </div>
          )}
          {m.review ? (
            <div className="rounded-md border border-line p-4 text-sm">
              <p className="mb-2 font-semibold">Feedback from the company · {m.review.totalScore}/{m.review.maxScore}</p>
              <ul className="mb-2 space-y-1">
                {m.criteria.map((c) => <li key={c.id}>{c.title}: <strong>{scoreOf(c.id) ?? "–"}</strong>/{c.maxScore}</li>)}
              </ul>
              {m.review.feedback && <Prose text={m.review.feedback} className="text-muted" />}
            </div>
          ) : (
            <p className="text-sm text-muted">The company may review your work and leave scores and feedback here.</p>
          )}
        </div>
      )}

      {canSubmit && (
        <ActionForm action={submitWorkAction.bind(null, m.module.id, path)} className="space-y-3">
          {last && <p className="text-sm font-semibold">Want to improve it? You can resubmit until it&rsquo;s reviewed.</p>}
          {m.task.type === "WRITTEN" && (
            <AutosaveField name="text" draftKey="text" label="Your answer" defaultValue={draft.text ?? ""} save={save} maxLength={20000} rows={10} />
          )}
          {m.task.type === "LINK_CODE" && (
            <>
              <AutosaveField name="link" draftKey="link" kind="url" label="Link" defaultValue={draft.link ?? ""} save={save}
                placeholder={m.task.config.hint || "https://"} otherDraft={draft.text ? { text: draft.text } : undefined} />
              <AutosaveField name="text" draftKey="text" label="Notes for the reviewer (optional)" defaultValue={draft.text ?? ""} save={save}
                rows={3} maxLength={2000} otherDraft={draft.link ? { link: draft.link } : undefined} />
            </>
          )}
          {m.task.type === "FILE_UPLOAD" && (
            <div>
              <label htmlFor="file" className="label">Your file</label>
              <input id="file" type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.csv,.docx,.xlsx,.pptx" className="block w-full text-sm" />
              <p className="mt-1 text-xs text-muted">PDF, Word, Excel, PowerPoint, CSV or images. Up to {m.task.config.maxMb ?? 10} MB.</p>
            </div>
          )}
          <SubmitButton pendingText="Submitting…">{last ? "Resubmit" : "Submit"}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
