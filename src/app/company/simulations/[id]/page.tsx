import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Field } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { OverviewForm } from "@/components/sim/overview-form";
import { SimStatusBadge } from "@/components/status-badge";
import { TierBadge } from "@/components/tier-badge";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { difficultyLabel, formatDate, tierLabel } from "@/lib/format";
import { EDITABLE, loadOwnedTree, readinessProblems } from "@/server/simulations";
import {
  addModuleAction,
  deleteDraftAction,
  moveModuleAction,
  submitAction,
  updateOverviewAction,
  withdrawAction,
} from "../actions";

export const metadata = { title: "Edit simulation" };

const taskLabel = { QUIZ: "Quiz", WRITTEN: "Written answer", FILE_UPLOAD: "File upload", LINK_CODE: "Code / link" } as const;

export default async function EditSimulation({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("company");
  const { id } = await params;
  const sim = await loadOwnedTree(user, id).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });

  const editable = (EDITABLE as readonly string[]).includes(sim.status);
  const problems = readinessProblems(sim);
  const verified = sim.company.verificationStatus === "VERIFIED";
  const lastDecision = sim.tierChanges[0];

  return (
    <>
      <Link href="/company/simulations" className="text-sm text-brand">← Simulations</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={sim.title} subtitle={sim.summary} />
        <div className="flex items-center gap-2">
          <TierBadge tier={sim.status === "PUBLISHED" || sim.status === "ARCHIVED" ? sim.requiredTier : sim.proposedTier} />
          <SimStatusBadge status={sim.status} />
        </div>
      </div>

      {/* Status & next step */}
      <section className="card mb-6 space-y-3">
        {sim.status === "CHANGES_REQUESTED" && sim.reviewNote && (
          <p className="rounded-md bg-danger-soft p-3 text-sm text-danger"><strong>Changes requested:</strong> {sim.reviewNote}</p>
        )}
        {sim.status === "SUBMITTED" && (
          <p className="text-sm">Submitted {sim.submittedAt && formatDate(sim.submittedAt)}. Our team is reviewing it; you can&rsquo;t edit until it&rsquo;s decided, or you withdraw it.</p>
        )}
        {sim.status === "PUBLISHED" && (
          <p className="text-sm">
            Live since {sim.publishedAt && formatDate(sim.publishedAt)} at the <strong>{tierLabel[sim.requiredTier]}</strong> tier.
            {lastDecision && lastDecision.fromTier !== lastDecision.toTier && lastDecision.reason && (
              <> We changed the tier from {tierLabel[lastDecision.fromTier!]}: {lastDecision.reason}</>
            )}
          </p>
        )}
        {sim.status === "ARCHIVED" && <p className="text-sm">Archived by the platform team. It no longer appears in the catalogue.</p>}

        {editable && (
          <>
            {problems.length > 0 ? (
              <div>
                <p className="text-sm font-semibold">Before you can submit:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
                  {problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}
                  {problems.length > 8 && <li>…and {problems.length - 8} more.</li>}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-brand">Everything&rsquo;s filled in. Preview it, then submit for review.</p>
            )}
            {!verified && (
              <p className="rounded-md bg-accent-soft p-3 text-sm">
                Your company must be verified before you can submit. <Link href="/company/settings" className="text-brand underline">Upload your CAC certificate</Link>.
              </p>
            )}
          </>
        )}

        <div className="flex flex-wrap gap-2">
          <Link href={`/company/simulations/${sim.id}/preview`} className="btn-secondary">Preview</Link>
          {editable && (
            <ActionForm action={submitAction.bind(null, sim.id)}>
              <SubmitButton pendingText="Submitting…">Submit for review</SubmitButton>
            </ActionForm>
          )}
          {sim.status === "SUBMITTED" && (
            <ActionForm action={withdrawAction.bind(null, sim.id)} confirm="Withdraw from review so you can edit it?">
              <SubmitButton variant="secondary" pendingText="Withdrawing…">Withdraw from review</SubmitButton>
            </ActionForm>
          )}
          {sim.status === "DRAFT" && !sim.submittedAt && (
            <ActionForm action={deleteDraftAction.bind(null, sim.id)} confirm="Delete this draft and all its modules? This can't be undone.">
              <SubmitButton variant="danger" pendingText="Deleting…">Delete draft</SubmitButton>
            </ActionForm>
          )}
        </div>
      </section>

      {/* Modules */}
      <section className="mb-6">
        <h2 className="mb-3 text-lg font-semibold">Modules</h2>
        {sim.modules.length === 0 && <p className="mb-3 text-sm text-muted">No modules yet. Most simulations have 3–5.</p>}
        <ol className="space-y-2">
          {sim.modules.map((m, i) => (
            <li key={m.id} className="card flex flex-wrap items-center gap-3 p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">{m.order}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.title}</p>
                <p className="text-xs text-muted">
                  {m.task ? taskLabel[m.task.type] : "No task"} · {m.estimatedMins} min · {m.resources.length} resources
                </p>
              </div>
              {editable && (
                <div className="flex gap-1">
                  <form action={moveModuleAction.bind(null, sim.id, m.id, "up")}>
                    <button className="btn-ghost px-2.5 py-1.5" disabled={i === 0} aria-label={`Move module ${m.order} up`}>↑</button>
                  </form>
                  <form action={moveModuleAction.bind(null, sim.id, m.id, "down")}>
                    <button className="btn-ghost px-2.5 py-1.5" disabled={i === sim.modules.length - 1} aria-label={`Move module ${m.order} down`}>↓</button>
                  </form>
                </div>
              )}
              <Link href={`/company/simulations/${sim.id}/modules/${m.id}`} className="btn-secondary py-1.5">
                {editable ? "Edit" : "View"}
              </Link>
            </li>
          ))}
        </ol>
        {editable && (
          <ActionForm action={addModuleAction.bind(null, sim.id)} className="card mt-3 flex flex-wrap items-end gap-3 p-4">
            <div className="min-w-48 flex-1">
              <Field id="newModuleTitle" name="title" label="New module title" required maxLength={120} placeholder="e.g. Spot the red flags" />
            </div>
            <SubmitButton pendingText="Adding…">Add module</SubmitButton>
          </ActionForm>
        )}
      </section>

      {/* Overview */}
      <section className="card">
        <h2 className="mb-4 text-lg font-semibold">Overview</h2>
        {editable ? (
          <OverviewForm action={updateOverviewAction.bind(null, sim.id)} defaults={sim} submitLabel="Save overview" />
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-muted">Difficulty</dt><dd>{difficultyLabel[sim.difficulty]}</dd></div>
            <div><dt className="text-muted">Estimated time</dt><dd>{sim.estimatedHours} hours</dd></div>
            <div><dt className="text-muted">Skills</dt><dd>{sim.skills.join(", ")}</dd></div>
            <div className="sm:col-span-3"><dt className="text-muted">Overview</dt><dd className="whitespace-pre-line">{sim.overview}</dd></div>
          </dl>
        )}
      </section>
    </>
  );
}
