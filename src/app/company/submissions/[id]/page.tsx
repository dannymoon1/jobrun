import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Prose } from "@/components/prose";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { loadSubmissionForReview } from "@/server/reviews";
import { saveReviewAction } from "../actions";

export const metadata = { title: "Review submission" };

export default async function ReviewSubmission({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("company");
  const { id } = await params;
  const s = await loadSubmissionForReview(user, id).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  const existing = (cid: string) => s.review?.scores.find((x) => x.criterionId === cid)?.score;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/company/submissions" className="text-sm text-brand">← Submissions</Link>
      <h1 className="mt-2 text-2xl font-bold">{s.student}</h1>
      <p className="text-muted">
        {s.task.module.simulation.title} · module {s.task.module.order}: {s.task.module.title} · {formatDate(s.createdAt)}
        {s.attempt > 1 && ` · attempt ${s.attempt}`}
      </p>

      <section className="card mt-6 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Task</p>
        <Prose text={s.task.prompt} />
      </section>

      <section className="card mt-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Their work</p>
        {s.textAnswer && <Prose text={s.textAnswer} />}
        {s.linkUrl && (
          <p>
            <a href={s.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand underline">{s.linkUrl}</a>
            <span className="block text-xs text-muted">External link submitted by the student. Open with care.</span>
          </p>
        )}
        {s.fileKey && <p><a href={`/api/files/submission/${s.id}`} className="text-brand underline">Download {s.fileName ?? "file"}</a></p>}
      </section>

      {s.task.modelAnswer && (
        <details className="card mt-4">
          <summary className="cursor-pointer text-sm font-semibold">Your model answer</summary>
          <Prose text={s.task.modelAnswer} className="mt-2 text-sm" />
        </details>
      )}

      <ActionForm action={saveReviewAction.bind(null, s.id)} className="card mt-4 space-y-4">
        <p className="font-semibold">{s.review ? "Update your review" : "Score it"}</p>
        {s.task.criteria.map((c) => (
          <fieldset key={c.id}>
            <legend className="text-sm font-medium">
              {c.title} <span className="text-muted">(0–{c.maxScore}){c.skill && ` · ${c.skill}`}</span>
            </legend>
            {c.description && <p className="text-xs text-muted">{c.description}</p>}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {Array.from({ length: c.maxScore + 1 }, (_, n) => (
                <label key={n} className="cursor-pointer">
                  <input type="radio" name={`score_${c.id}`} value={n} required defaultChecked={existing(c.id) === n} className="peer sr-only" />
                  <span className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-card text-sm font-semibold peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{n}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div>
          <label htmlFor="feedback" className="label">Feedback for the student <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="feedback" name="feedback" rows={4} maxLength={3000} defaultValue={s.review?.feedback ?? ""} className="input" />
        </div>
        <SubmitButton pendingText="Saving…">{s.review ? "Update review" : "Save review"}</SubmitButton>
      </ActionForm>
    </div>
  );
}
