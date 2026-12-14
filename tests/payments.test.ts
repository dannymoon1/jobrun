import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import { passes, payments, plans, subscriptions, users, webhookEvents } from "@/db/schema";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { paystack } from "@/lib/paystack";
import * as billing from "@/server/billing";
import { updatePlan } from "@/server/plans";
import { POST as webhookRoute } from "@/app/api/webhooks/paystack/route";
import { actor, expectUserError } from "./helpers/actors";

const SK = "sk_test_unit_secret";
const WHSEC = "whsec_unit_signing_secret";

beforeAll(async () => {
  process.env.PAYSTACK_SECRET_KEY = SK;
  process.env.PAYSTACK_WEBHOOK_SECRET = WHSEC;
  await db.update(plans).set({ paystackPlanCode: "PLN_plus" }).where(eq(plans.tier, "PLUS"));
  await db.update(plans).set({ paystackPlanCode: "PLN_pro" }).where(eq(plans.tier, "PRO"));
});

const calls = {
  initialize: vi.spyOn(paystack, "initialize"),
  verify: vi.spyOn(paystack, "verify"),
  disable: vi.spyOn(paystack, "disableSubscription"),
  enable: vi.spyOn(paystack, "enableSubscription"),
  create: vi.spyOn(paystack, "createSubscription"),
};
beforeEach(() => {
  calls.initialize.mockReset().mockImplementation(async (i) => ({ authorization_url: `https://checkout.paystack.test/${i.reference}`, access_code: "x", reference: i.reference }));
  calls.verify.mockReset();
  calls.disable.mockReset().mockResolvedValue({});
  calls.enable.mockReset().mockResolvedValue({});
  calls.create.mockReset();
});

// ── helpers ──
const legacySig = (raw: string) => createHmac("sha512", SK).update(raw).digest("hex");
const modernSig = (raw: string, t = Math.floor(Date.now() / 1000)) =>
  `t=${t},v1=key_1:${createHmac("sha512", WHSEC).update(`${t}.${raw}`).digest("hex")}`;

async function send(event: string, data: object, how: "legacy" | "modern" = "legacy") {
  const raw = JSON.stringify({ event, data });
  return billing.handlePaystackWebhook(raw, how === "legacy" ? { legacy: legacySig(raw) } : { modern: modernSig(raw) });
}

let n = 0;
async function newStudent(): Promise<Actor & { email: string }> {
  const email = `pay${Date.now()}${n++}@example.com`;
  const [u] = await db.insert(users).values({ email, role: "STUDENT", onboardedAt: new Date() }).returning();
  return { id: u.id, role: "STUDENT", companyId: null, email };
}

function charge(o: { reference: string; amount: number; email: string; plan?: string; paidAt?: Date; channel?: string; reusable?: boolean }) {
  return {
    id: Math.floor(Math.random() * 1e9),
    reference: o.reference,
    status: "success",
    amount: o.amount,
    currency: "NGN",
    channel: o.channel ?? "card",
    paid_at: (o.paidAt ?? new Date()).toISOString(),
    customer: { email: o.email, customer_code: `CUS_${o.email.split("@")[0]}` },
    authorization: { authorization_code: `AUTH_${o.email.split("@")[0]}`, reusable: o.reusable ?? true, channel: o.channel ?? "card" },
    plan: o.plan ? { plan_code: o.plan } : null,
  };
}

const lastPayment = (userId: string) =>
  db.query.payments.findFirst({ where: eq(payments.userId, userId), orderBy: (p, { desc }) => desc(p.createdAt) });
const subsOf = (userId: string) => db.query.subscriptions.findMany({ where: eq(subscriptions.userId, userId), with: { plan: true } });

