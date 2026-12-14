import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Field, TextArea } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { QuestionFields } from "@/components/sim/question-fields";
import { TaskFields } from "@/components/sim/task-fields";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { MIME_LABELS, UPLOAD_RULES } from "@/lib/storage/files";
import { EDITABLE, loadOwnedTree } from "@/server/simulations";
import {
  addCriterionAction,
  addFileAction,
  addLinkAction,
  addQuestionAction,
  deleteCriterionAction,
  deleteModuleAction,
  deleteQuestionAction,
  deleteResourceAction,
  updateCriterionAction,
  updateModuleAction,
  updateQuestionAction,
  updateTaskAction,
} from "../../../actions";

export const metadata = { title: "Edit module" };

export default async function EditModule({ params }: { params: Promise<{ id: string; moduleId: string }> }) {
  const user = await requireArea("company");
  const { id, moduleId } = await params;
  const sim = await loadOwnedTree(user, id).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  const m = sim.modules.find((x) => x.id === moduleId);
  if (!m || !m.task) notFound();
  // Read-only simulations are viewed in the preview.
  if (!(EDITABLE as readonly string[]).includes(sim.status)) redirect(`/company/simulations/${id}/preview`);
  const t = m.task;
  const accept = ".pdf,.png,.jpg,.jpeg,.csv,.docx,.xlsx,.pptx";

  return (
    <>
      <Link href={`/company/simulations/${id}`} className="text-sm text-brand">← {sim.title}</Link>
      <h1 className="mb-6 mt-2 text-2xl font-bold">Module {m.order}: {m.title}</h1>

      {/* Briefing */}
      <section className="card mb-6">
        <h2 className="mb-4 text-lg font-semibold">Briefing</h2>
        <ActionForm action={updateModuleAction.bind(null, id, m.id)} className="space-y-4">
          <Field name="title" label="Module title" required defaultValue={m.title} maxLength={120} />
          <TextArea name="briefing" label="Briefing" required defaultValue={m.briefing} rows={8} maxLength={10000}
            hint="What's happening and what the student needs to know. Plain text; blank lines become paragraphs." />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field name="videoUrl" label="Video link" type="url" defaultValue={m.videoUrl} maxLength={300}
                placeholder="https://www.youtube.com/watch?v=…" hint="YouTube or Vimeo. Students on slow data can skip it." />
            </div>
            <Field name="estimatedMins" label="Minutes" type="number" required min={5} max={600} defaultValue={m.estimatedMins} />
          </div>
          <SubmitButton>Save briefing</SubmitButton>
        </ActionForm>
      </section>

      {/* Resources */}
      <section className="card mb-6">
        <h2 className="mb-3 text-lg font-semibold">Resources</h2>
        {m.resources.length === 0 ? (
          <p className="mb-4 text-sm text-muted">No resources yet. Add data files, templates, or links to reading.</p>
        ) : (
          <ul className="mb-4 divide-y divide-line">
            {m.resources.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 text-sm">
                  {r.kind === "LINK" ? (
                    <a href={r.url!} target="_blank" rel="noopener noreferrer" className="text-brand underline">{r.title}</a>
                  ) : (
                    <a href={`/api/files/resource/${r.id}`} className="text-brand underline">{r.title}</a>
                  )}
                  <span className="text-muted"> · {r.kind === "LINK" ? "Link" : MIME_LABELS[r.mimeType ?? ""] ?? "File"}{r.downloadable && " · template"}</span>
                </div>
                <ActionForm action={deleteResourceAction.bind(null, id, r.id)} confirm={`Remove “${r.title}”?`}>
                  <SubmitButton variant="ghost" pendingText="Removing…" className="py-1 text-danger">Remove</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <ActionForm action={addFileAction.bind(null, id, m.id)} resetOnSuccess className="space-y-3 rounded-md border border-line p-4">
            <p className="text-sm font-semibold">Upload a file</p>
            <Field id="fileTitle" name="title" label="Title" required maxLength={120} />
            <input type="file" name="file" required accept={accept} className="block w-full text-sm" />
            <p className="text-xs text-muted">PDF, Word, Excel, PowerPoint, CSV or images. Up to {UPLOAD_RULES.resource.maxMb} MB.</p>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" name="downloadable" className="mt-0.5 h-4 w-4 accent-brand" />
              <span>This is a template to keep (downloadable on Plus and Pro)</span>
            </label>
            <SubmitButton pendingText="Uploading…">Upload</SubmitButton>
          </ActionForm>
          <ActionForm action={addLinkAction.bind(null, id, m.id)} resetOnSuccess className="space-y-3 rounded-md border border-line p-4">
            <p className="text-sm font-semibold">Add a link</p>
            <Field id="linkTitle" name="title" label="Title" required maxLength={120} />
            <Field id="linkUrl" name="url" label="Link" type="url" required maxLength={500} placeholder="https://" />
            <SubmitButton pendingText="Adding…">Add link</SubmitButton>
          </ActionForm>
        </div>
      </section>

      {/* Task */}
      <section className="card mb-6">
        <h2 className="mb-4 text-lg font-semibold">Task</h2>
        <ActionForm action={updateTaskAction.bind(null, id, m.id)} className="space-y-4">
          <TaskFields type={t.type} prompt={t.prompt} modelAnswer={t.modelAnswer ?? ""} passMark={t.passMark}
            maxMb={t.config.maxMb ?? 10} hint={t.config.hint ?? ""} />
          <SubmitButton>Save task</SubmitButton>
        </ActionForm>
      </section>

      {/* Quiz questions or rubric */}
      {t.type === "QUIZ" ? (
        <section className="card mb-6">
          <h2 className="mb-1 text-lg font-semibold">Quiz questions</h2>
          <p className="mb-4 text-sm text-muted">{t.questions.length} question{t.questions.length === 1 ? "" : "s"}. Ticking more than one answer makes it “select all that apply”.</p>
          <div className="space-y-3">
            {t.questions.map((q) => (
              <details key={q.id} className="rounded-md border border-line">
                <summary className="cursor-pointer p-3 text-sm font-medium">{q.order}. {q.prompt}</summary>
                <div className="border-t border-line p-4">
                  <ActionForm action={updateQuestionAction.bind(null, id, q.id)} className="space-y-3">
                    <QuestionFields prefix={q.id} prompt={q.prompt} explanation={q.explanation ?? ""} options={q.options} />
                    <SubmitButton>Save question</SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteQuestionAction.bind(null, id, q.id)} confirm="Delete this question?" className="mt-2">
                    <SubmitButton variant="ghost" pendingText="Deleting…" className="text-danger">Delete question</SubmitButton>
                  </ActionForm>
                </div>
              </details>
            ))}
          </div>
          <ActionForm action={addQuestionAction.bind(null, id, m.id)} resetOnSuccess className="mt-4 space-y-3 rounded-md border border-dashed border-line p-4">
            <p className="text-sm font-semibold">Add a question</p>
            <QuestionFields prefix="new" />
            <SubmitButton pendingText="Adding…">Add question</SubmitButton>
          </ActionForm>
        </section>
      ) : (
        <section className="card mb-6">
          <h2 className="mb-1 text-lg font-semibold">Rubric</h2>
          <p className="mb-4 text-sm text-muted">Your team scores submissions against these. Link each to a skill to feed students&rsquo; skills reports.</p>
          <div className="space-y-3">
            {t.criteria.map((c) => (
              <div key={c.id} className="rounded-md border border-line p-4">
                <ActionForm action={updateCriterionAction.bind(null, id, c.id)} className="grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-2"><Field id={`${c.id}-title`} name="title" label="Criterion" required defaultValue={c.title} maxLength={80} /></div>
                  <div className="sm:col-span-2"><Field id={`${c.id}-skill`} name="skill" label="Skill" defaultValue={c.skill} maxLength={60} /></div>
                  <div className="sm:col-span-2"><Field id={`${c.id}-max`} name="maxScore" label="Max score" type="number" required min={1} max={10} defaultValue={c.maxScore} /></div>
                  <div className="sm:col-span-6"><Field id={`${c.id}-desc`} name="description" label="What good looks like" defaultValue={c.description} maxLength={500} /></div>
                  <div className="sm:col-span-6"><SubmitButton variant="secondary">Save</SubmitButton></div>
                </ActionForm>
                <ActionForm action={deleteCriterionAction.bind(null, id, c.id)} confirm={`Delete “${c.title}”?`} className="mt-2">
                  <SubmitButton variant="ghost" pendingText="Deleting…" className="px-0 text-danger">Delete</SubmitButton>
                </ActionForm>
              </div>
            ))}
          </div>
          <ActionForm action={addCriterionAction.bind(null, id, m.id)} resetOnSuccess className="mt-4 grid gap-3 rounded-md border border-dashed border-line p-4 sm:grid-cols-6">
            <p className="text-sm font-semibold sm:col-span-6">Add a criterion</p>
            <div className="sm:col-span-2"><Field id="newCritTitle" name="title" label="Criterion" required maxLength={80} placeholder="e.g. Clarity" /></div>
            <div className="sm:col-span-2"><Field id="newCritSkill" name="skill" label="Skill" maxLength={60} placeholder="e.g. Communication" /></div>
            <div className="sm:col-span-2"><Field id="newCritMax" name="maxScore" label="Max score" type="number" required min={1} max={10} defaultValue={4} /></div>
            <div className="sm:col-span-6"><Field id="newCritDesc" name="description" label="What good looks like" maxLength={500} /></div>
            <div className="sm:col-span-6"><SubmitButton pendingText="Adding…">Add criterion</SubmitButton></div>
          </ActionForm>
        </section>
      )}

      <section className="card border-danger/30">
        <h2 className="font-semibold">Delete this module</h2>
        <p className="mb-3 text-sm text-muted">Removes the module, its task and its files. Later modules move up.</p>
        <ActionForm action={deleteModuleAction.bind(null, id, m.id)} confirm={`Delete module ${m.order} and everything in it?`}>
          <SubmitButton variant="danger" pendingText="Deleting…">Delete module</SubmitButton>
        </ActionForm>
      </section>
    </>
  );
}
