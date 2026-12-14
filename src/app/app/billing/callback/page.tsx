import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { confirmFromCallback } from "@/server/billing";

export const metadata = { title: "Payment" };

/**
 * Paystack sends the browser here after checkout. We don't trust the redirect:
 * we ask Paystack (server to server) or wait for the signed webhook.
 */
export default async function Callback({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const user = await requireArea("student");
  const sp = await searchParams;
  const reference = (sp.reference ?? sp.trxref ?? "").slice(0, 100);
  let state: "success" | "pending" | "failed" | "unknown" = "unknown";
  if (reference) {
    try {
      state = await confirmFromCallback(user, reference);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
    }
  }
  const content = {
    success: ["Payment received", "Thanks! Your plan is active now.", "bg-brand-soft text-brand"],
    pending: ["Payment processing", "Bank transfers and USSD can take a few minutes to confirm. Your plan turns on automatically when Paystack confirms it, so you can leave this page.", "bg-accent-soft"],
    failed: ["Payment didn't go through", "You haven't been charged. You can try again, or choose another way to pay.", "bg-danger-soft text-danger"],
    unknown: ["We couldn't find that payment", "If you were charged, it will appear on your plan page shortly.", "bg-paper"],
  }[state];
  return (
    <>
      <PageTitle title={content[0]} />
      <p className={`rounded-md p-4 text-sm ${content[2]}`}>{content[1]}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {state === "pending" && <Link href={`/app/billing/callback?reference=${encodeURIComponent(reference)}`} className="btn-secondary">Check again</Link>}
        <Link href="/app/billing" className="btn-primary">Go to your plan</Link>
        {state === "success" && <Link href="/simulations" className="btn-secondary">Browse simulations</Link>}
      </div>
    </>
  );
}