// ── tests ──
describe("webhook signatures", () => {
  it("rejects unsigned, wrongly signed and stale events without touching data", async () => {
    const raw = JSON.stringify({ event: "charge.success", data: { reference: "nope" } });
    const before = await db.$count(webhookEvents);
    expect((await billing.handlePaystackWebhook(raw, {})).status).toBe(401);
    expect((await billing.handlePaystackWebhook(raw, { legacy: "a".repeat(128) })).status).toBe(401);
    expect((await billing.handlePaystackWebhook(raw, { legacy: legacySig(raw + " ") })).status).toBe(401);
    const stale = Math.floor(Date.now() / 1000) - 600;
    expect((await billing.handlePaystackWebhook(raw, { modern: modernSig(raw, stale) })).status).toBe(401);
    expect(await db.$count(webhookEvents)).toBe(before);
  });

  it("accepts both the current and the legacy signature, via the HTTP route too", async () => {
    const raw = JSON.stringify({ event: "ping.test", data: { n: Date.now() } });
    const res = await webhookRoute(new NextRequest("http://x/api/webhooks/paystack", { method: "POST", body: raw, headers: { "paystack-signature": modernSig(raw) } }));
    expect(res.status).toBe(200);
    const raw2 = JSON.stringify({ event: "ping.test", data: { n: Date.now() + 1 } });
    const res2 = await webhookRoute(new NextRequest("http://x/api/webhooks/paystack", { method: "POST", body: raw2, headers: { "x-paystack-signature": legacySig(raw2) } }));
    expect(res2.status).toBe(200);
    const bad = await webhookRoute(new NextRequest("http://x/api/webhooks/paystack", { method: "POST", body: raw2 }));
    expect(bad.status).toBe(401);
  });
});

describe("30-day pass (bank transfer / USSD)", () => {
  it("grants nothing from the redirect; grants once from the signed webhook; replays are no-ops", async () => {
    const s = await newStudent();
    const url = await billing.startCheckout(s, { tier: "PLUS", kind: "pass" });
    expect(url).toMatch(/^https:\/\/checkout/);
    expect(calls.initialize.mock.calls[0][0]).toMatchObject({ amount: 500000, channels: ["bank_transfer", "ussd", "bank"] });
    expect(calls.initialize.mock.calls[0][0].plan).toBeUndefined();
    const pay = (await lastPayment(s.id))!;
    expect(pay.status).toBe("PENDING");

    // Browser comes back, but Paystack says it's still processing (bank transfer)
    calls.verify.mockResolvedValue({ ...charge({ reference: pay.reference, amount: 500000, email: s.email, channel: "bank_transfer" }), status: "pending" } as never);
    expect(await billing.confirmFromCallback(s, pay.reference)).toBe("pending");
    expect(await getUserTier(s.id)).toBe("FREE");

    const data = charge({ reference: pay.reference, amount: 500000, email: s.email, channel: "bank_transfer", reusable: false });
    expect(await send("charge.success", data)).toEqual({ status: 200, result: "applied:pass" });
    expect(await getUserTier(s.id)).toBe("PLUS");
    const p = await db.query.passes.findFirst({ where: eq(passes.userId, s.id) });
    expect(Math.round((p!.endsAt.getTime() - p!.startsAt.getTime()) / 86_400_000)).toBe(30);
    expect((await lastPayment(s.id))).toMatchObject({ status: "SUCCESS", channel: "bank_transfer" });
    expect((await lastPayment(s.id))?.receiptNumber).toMatch(/^JR-\d{6}-[0-9A-F]{6}$/);

    // Exact replay, a re-signed copy, and the callback all change nothing
    expect((await send("charge.success", data)).result).toBe("duplicate_delivery");
    expect((await send("charge.success", data, "modern")).result).toBe("duplicate_delivery");
    expect((await send("charge.success", { ...data, id: 999 })).result).toBe("duplicate");
    calls.verify.mockResolvedValue(data as never);
    expect(await billing.confirmFromCallback(s, pay.reference)).toBe("success");
    expect(await db.$count(passes, eq(passes.userId, s.id))).toBe(1);
  });

  it("a second pass stacks after the first", async () => {
    const s = await newStudent();
    for (let i = 0; i < 2; i++) {
      await billing.startCheckout(s, { tier: "PLUS", kind: "pass" });
      const pay = (await lastPayment(s.id))!;
      await send("charge.success", charge({ reference: pay.reference, amount: 500000, email: s.email, channel: "ussd" }));
    }
    const rows = await db.query.passes.findMany({ where: eq(passes.userId, s.id), orderBy: (p, { asc }) => asc(p.startsAt) });
    expect(rows).toHaveLength(2);
    expect(rows[1].startsAt.getTime()).toBe(rows[0].endsAt.getTime());
  });

  it("rejects a payment whose amount or currency doesn't match", async () => {
    const s = await newStudent();
    await billing.startCheckout(s, { tier: "PRO", kind: "pass" });
    const pay = (await lastPayment(s.id))!;
    expect((await send("charge.success", charge({ reference: pay.reference, amount: 100, email: s.email }))).result).toBe("rejected:amount_mismatch");
    expect(await getUserTier(s.id)).toBe("FREE");
    expect((await lastPayment(s.id))?.status).toBe("FAILED");
    // and a later "correct" event for that reference can't revive it
    expect((await send("charge.success", { ...charge({ reference: pay.reference, amount: 900000, email: s.email }), id: 2 })).result).toBe("ignored:FAILED");
    expect(await getUserTier(s.id)).toBe("FREE");
  });

  it("refunds end the pass", async () => {
    const s = await newStudent();
    await billing.startCheckout(s, { tier: "PLUS", kind: "pass" });
    const pay = (await lastPayment(s.id))!;
    await send("charge.success", charge({ reference: pay.reference, amount: 500000, email: s.email }));
    expect(await getUserTier(s.id)).toBe("PLUS");
    expect((await send("refund.processed", { transaction_reference: pay.reference, status: "processed" })).result).toBe("applied");
    expect(await getUserTier(s.id)).toBe("FREE");
  });

  it("concurrent confirmations (webhook + callback) apply once", async () => {
    const s = await newStudent();
    await billing.startCheckout(s, { tier: "PLUS", kind: "pass" });
    const pay = (await lastPayment(s.id))!;
    const data = charge({ reference: pay.reference, amount: 500000, email: s.email });
    calls.verify.mockResolvedValue(data as never);
    await Promise.all([
      send("charge.success", data),
      send("charge.success", { ...data, id: 5 }),
      billing.confirmFromCallback(s, pay.reference),
    ]);
    expect(await db.$count(passes, eq(passes.userId, s.id))).toBe(1);
  });

  it("a student can't confirm someone else's payment", async () => {
    const a = await newStudent();
    const b = await newStudent();
    await billing.startCheckout(a, { tier: "PLUS", kind: "pass" });
    await expectUserError(billing.confirmFromCallback(b, (await lastPayment(a.id))!.reference), "not_found");
  });

  it("unknown references without a plan are acknowledged and ignored", async () => {
    expect((await send("charge.success", charge({ reference: "someone_elses_ref", amount: 100, email: "x@y.z" }))).result).toBe("ignored:unknown_reference");
  });
});

