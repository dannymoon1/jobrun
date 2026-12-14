import Link from "next/link";
import { notFound } from "next/navigation";
import { Select } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { SimulationPreview } from "@/components/sim/preview";
import { CompanyStatusBadge, SimStatusBadge } from "@/components/status-badge";
import { requireArea } from "@/lib/auth/session";
import { formatDate, tierLabel } from "@/lib/format";
import { loadSimulationTree, readinessProblems } from "@/server/simulations";
import { approveAction, archiveAction, changeTierAction, requestChangesAction } from "../../actions";

export const metadata = { title: "Review simulation" };

const tierOptions = [
  { value: "FREE", label: "Free" },
  { value: "PLUS", label: "Plus" },
  { value: "PRO", label: "Pro" },
];

export default async function AdminSimulation({ params }: { params: Promise<{ id: string }> }) {
  await requireArea("admin");
  const { id } = await params;
  const sim = await loadSimulationTree(id);
  if (!sim) notFound();
  const problems = readinessProblems(sim);
  const live = sim.status === "PUBLISHED" || sim.status === "ARCHIVED";

  return (
    <>
      <Link href={`/admin/simulations?status=${sim.status}`} className="text-sm text-brand">← Simulations</Link>
      <div className="mb-4 mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">{sim.title}</h1>
        <SimStatusBadge status={sim.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="order-2 lg:order-1">
          <SimulationPreview sim={sim} tierToShow={live ? sim.requiredTier : sim.proposedTier} />
        </div>

        <aside className="order-1 space-y-4 lg:order-2">
          <div className="card space-y-1 text-sm">
            <p className="flex items-center gap-2"><strong>{sim.company.name}</strong> <CompanyStatusBadge status={sim.company.verificationStatus} /></p>
            <p className="text-muted">Proposed tier: {tierLabel[sim.proposedTier]}</p>
            {live && <p className="text-muted">Current tier: <strong>{tierLabel[sim.requiredTier]}</strong></p>}
            {sim.earlyAccessUntil && sim.earlyAccessUntil > new Date() && (
              <p className="text-muted">Pro early access until {formatDate(sim.earlyAccessUntil)}</p>
            )}
            {sim.submittedAt && <p className="text-muted">Submitted {formatDate(sim.submittedAt)}</p>}
          </div>

          {sim.status === "SUBMITTED" && (
            <>
              {problems.length > 0 && (
                <div className="card text-sm">
                  <p className="font-semibold text-danger">Incomplete</p>
                  <ul className="mt-1 list-disc pl-5 text-muted">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
              )}
              <ActionForm action={approveAction.bind(null, sim.id)} className="card space-y-3">
                <p className="font-semibold">Approve and publish</p>
                <Select name="tier" label="Tier (your decision is final)" defaultValue={sim.proposedTier} options={tierOptions} />
                <div>
                  <label htmlFor="reason" className="label">Reason <span className="font-normal text-muted">(required if you change the tier)</span></label>
                  <textarea id="reason" name="reason" rows={2} maxLength={500} className="input" />
                </div>
                <div>
                  <label htmlFor="earlyAccessDays" className="label">Pro early access (days)</label>
                  <input id="earlyAccessDays" name="earlyAccessDays" type="number" min={0} max={60} defaultValue={14} className="input" />
                  <p className="mt-1 text-xs text-muted">Only Pro students see it until then. 0 = everyone straight away.</p>
                </div>
                <SubmitButton pendingText="Publishing…">Approve and publish</SubmitButton>
              </ActionForm>
              <ActionForm action={requestChangesAction.bind(null, sim.id)} className="card space-y-3">
                <p className="font-semibold">Request changes</p>
                <textarea name="note" required minLength={10} maxLength={1000} rows={3} className="input"
                  placeholder="What should the company fix? They'll see this note." />
                <SubmitButton variant="secondary" pendingText="Sending…">Send back</SubmitButton>
              </ActionForm>
            </>
          )}

          {live && (
            <>
              <ActionForm action={changeTierAction.bind(null, sim.id)} className="card space-y-3">
                <p className="font-semibold">Change tier</p>
                <p className="text-xs text-muted">Students already enrolled keep access. Only new enrolments use the new tier.</p>
                <Select name="tier" label="New tier" defaultValue={sim.requiredTier} options={tierOptions} />
                <textarea name="reason" required minLength={5} maxLength={1000} rows={2} className="input" placeholder="Reason (logged)" />
                <SubmitButton variant="secondary" pendingText="Saving…">Change tier</SubmitButton>
              </ActionForm>
              <ActionForm action={archiveAction.bind(null, sim.id, sim.status === "PUBLISHED")} className="card"
                confirm={sim.status === "PUBLISHED" ? "Hide this simulation from the catalogue?" : "Put this simulation back in the catalogue?"}>
                <SubmitButton variant={sim.status === "PUBLISHED" ? "danger" : "secondary"} pendingText="Saving…">
                  {sim.status === "PUBLISHED" ? "Archive" : "Restore to catalogue"}
                </SubmitButton>
              </ActionForm>
            </>
          )}

          <div className="card text-sm">
            <p className="mb-2 font-semibold">Tier history</p>
            {sim.tierChanges.length === 0 ? (
              <p className="text-muted">No decisions yet.</p>
            ) : (
              <ol className="space-y-2">
                {sim.tierChanges.map((t) => (
                  <li key={t.id}>
                    <p>
                      {t.fromTier ? `${tierLabel[t.fromTier]} → ` : ""}<strong>{tierLabel[t.toTier]}</strong>
                      <span className="text-muted"> · {formatDate(t.createdAt)} · {t.changedBy ? t.changedBy.name ?? t.changedBy.email : "former admin"}</span>
                    </p>
                    {t.reason && <p className="text-muted">{t.reason}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
