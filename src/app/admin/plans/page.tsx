import { asc } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { Field } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { db } from "@/db";
import { planFeatures, plans } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { paystackConfigured } from "@/lib/paystack";
import { FEATURE_VALUES } from "@/server/plans";
import { syncPlanAction, updateFeatureAction, updatePlanAction } from "./actions";

export const metadata = { title: "Plans" };

export default async function AdminPlans() {
  await requireArea("admin");
  const rows = await db.query.plans.findMany({
    orderBy: asc(plans.sortOrder),
    with: { features: { orderBy: asc(planFeatures.sortOrder) } },
  });
  return (
    <>
      <PageTitle title="Plans and features" subtitle="Changes apply straight away to the pricing page and to what each plan unlocks." />
      {!paystackConfigured() && (
        <p className="mb-4 rounded-md bg-accent-soft p-3 text-sm">PAYSTACK_SECRET_KEY isn&rsquo;t set, so Paystack plans can&rsquo;t be created yet.</p>
      )}
      <div className="space-y-6">
        {rows.map((p) => (
          <section key={p.id} className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{p.tier}</h2>
              {p.tier !== "FREE" && (
                <p className="text-xs text-muted">
                  Paystack plan: {p.paystackPlanCode ? <code>{p.paystackPlanCode}</code> : <strong className="text-danger">not set up</strong>}
                  {p.previousPaystackPlanCodes.length > 0 && <> · older codes still renewing: {p.previousPaystackPlanCodes.join(", ")}</>}
                </p>
              )}
            </div>
            <ActionForm action={updatePlanAction.bind(null, p.id)} className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-2"><Field id={`${p.id}-name`} name="name" label="Name" required defaultValue={p.name} maxLength={40} /></div>
              <div className="sm:col-span-2"><Field id={`${p.id}-price`} name="price" label="Monthly price (₦)" type="number" required min={0} defaultValue={p.priceKobo / 100} /></div>
              <div className="sm:col-span-2"><Field id={`${p.id}-pass`} name="passPrice" label="30-day pass (₦)" type="number" min={0} defaultValue={p.passPriceKobo != null ? p.passPriceKobo / 100 : ""} /></div>
              <div className="sm:col-span-6"><Field id={`${p.id}-desc`} name="description" label="Description" defaultValue={p.description} maxLength={200} /></div>
              <label className="flex items-center gap-2 text-sm sm:col-span-6">
                <input type="checkbox" name="active" defaultChecked={p.active} className="h-4 w-4 accent-brand" /> Available to buy
              </label>
              <div className="sm:col-span-6">
                <SubmitButton>Save plan</SubmitButton>
                {p.tier !== "FREE" && <p className="mt-1 text-xs text-muted">Changing the monthly price retires the current Paystack plan; existing subscribers keep their price.</p>}
              </div>
            </ActionForm>
            {p.tier !== "FREE" && (
              <ActionForm action={syncPlanAction.bind(null, p.id)} confirm={`Create a new Paystack plan at the current price for ${p.name}?`}>
                <SubmitButton variant="secondary" pendingText="Creating…">{p.paystackPlanCode ? "Create a new Paystack plan" : "Create Paystack plan"}</SubmitButton>
              </ActionForm>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-semibold">Features ({p.features.length})</summary>
              <div className="mt-3 divide-y divide-line">
                {p.features.map((f) => (
                  <ActionForm key={f.id} action={updateFeatureAction.bind(null, f.id)} className="grid items-end gap-2 py-3 sm:grid-cols-[10rem_10rem_1fr_auto]">
                    <p className="font-mono text-xs text-muted sm:pb-3">{f.key}</p>
                    <div>
                      <label htmlFor={`${f.id}-v`} className="label">Value</label>
                      <select id={`${f.id}-v`} name="value" defaultValue={f.value} className="input py-2">
                        {(FEATURE_VALUES[f.key] ?? ["true", "false"]).map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>
                    <Field id={`${f.id}-l`} name="label" label="Label on pricing page" required defaultValue={f.label} maxLength={120} />
                    <SubmitButton variant="secondary">Save</SubmitButton>
                  </ActionForm>
                ))}
              </div>
            </details>
          </section>
        ))}
      </div>
    </>
  );
}
