import Link from "next/link";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { db } from "@/db";
import { payments, users, webhookEvents } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate, naira } from "@/lib/format";

export const metadata = { title: "Payments" };

const fmt = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

export default async function AdminPayments({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireArea("admin");
  const view = (await searchParams).view === "webhooks" ? "webhooks" : "payments";
  const [totals] = await db
    .select({
      revenue: sql<number>`coalesce(sum(${payments.amountKobo}) filter (where ${payments.status} = 'SUCCESS' and ${payments.paidAt} > now() - interval '30 days'), 0)::int`,
      count: sql<number>`count(*) filter (where ${payments.status} = 'SUCCESS' and ${payments.paidAt} > now() - interval '30 days')::int`,
      failedHooks: sql<number>`(select count(*) from ${webhookEvents} where ${webhookEvents.error} is not null)::int`,
    })
    .from(payments);

  return (
    <>
      <PageTitle title="Payments" />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <div className="card"><p className="text-sm text-muted">Last 30 days</p><p className="text-xl font-bold">{naira(totals.revenue)}</p></div>
        <div className="card"><p className="text-sm text-muted">Payments (30 days)</p><p className="text-xl font-bold">{totals.count}</p></div>
        <div className="card"><p className="text-sm text-muted">Webhook errors</p><p className="text-xl font-bold">{totals.failedHooks}</p></div>
      </div>
      <nav className="mb-4 flex gap-1 text-sm">
        <Link href="/admin/payments" className={view === "payments" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Payments</Link>
        <Link href="/admin/payments?view=webhooks" className={view === "webhooks" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Webhook log</Link>
      </nav>
      {view === "payments" ? <PaymentsTable /> : <WebhookTable />}
    </>
  );
}

async function PaymentsTable() {
  const rows = await db
    .select({
      id: payments.id, reference: payments.reference, status: payments.status, amount: payments.amountKobo, purpose: payments.purpose,
      tier: payments.planTier, channel: payments.channel, paidAt: payments.paidAt, createdAt: payments.createdAt, email: users.email,
      receipt: payments.receiptNumber,
    })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.userId))
    .orderBy(desc(payments.createdAt))
    .limit(200);
  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-muted">
          <tr><th className="p-3">Created</th><th className="p-3">Student</th><th className="p-3">What</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Reference</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap p-3">{formatDate(r.createdAt)}</td>
              <td className="p-3">{r.email ?? "deleted user"}</td>
              <td className="p-3">{r.tier} {r.purpose === "PASS" ? "pass" : "monthly"}{r.channel && <span className="text-muted"> · {r.channel}</span>}</td>
              <td className="whitespace-nowrap p-3">{naira(r.amount)}</td>
              <td className={`p-3 font-semibold ${r.status === "SUCCESS" ? "text-brand" : r.status === "PENDING" ? "text-muted" : "text-danger"}`}>{r.status}</td>
              <td className="p-3 font-mono text-xs">{r.receipt ?? r.reference}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-4 text-sm text-muted">No payments yet.</p>}
    </div>
  );
}

async function WebhookTable() {
  const rows = await db.query.webhookEvents.findMany({ orderBy: desc(webhookEvents.receivedAt), limit: 100 });
  const errors = await db.$count(webhookEvents, isNotNull(webhookEvents.error));
  return (
    <>
      <p className="mb-2 text-xs text-muted">Paystack retries any delivery we didn&rsquo;t accept. Duplicates are recorded once. {errors > 0 && `${errors} with follow-up errors (e.g. a cancellation call to Paystack failed): check these by hand.`}</p>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">Received</th><th className="p-3">Event</th><th className="p-3">Processed</th><th className="p-3">Error</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap p-3">{fmt(r.receivedAt)}</td>
                <td className="p-3 font-mono text-xs">{r.type}</td>
                <td className="p-3">{r.processedAt ? "✓" : "–"}</td>
                <td className="max-w-xs break-words p-3 text-xs text-danger">{r.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-muted">No webhooks received yet.</p>}
      </div>
    </>
  );
}
