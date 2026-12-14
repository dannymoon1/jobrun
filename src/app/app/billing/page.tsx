import Link from "next/link";
import { asc } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { TierBadge } from "@/components/tier-badge";
import { db } from "@/db";
import { planFeatures } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { TIER_RANK } from "@/lib/auth/roles";
import { formatDate, naira } from "@/lib/format";
import { billingOverview } from "@/server/billing";
import { cancelAction, checkoutAction, downgradeAction, manageCardAction, resumeAction } from "./actions";

export const metadata = { title: "Your plan" };

const statusText: Record<string, string> = {
  ACTIVE: "Renews",
  NON_RENEWING: "Ends",
  ATTENTION: "Payment failed. Update your card before",
};

export default async function Billing({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const user = await requireArea("student");
  const highlight = (await searchParams).plan;
  const o = await billingOverview(user.id);
  const sub = o.subscription;
  const features = await db.query.planFeatures.findMany({ orderBy: asc(planFeatures.sortOrder) });
  const paid = o.plans.filter((p) => p.tier !== "FREE");

  return (
    <>
      <PageTitle title="Your plan" />

      <section className="card mb-6 space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted">Current plan</span>
          <TierBadge tier={o.tier} />
        </div>
        {sub && (
          <div className="text-sm">
            <p>
              <strong>{sub.plan.name} monthly</strong> · {statusText[sub.status] ?? "Ends"} {formatDate(sub.currentPeriodEnd)}
            </p>
            {o.pendingPlan && <p className="text-muted">Switching to {o.pendingPlan.name} on {formatDate(sub.currentPeriodEnd)}.</p>}
          </div>
        )}
        {o.passes.map((p) => (
          <p key={p.id} className="text-sm">
            <strong>{p.plan.name} 30-day pass</strong> · {p.startsAt > new Date() ? `starts ${formatDate(p.startsAt)}, ` : ""}ends {formatDate(p.endsAt)}
          </p>
        ))}
        {!sub && o.passes.length === 0 && <p className="text-sm text-muted">You&rsquo;re on Free. Upgrade any time; your progress and certificates always stay yours.</p>}

        {sub && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {sub.status === "NON_RENEWING" ? (
              <ActionForm action={resumeAction}><SubmitButton variant="secondary" pendingText="Saving…">{o.pendingPlan ? "Keep my current plan" : "Keep my plan (renew)"}</SubmitButton></ActionForm>
            ) : (
              <>
                {paid.filter((p) => TIER_RANK[p.tier] < TIER_RANK[sub.plan.tier]).map((p) => (
                  <ActionForm key={p.id} action={downgradeAction.bind(null, p.tier)} confirm={`Switch to ${p.name} on ${formatDate(sub.currentPeriodEnd)}? You keep ${sub.plan.name} until then.`}>
                    <SubmitButton variant="secondary" pendingText="Scheduling…">Switch to {p.name} at the end of the period</SubmitButton>
                  </ActionForm>
                ))}
                <ActionForm action={cancelAction} confirm={`Cancel? You keep ${sub.plan.name} until ${formatDate(sub.currentPeriodEnd)}, then move to Free. Your progress is kept.`}>
                  <SubmitButton variant="danger" pendingText="Cancelling…">Cancel plan</SubmitButton>
                </ActionForm>
              </>
            )}
            <ActionForm action={manageCardAction}><SubmitButton variant="ghost" pendingText="Opening…">Update card</SubmitButton></ActionForm>
          </div>
        )}
      </section>

      <h2 className="mb-3 text-lg font-semibold">Plans</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {paid.map((p) => {
          const isCurrent = sub?.planId === p.id;
          const isUpgrade = !sub || TIER_RANK[p.tier] > TIER_RANK[sub.plan.tier];
          const list = features.filter((f) => f.planId === p.id && f.value !== "false" && f.value !== "none");
          return (
            <div key={p.id} className={`card flex flex-col ${highlight === p.tier ? "border-brand ring-1 ring-brand" : ""}`}>
              <div className="flex items-baseline justify-between">
                <p className="text-lg font-bold">{p.name}</p>
                <p><span className="text-2xl font-bold">{naira(p.priceKobo)}</span><span className="text-sm text-muted"> /month</span></p>
              </div>
              <ul className="mt-3 flex-1 space-y-1 text-sm">
                {list.map((f) => <li key={f.id} className="flex gap-2"><span aria-hidden className="text-brand">✓</span>{f.label}</li>)}
              </ul>
              <div className="mt-4 space-y-2">
                {isCurrent ? (
                  <p className="text-sm font-semibold text-brand">Your current plan</p>
                ) : isUpgrade ? (
                  <>
                    <ActionForm action={checkoutAction.bind(null, p.tier, "subscription")}>
                      <SubmitButton pendingText="Opening Paystack…" className="w-full">
                        {sub ? `Upgrade to ${p.name}: ${naira(p.priceKobo)}/month` : `Subscribe: ${naira(p.priceKobo)}/month (card)`}
                      </SubmitButton>
                    </ActionForm>
                    {p.passPriceKobo && (
                      <ActionForm action={checkoutAction.bind(null, p.tier, "pass")}>
                        <SubmitButton variant="secondary" pendingText="Opening Paystack…" className="w-full">
                          30-day pass: {naira(p.passPriceKobo)} (bank transfer or USSD)
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {sub && <p className="text-xs text-muted">Upgrading starts {p.name} today for a fresh month and ends {sub.plan.name}. No refund for unused days.</p>}
                  </>
                ) : (
                  <p className="text-xs text-muted">Lower than your current plan. Use “Switch at the end of the period” above.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">
        Monthly plans renew automatically by card until you cancel. A 30-day pass doesn&rsquo;t renew. Payments are handled by Paystack; we never see your card details.
      </p>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Payment history</h2>
      {o.history.length === 0 ? (
        <p className="card text-sm text-muted">No payments yet.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr><th className="p-3">Date</th><th className="p-3">What</th><th className="p-3">Amount</th><th className="p-3"></th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {o.history.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap p-3">{p.paidAt ? formatDate(p.paidAt) : "–"}</td>
                  <td className="p-3">{p.planTier === "PRO" ? "Pro" : "Plus"} {p.purpose === "PASS" ? "30-day pass" : "monthly"}{p.status === "REVERSED" && " (refunded)"}</td>
                  <td className="whitespace-nowrap p-3">{naira(p.amountKobo)}</td>
                  <td className="p-3 text-right"><Link href={`/app/billing/receipts/${p.id}`} className="text-brand underline">Receipt</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
