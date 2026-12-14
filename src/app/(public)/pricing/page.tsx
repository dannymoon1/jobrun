import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { planFeatures, plans as plansTable } from "@/db/schema";
import { naira } from "@/lib/format";

// Reads live data (admin-editable), so render per request rather than at build time.
export const dynamic = "force-dynamic";

export const metadata = { title: "Pricing" };

/** Prices and feature rows come from the database (admin-editable). */
export default async function Pricing() {
  const plans = await db.query.plans.findMany({
    where: eq(plansTable.active, true),
    orderBy: asc(plansTable.sortOrder),
    with: { features: { orderBy: asc(planFeatures.sortOrder) } },
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold tracking-tight">Simple monthly plans</h1>
      <p className="mt-2 text-muted">
        Start free. Upgrade when you want more simulations and career tools. Pay by card, bank transfer or USSD.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id} className={`card flex flex-col ${p.tier === "PLUS" ? "border-brand ring-1 ring-brand" : ""}`}>
            <p className="text-lg font-bold">{p.name}</p>
            <p className="mt-1 text-sm text-muted">{p.description}</p>
            <p className="mt-4">
              <span className="text-3xl font-bold">{naira(p.priceKobo)}</span>
              <span className="text-muted"> / month</span>
            </p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {p.features
                .filter((f) => f.value !== "false" && f.value !== "none")
                .map((f) => (
                  <li key={f.id} className="flex gap-2">
                    <span aria-hidden className="text-brand">✓</span>
                    {f.label}
                  </li>
                ))}
            </ul>
            <Link href={p.priceKobo === 0 ? "/signin" : `/app/billing?plan=${p.tier}`} className={p.tier === "PLUS" ? "btn-primary mt-6" : "btn-secondary mt-6"}>
              {p.priceKobo === 0 ? "Start free" : `Choose ${p.name}`}
            </Link>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">
        Paying by bank transfer or USSD? You can buy a one-off 30-day pass instead of a subscription.
      </p>
    </div>
  );
}