describe("monthly subscriptions", () => {
  async function subscribe(s: Actor & { email: string }, tier: "PLUS" | "PRO", order: "charge-first" | "create-first" = "charge-first") {
    await billing.startCheckout(s, { tier, kind: "subscription" });
    const pay = (await lastPayment(s.id))!;
    const plan = tier === "PLUS" ? "PLN_plus" : "PLN_pro";
    const amount = tier === "PLUS" ? 500000 : 900000;
    const subCode = `SUB_${s.email.split("@")[0]}_${tier}`;
    const create = () => send("subscription.create", {
      subscription_code: subCode, email_token: `tok_${subCode}`, status: "active",
      next_payment_date: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      plan: { plan_code: plan }, customer: { email: s.email, customer_code: `CUS_${s.email.split("@")[0]}` },
    });
    const chargeIt = () => send("charge.success", charge({ reference: pay.reference, amount, email: s.email, plan }));
    if (order === "charge-first") { await chargeIt(); await create(); } else { await create(); await chargeIt(); }
    return subCode;
  }

  it("subscribes by card, in either webhook order, with one row per plan", async () => {
    const a = await newStudent();
    await subscribe(a, "PLUS", "charge-first");
    expect(calls.initialize.mock.calls[0][0]).toMatchObject({ plan: "PLN_plus", channels: ["card"] });
    const b = await newStudent();
    await subscribe(b, "PLUS", "create-first");
    for (const s of [a, b]) {
      const rows = await subsOf(s.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: "ACTIVE", paystackSubCode: expect.stringMatching(/^SUB_/), paystackEmailToken: expect.stringMatching(/^tok_/) });
      expect(await getUserTier(s.id)).toBe("PLUS");
    }
  });

  it("won't start a duplicate or lower subscription", async () => {
    const s = await newStudent();
    await subscribe(s, "PRO");
    await expectUserError(billing.startCheckout(s, { tier: "PRO", kind: "subscription" }), "conflict");
    await expectUserError(billing.startCheckout(s, { tier: "PLUS", kind: "subscription" }), "conflict", /Switch at the end/);
  });

  it("renewals extend the period and add a receipt; failed renewals keep access until the period ends", async () => {
    const s = await newStudent();
    const code = await subscribe(s, "PLUS");
    const before = (await subsOf(s.id))[0].currentPeriodEnd;
    const renewalAt = new Date(before.getTime() + 60_000);
    expect((await send("charge.success", charge({ reference: `T_renew_${s.id}`, amount: 500000, email: s.email, plan: "PLN_plus", paidAt: renewalAt }))).result).toBe("applied:renewal");
    const after = (await subsOf(s.id))[0];
    expect(after.currentPeriodEnd.getTime()).toBeGreaterThan(before.getTime() + 27 * 86_400_000);
    expect(await db.$count(payments, and(eq(payments.userId, s.id), eq(payments.status, "SUCCESS")))).toBe(2);

    await send("invoice.payment_failed", { subscription: { subscription_code: code } });
    expect((await subsOf(s.id))[0].status).toBe("ATTENTION");
    expect(await getUserTier(s.id)).toBe("PLUS");
  });

  it("cancelling keeps access to the end of the period, then locks", async () => {
    const s = await newStudent();
    const code = await subscribe(s, "PLUS");
    await billing.cancelSubscription(s);
    expect(calls.disable).toHaveBeenCalledWith(code, `tok_${code}`);
    expect((await subsOf(s.id))[0]).toMatchObject({ status: "NON_RENEWING", cancelAtPeriodEnd: true });
    expect(await getUserTier(s.id)).toBe("PLUS");
    await send("subscription.not_renew", { subscription_code: code });
    await send("subscription.disable", { subscription_code: code, status: "cancelled" });
    expect(await getUserTier(s.id)).toBe("PLUS"); // still paid up

    // Period ends
    await db.update(subscriptions).set({ currentPeriodEnd: new Date(Date.now() - 1000) }).where(eq(subscriptions.userId, s.id));
    expect(await getUserTier(s.id)).toBe("FREE");
    await send("subscription.disable", { subscription_code: code, status: "complete", n: 2 });
    expect((await subsOf(s.id))[0].status).toBe("EXPIRED");
  });

  it("resuming undoes a cancellation", async () => {
    const s = await newStudent();
    const code = await subscribe(s, "PLUS");
    await billing.cancelSubscription(s);
    await billing.resumeSubscription(s);
    expect(calls.enable).toHaveBeenCalledWith(code, `tok_${code}`);
    expect((await subsOf(s.id))[0]).toMatchObject({ status: "ACTIVE", cancelAtPeriodEnd: false });
  });

  it("upgrade Plus → Pro: Pro starts now, Plus is cancelled and stopped at Paystack", async () => {
    const s = await newStudent();
    const plusCode = await subscribe(s, "PLUS");
    await subscribe(s, "PRO");
    const rows = await subsOf(s.id);
    expect(rows.find((r) => r.plan.tier === "PLUS")?.status).toBe("CANCELLED");
    expect(rows.find((r) => r.plan.tier === "PRO")?.status).toBe("ACTIVE");
    expect(calls.disable).toHaveBeenCalledWith(plusCode, `tok_${plusCode}`);
    expect(await getUserTier(s.id)).toBe("PRO");
  });

  it("downgrade Pro → Plus happens at the end of the period, on the saved card", async () => {
    const s = await newStudent();
    const proCode = await subscribe(s, "PRO");
    const pro = (await subsOf(s.id))[0];
    calls.create.mockResolvedValue({ subscription_code: "SUB_sched_plus", email_token: "tok_sched", status: "active", next_payment_date: pro.currentPeriodEnd.toISOString(), plan: { plan_code: "PLN_plus" }, customer: { email: s.email, customer_code: "CUS_x" } });
    await billing.scheduleDowngrade(s, "PLUS");
    expect(calls.create).toHaveBeenCalledWith({
      customer: pro.paystackCustomerCode, plan: "PLN_plus", authorization: pro.paystackAuthorizationCode, start_date: pro.currentPeriodEnd.toISOString(),
    });
    expect(calls.disable).toHaveBeenCalledWith(proCode, `tok_${proCode}`);
    expect(await getUserTier(s.id)).toBe("PRO"); // nothing changes yet

    // Paystack tells us about the scheduled subscription now: ignored until it charges
    expect((await send("subscription.create", { subscription_code: "SUB_sched_plus", email_token: "tok_sched", plan: { plan_code: "PLN_plus" }, customer: { email: s.email, customer_code: "CUS_x" } })).result).toBe("ignored:scheduled");
    expect(await getUserTier(s.id)).toBe("PRO");

    // Period end: Pro lapses, Plus charges
    await db.update(subscriptions).set({ currentPeriodEnd: new Date(Date.now() - 1000) }).where(eq(subscriptions.id, pro.id));
    expect((await send("charge.success", charge({ reference: `T_sched_${s.id}`, amount: 500000, email: s.email, plan: "PLN_plus" }))).result).toBe("applied:renewal");
    const plus = (await subsOf(s.id)).find((r) => r.plan.tier === "PLUS");
    expect(plus).toMatchObject({ status: "ACTIVE", paystackSubCode: "SUB_sched_plus", paystackEmailToken: "tok_sched" });
    expect((await subsOf(s.id)).find((r) => r.id === pro.id)?.pendingPlanId).toBeNull();
    expect(await getUserTier(s.id)).toBe("PLUS");
  });

  it("price changes keep existing subscribers renewing on their old Paystack plan", async () => {
    const s = await newStudent();
    await subscribe(s, "PLUS");
    const adminA = await actor("admin");
    const plus = (await db.query.plans.findFirst({ where: eq(plans.tier, "PLUS") }))!;
    await expectUserError(updatePlan(s, plus.id, {}), "forbidden");
    const r = await updatePlan(adminA, plus.id, { name: "Plus", description: "x", price: "6000", passPrice: "6000", active: "on" });
    expect(r.needsSync).toBe(true);
    const after = (await db.query.plans.findFirst({ where: eq(plans.id, plus.id) }))!;
    expect(after).toMatchObject({ priceKobo: 600000, paystackPlanCode: null });
    expect(after.previousPaystackPlanCodes).toContain("PLN_plus");
    await expectUserError(billing.startCheckout(await newStudent(), { tier: "PLUS", kind: "subscription" }), "invalid", /isn't set up/);
    // The old code still renews
    expect((await send("charge.success", charge({ reference: `T_old_${s.id}`, amount: 500000, email: s.email, plan: "PLN_plus" }))).result).toBe("applied:renewal");
    await db.update(plans).set({ priceKobo: 500000, passPriceKobo: 500000, paystackPlanCode: "PLN_plus", previousPaystackPlanCodes: [] }).where(eq(plans.id, plus.id));
  });

  it("only students can check out", async () => {
    await expectUserError(billing.startCheckout(await actor("ferrow"), { tier: "PLUS", kind: "pass" }), "forbidden");
    await expectUserError(billing.startCheckout(await actor("admin"), { tier: "PLUS", kind: "pass" }), "forbidden");
  });
});

describe("helpers", () => {
  it("adds calendar months safely", () => {
    expect(billing.addOneMonth(new Date("2027-01-31T10:00:00Z")).toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(billing.addOneMonth(new Date("2026-12-14T10:00:00Z")).toISOString()).toBe("2027-01-14T10:00:00.000Z");
  });
});

afterAll(async () => {
  await db.$client.end();
});
