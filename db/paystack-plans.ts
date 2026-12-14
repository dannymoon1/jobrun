/**
 * Creates the Plus and Pro plans in your Paystack account (test or live,
 * depending on PAYSTACK_SECRET_KEY) and saves their codes. Safe to re-run:
 * plans that already have a code are skipped.
 *
 *   npm run paystack:plans
 */
import "dotenv/config";
// Run with the react-server condition (see package.json) so `server-only` imports are allowed.

async function main() {
  if (!process.env.PAYSTACK_SECRET_KEY) {
    console.error("Set PAYSTACK_SECRET_KEY in .env first (use your sk_test_… key).");
    process.exit(1);
  }
  const { db } = await import("../src/db");
  const { syncPlanToPaystack } = await import("../src/server/plans");
  const rows = await db.query.plans.findMany();
  for (const p of rows) {
    if (p.tier === "FREE") continue;
    if (p.paystackPlanCode) {
      console.log(`${p.name}: already set up (${p.paystackPlanCode})`);
      continue;
    }
    const code = await syncPlanToPaystack(null, p.id);
    console.log(`${p.name}: created ${code}`);
  }
  await db.$client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
