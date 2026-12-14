import { notFound } from "next/navigation";
import { brand } from "@/config/brand";
import { PrintButton } from "@/app/verify/[code]/print-button";
import { requireUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate, naira } from "@/lib/format";
import { loadReceipt } from "@/server/billing";

export const metadata = { title: "Receipt" };

const channel: Record<string, string> = { card: "Card", bank_transfer: "Bank transfer", ussd: "USSD", bank: "Bank account" };

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const p = await loadReceipt(user, (await params).id).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  const rows: [string, string][] = [
    ["Receipt number", p.receiptNumber ?? p.reference],
    ["Date", p.paidAt ? formatDate(p.paidAt) : "–"],
    ["Billed to", `${p.user?.name ?? ""} <${p.user?.email ?? ""}>`],
    ["Item", `${brand.name} ${p.planTier === "PRO" ? "Pro" : "Plus"} ${p.purpose === "PASS" ? "30-day pass" : "monthly subscription"}`],
    ["Paid with", channel[p.channel ?? ""] ?? p.channel ?? "–"],
    ["Paystack reference", p.reference],
    ["Status", p.status === "REVERSED" ? "Refunded" : "Paid"],
  ];
  return (
    <div className="mx-auto max-w-lg">
      <article className="card space-y-4 print:border-0">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-lg font-bold">{brand.name}</p>
            <p className="text-xs text-muted">{brand.legalEntity} · {brand.supportEmail}</p>
          </div>
          <p className="text-sm font-semibold uppercase tracking-wide text-muted">Receipt</p>
        </div>
        <dl className="divide-y divide-line text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>
          ))}
          <div className="flex justify-between py-3 text-base font-bold"><dt>Total</dt><dd>{naira(p.amountKobo)}</dd></div>
        </dl>
      </article>
      <div className="mt-4 flex justify-center print:hidden"><PrintButton /></div>
    </div>
  );
}
