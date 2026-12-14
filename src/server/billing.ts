import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { passes, payments, plans, subscriptions, users, webhookEvents, type Tier } from "@/db/schema";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { TIER_RANK } from "@/lib/auth/roles";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { paystack, PaystackError, verifyWebhookSignature, type PaystackTransaction } from "@/lib/paystack";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Billing. Rules:
 *  - Access is granted only from data Paystack confirms: a signed webhook, or a
 *    server-to-server verify call. Never from the browser redirect alone.
 *  - Every handler is idempotent: payments move PENDING → SUCCESS once, webhook
 *    bodies are de-duplicated, and subscription rows are upserted per user+plan.
 *  - Amount and currency are checked against what we asked for.
 *  - Ending a subscription never takes away time already paid for.
 */

const DAY = 86_400_000;
export const PASS_DAYS = 30;
const LIVE = ["ACTIVE", "NON_RENEWING", "ATTENTION"] as const;

export function addOneMonth(d: Date) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCMonth(r.getUTCMonth() + 1);
  if (r.getUTCDate() < day) r.setUTCDate(0); // 31 Jan → 28/29 Feb
  return r;
}

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";
const newReference = () => `jr_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;
const receiptNumber = (d: Date) =>
  `JR-${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}-${randomBytes(3).toString("hex").toUpperCase()}`;

async function lockUser(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"billing:" + userId}))`);
}

export async function liveSubscriptions(userId: string, tx: Tx | typeof db = db) {
  return tx.query.subscriptions.findMany({
    where: and(eq(subscriptions.userId, userId), inArray(subscriptions.status, [...LIVE]), gt(subscriptions.currentPeriodEnd, new Date())),
    with: { plan: true },
    orderBy: desc(subscriptions.currentPeriodEnd),
  });
}

// ───────────────────────────── checkout ─────────────────────────────

export async function startCheckout(actor: Actor, input: { tier: string; kind: string }) {
  if (actor.role !== "STUDENT") throw new UserError("Plans are for student accounts.", "forbidden");
  const tier = (["PLUS", "PRO"] as const).find((t) => t === input.tier);
  const kind = input.kind === "pass" ? "pass" : input.kind === "subscription" ? "subscription" : null;
  if (!tier || !kind) throw new UserError("Choose a plan.");
  const rl = await rateLimit(`checkout:${actor.id}`, 10, 10 * 60);
  if (!rl.ok) throw new UserError("Too many checkout attempts. Please wait a few minutes.");

  const [plan, user, live] = await Promise.all([
    db.query.plans.findFirst({ where: eq(plans.tier, tier) }),
    db.query.users.findFirst({ where: eq(users.id, actor.id), columns: { email: true } }),
    liveSubscriptions(actor.id),
  ]);
  if (!plan || !plan.active) throw new UserError("That plan isn't available right now.");

  let replacesSubscriptionId: string | null = null;
  let amount: number;
  if (kind === "subscription") {
    if (!plan.paystackPlanCode) throw new UserError("Monthly billing for this plan isn't set up yet. Try the 30-day pass, or contact support.");
    const same = live.find((s) => s.planId === plan.id);
    if (same) throw new UserError(`You already have ${plan.name}.`, "conflict");
    const higher = live.find((s) => TIER_RANK[s.plan.tier] > TIER_RANK[tier]);
    if (higher) throw new UserError(`You're on ${higher.plan.name}. To move to ${plan.name}, choose “Switch at the end of the period”.`, "conflict");
    // Upgrade: the lower subscription is cancelled once the new one is paid.
    replacesSubscriptionId = live.find((s) => TIER_RANK[s.plan.tier] < TIER_RANK[tier])?.id ?? null;
    amount = plan.priceKobo;
  } else {
    if (!plan.passPriceKobo) throw new UserError("A 30-day pass isn't available for this plan.");
    amount = plan.passPriceKobo;
  }

  const reference = newReference();
  const [payment] = await db
    .insert(payments)
    .values({
      userId: actor.id,
      reference,
      purpose: kind === "pass" ? "PASS" : "SUBSCRIPTION",
      planTier: tier,
      amountKobo: amount,
      status: "PENDING",
      replacesSubscriptionId,
    })
    .returning({ id: payments.id });

  try {
    const init = await paystack.initialize({
      email: user!.email,
      amount,
      reference,
      callback_url: `${appUrl()}/app/billing/callback`,
      ...(kind === "subscription"
        ? { plan: plan.paystackPlanCode!, channels: ["card"] }
        : { channels: ["bank_transfer", "ussd", "bank"] }),
      metadata: { paymentId: payment.id, userId: actor.id, purpose: kind, tier },
    });
    return init.authorization_url;
  } catch (e) {
    await db.update(payments).set({ status: "FAILED", raw: { error: String(e) } }).where(eq(payments.id, payment.id));
    if (e instanceof PaystackError) throw new UserError("We couldn't reach Paystack. Please try again in a moment.");
    throw e;
  }
}

// ───────────────────────────── applying confirmed events ─────────────────────────────

type PostCommit = () => Promise<void>;

async function upsertLiveSubscription(
  tx: Tx,
  userId: string,
  planId: string,
  patch: Partial<typeof subscriptions.$inferInsert> & { currentPeriodStart: Date; currentPeriodEnd: Date },
) {
  const existing = await tx.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.userId, userId),
      eq(subscriptions.planId, planId),
      inArray(subscriptions.status, [...LIVE]),
    ),
    orderBy: desc(subscriptions.currentPeriodEnd),
  });
  if (existing) {
    const [row] = await tx
      .update(subscriptions)
      .set({
        ...patch,
        // Never shorten a period we already granted.
        currentPeriodEnd: patch.currentPeriodEnd > existing.currentPeriodEnd ? patch.currentPeriodEnd : existing.currentPeriodEnd,
      })
      .where(eq(subscriptions.id, existing.id))
      .returning();
    return row;
  }
  const [row] = await tx.insert(subscriptions).values({ status: "ACTIVE", ...patch, userId, planId }).returning();
  return row;
}

/** Current or previous Paystack plan code → our plan (renewals keep old codes after a price change). */
function planByCode(tx: Tx, code: string) {
  return tx.query.plans.findFirst({
    where: or(eq(plans.paystackPlanCode, code), sql`${code} = any(${plans.previousPaystackPlanCodes})`),
  });
}

const planCodeOf = (p: PaystackTransaction["plan"]) => (typeof p === "string" ? p : p?.plan_code) || null;

/**
 * charge.success (from a webhook or a verify call). Handles first payments
 * we initialised (pass or subscription) and renewals Paystack charges itself.
 */
export async function applyChargeSuccess(tx: Tx, t: PaystackTransaction): Promise<{ result: string; postCommit: PostCommit[] }> {
  const post: PostCommit[] = [];
  if (t.status !== "success") return { result: "ignored:not_success", postCommit: post };
  const paidAt = t.paid_at ? new Date(t.paid_at) : new Date();

  const ours = await tx.query.payments.findFirst({ where: eq(payments.reference, t.reference) });

  if (ours) {
    if (!ours.userId) return { result: "ignored:no_user", postCommit: post };
    await lockUser(tx, ours.userId);
    // Re-read under the lock: a concurrent handler may have just applied it.
    const p = (await tx.query.payments.findFirst({ where: eq(payments.id, ours.id) }))!;
    if (p.status === "SUCCESS") return { result: "duplicate", postCommit: post };
    // FAILED is only recoverable when our own call to Paystack failed (it may still have gone through).
    const initFailed = p.status === "FAILED" && Boolean((p.raw as { error?: string } | null)?.error);
    if (p.status !== "PENDING" && !initFailed) return { result: `ignored:${p.status}`, postCommit: post };

    if (t.amount !== p.amountKobo || t.currency !== "NGN") {
      await tx.update(payments).set({ status: "FAILED", raw: t as never }).where(eq(payments.id, p.id));
      await audit(tx, { actorId: null, action: "payment.amount_mismatch", targetType: "Payment", targetId: p.id, data: { expected: p.amountKobo, got: t.amount, currency: t.currency } });
      return { result: "rejected:amount_mismatch", postCommit: post };
    }

    const plan = (await tx.query.plans.findFirst({ where: eq(plans.tier, p.planTier) }))!;
    let subscriptionId: string | null = null;

    if (p.purpose === "PASS") {
      // Stack after any pass of the same plan that's still running.
      const current = await tx.query.passes.findFirst({
        where: and(eq(passes.userId, p.userId!), eq(passes.planId, plan.id), gt(passes.endsAt, paidAt)),
        orderBy: desc(passes.endsAt),
      });
      const startsAt = current ? current.endsAt : paidAt;
      await tx.insert(passes).values({
        userId: p.userId!, planId: plan.id, startsAt, endsAt: new Date(startsAt.getTime() + PASS_DAYS * DAY), paymentId: p.id,
      });
    } else {
      const sub = await upsertLiveSubscription(tx, p.userId!, plan.id, {
        status: "ACTIVE",
        currentPeriodStart: paidAt,
        currentPeriodEnd: addOneMonth(paidAt),
        paystackCustomerCode: t.customer?.customer_code ?? null,
        paystackAuthorizationCode: t.authorization?.reusable ? t.authorization.authorization_code : null,
        cancelAtPeriodEnd: false,
      });
      subscriptionId = sub.id;

      // Upgrade: end the lower plan now (no refund, per policy) and stop it renewing at Paystack.
      if (p.replacesSubscriptionId) {
        const old = await tx.query.subscriptions.findFirst({ where: eq(subscriptions.id, p.replacesSubscriptionId) });
        if (old && old.userId === p.userId && (LIVE as readonly string[]).includes(old.status)) {
          await tx.update(subscriptions).set({ status: "CANCELLED", cancelAtPeriodEnd: true }).where(eq(subscriptions.id, old.id));
          if (old.paystackSubCode && old.paystackEmailToken) {
            const { paystackSubCode: code, paystackEmailToken: token } = old;
            post.push(() => paystack.disableSubscription(code, token).then(() => undefined));
          }
        }
      }
    }

    await tx
      .update(payments)
      .set({
        status: "SUCCESS", paidAt, channel: t.channel ?? null, receiptNumber: receiptNumber(paidAt), raw: t as never,
        subscriptionId: subscriptionId ?? p.subscriptionId,
      })
      .where(eq(payments.id, p.id));
    await audit(tx, { actorId: p.userId, action: `payment.${p.purpose.toLowerCase()}_paid`, targetType: "Payment", targetId: p.id, data: { tier: p.planTier, amount: p.amountKobo } });
    return { result: `applied:${p.purpose.toLowerCase()}`, postCommit: post };
  }

  // Not a reference we created: a renewal (or a scheduled downgrade starting).
  const code = planCodeOf(t.plan);
  if (!code) return { result: "ignored:unknown_reference", postCommit: post };
  const [plan, user] = await Promise.all([
    planByCode(tx, code),
    tx.query.users.findFirst({ where: eq(users.email, t.customer.email.toLowerCase()) }),
  ]);
  if (!plan || !user) return { result: "ignored:unknown_plan_or_customer", postCommit: post };
  await lockUser(tx, user.id);
  const dup = await tx.query.payments.findFirst({ where: eq(payments.reference, t.reference) });
  if (dup) return { result: "duplicate", postCommit: post };

  // If this plan was a scheduled downgrade, carry its Paystack codes over.
  const scheduler = await tx.query.subscriptions.findFirst({
    where: and(eq(subscriptions.userId, user.id), eq(subscriptions.pendingPlanId, plan.id)),
  });
  const sub = await upsertLiveSubscription(tx, user.id, plan.id, {
    status: "ACTIVE",
    currentPeriodStart: paidAt,
    currentPeriodEnd: addOneMonth(paidAt),
    paystackCustomerCode: t.customer.customer_code,
    ...(t.authorization?.reusable ? { paystackAuthorizationCode: t.authorization.authorization_code } : {}),
    ...(scheduler?.pendingSubCode ? { paystackSubCode: scheduler.pendingSubCode, paystackEmailToken: scheduler.pendingSubToken } : {}),
  });
  if (scheduler) {
    await tx.update(subscriptions).set({ pendingPlanId: null, pendingSubCode: null, pendingSubToken: null }).where(eq(subscriptions.id, scheduler.id));
  }
  const [pay] = await tx
    .insert(payments)
    .values({
      userId: user.id, subscriptionId: sub.id, reference: t.reference, purpose: "SUBSCRIPTION", planTier: plan.tier,
      amountKobo: t.amount, currency: t.currency, channel: t.channel ?? null, status: "SUCCESS", paidAt,
      receiptNumber: receiptNumber(paidAt), raw: t as never,
    })
    .onConflictDoNothing()
    .returning({ id: payments.id });
  if (pay) await audit(tx, { actorId: user.id, action: "payment.renewal_paid", targetType: "Payment", targetId: pay.id, data: { tier: plan.tier } });
  return { result: "applied:renewal", postCommit: post };
}

type SubEventData = {
  subscription_code: string;
  email_token?: string;
  status?: string;
  next_payment_date?: string | null;
  plan?: { plan_code: string };
  customer?: { email: string; customer_code: string };
};

export async function applySubscriptionCreate(tx: Tx, d: SubEventData) {
  if (!d.plan?.plan_code || !d.customer?.email) return "ignored:incomplete";
  const [plan, user] = await Promise.all([
    planByCode(tx, d.plan.plan_code),
    tx.query.users.findFirst({ where: eq(users.email, d.customer.email.toLowerCase()) }),
  ]);
  if (!plan || !user) return "ignored:unknown_plan_or_customer";
  await lockUser(tx, user.id);

  const known = await tx.query.subscriptions.findFirst({ where: eq(subscriptions.paystackSubCode, d.subscription_code) });
  if (known) return "duplicate";
  // A downgrade we scheduled ourselves: it starts later; the first charge creates the row.
  const scheduled = await tx.query.subscriptions.findFirst({ where: eq(subscriptions.pendingSubCode, d.subscription_code) });
  if (scheduled) return "ignored:scheduled";

  const unattached = await tx.query.subscriptions.findFirst({
    where: and(eq(subscriptions.userId, user.id), eq(subscriptions.planId, plan.id), inArray(subscriptions.status, [...LIVE]), isNull(subscriptions.paystackSubCode)),
    orderBy: desc(subscriptions.createdAt),
  });
  const next = d.next_payment_date ? new Date(d.next_payment_date) : null;
  if (unattached) {
    await tx
      .update(subscriptions)
      .set({ paystackSubCode: d.subscription_code, paystackEmailToken: d.email_token ?? null, paystackCustomerCode: d.customer.customer_code })
      .where(eq(subscriptions.id, unattached.id));
    return "attached";
  }
  // Arrived before charge.success: create the row now; the charge will extend it.
  const now = new Date();
  await tx.insert(subscriptions).values({
    userId: user.id, planId: plan.id, status: "ACTIVE",
    paystackSubCode: d.subscription_code, paystackEmailToken: d.email_token ?? null, paystackCustomerCode: d.customer.customer_code,
    currentPeriodStart: now, currentPeriodEnd: next && next > now ? next : addOneMonth(now),
  });
  return "created";
}

export async function applySubscriptionStatus(tx: Tx, event: "subscription.not_renew" | "subscription.disable" | "invoice.payment_failed", code: string) {
  const sub = await tx.query.subscriptions.findFirst({ where: eq(subscriptions.paystackSubCode, code) });
  if (!sub) return "ignored:unknown_subscription";
  await lockUser(tx, sub.userId);
  const now = new Date();
  if (event === "subscription.not_renew") {
    if (sub.status === "CANCELLED" || sub.status === "EXPIRED") return "noop";
    await tx.update(subscriptions).set({ status: "NON_RENEWING", cancelAtPeriodEnd: true }).where(eq(subscriptions.id, sub.id));
  } else if (event === "subscription.disable") {
    // Paid-for time is kept: only expire once the period is over.
    const status = sub.currentPeriodEnd > now && sub.status !== "CANCELLED" ? "NON_RENEWING" : sub.status === "CANCELLED" ? "CANCELLED" : "EXPIRED";
    await tx.update(subscriptions).set({ status, cancelAtPeriodEnd: true }).where(eq(subscriptions.id, sub.id));
  } else {
    if (sub.status === "ACTIVE") await tx.update(subscriptions).set({ status: "ATTENTION" }).where(eq(subscriptions.id, sub.id));
  }
  return "applied";
}

export async function applyRefund(tx: Tx, reference: string) {
  const p = await tx.query.payments.findFirst({ where: eq(payments.reference, reference) });
  if (!p || p.status === "REVERSED") return "noop";
  await tx.update(payments).set({ status: "REVERSED" }).where(eq(payments.id, p.id));
  if (p.purpose === "PASS") await tx.update(passes).set({ endsAt: new Date() }).where(eq(passes.paymentId, p.id));
  await audit(tx, { actorId: null, action: "payment.refunded", targetType: "Payment", targetId: p.id });
  return "applied";
}

// ───────────────────────────── webhook entry point ─────────────────────────────

export type WebhookOutcome = { status: number; result: string };

export async function handlePaystackWebhook(raw: string, headers: { modern?: string | null; legacy?: string | null }): Promise<WebhookOutcome> {
  if (!verifyWebhookSignature(raw, headers)) return { status: 401, result: "bad_signature" };
  let body: { event?: string; data?: Record<string, unknown> };
  try {
    body = JSON.parse(raw);
  } catch {
    return { status: 400, result: "bad_json" };
  }
  const event = String(body.event ?? "");
  const data = (body.data ?? {}) as Record<string, unknown>;
  const eventKey = createHash("sha256").update(raw).digest("hex");

  let post: PostCommit[] = [];
  let result: string;
  let eventId: string | null = null;
  try {
    result = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(webhookEvents)
        .values({ eventKey, type: event, payload: body as never })
        .onConflictDoNothing()
        .returning({ id: webhookEvents.id });
      if (!row) return "duplicate_delivery";
      eventId = row.id;

      let r: string;
      switch (event) {
        case "charge.success": {
          const out = await applyChargeSuccess(tx, data as unknown as PaystackTransaction);
          post = out.postCommit;
          r = out.result;
          break;
        }
        case "subscription.create":
          r = await applySubscriptionCreate(tx, data as unknown as SubEventData);
          break;
        case "subscription.not_renew":
        case "subscription.disable":
          r = await applySubscriptionStatus(tx, event, String(data.subscription_code ?? ""));
          break;
        case "invoice.payment_failed": {
          const sub = data.subscription as { subscription_code?: string } | undefined;
          r = await applySubscriptionStatus(tx, event, String(sub?.subscription_code ?? ""));
          break;
        }
        case "refund.processed":
          r = await applyRefund(tx, String(data.transaction_reference ?? (data.transaction as { reference?: string })?.reference ?? ""));
          break;
        default:
          r = "ignored:event";
      }
      await tx.update(webhookEvents).set({ processedAt: new Date() }).where(eq(webhookEvents.id, row.id));
      return r;
    });
  } catch (e) {
    console.error("[paystack] webhook processing failed", e);
    // Not recorded (rolled back), so Paystack's retry will be processed afresh.
    return { status: 500, result: "error" };
  }

  for (const fn of post) {
    try {
      await fn();
    } catch (e) {
      console.error("[paystack] post-commit action failed", e);
      if (eventId) await db.update(webhookEvents).set({ error: `post-commit: ${String(e)}` }).where(eq(webhookEvents.id, eventId));
    }
  }
  return { status: 200, result };
}

/**
 * The callback page asks Paystack directly (server to server) whether the
 * payment went through, so access can show up without waiting for the webhook.
 */
export async function confirmFromCallback(actor: Actor, reference: string) {
  const p = await db.query.payments.findFirst({ where: eq(payments.reference, reference) });
  if (!p || p.userId !== actor.id) throw new UserError("Payment not found.", "not_found");
  if (p.status === "SUCCESS") return "success" as const;
  let t: PaystackTransaction;
  try {
    t = await paystack.verify(reference);
  } catch {
    return "pending" as const;
  }
  if (t.reference !== reference) return "pending" as const;
  if (t.status === "success") {
    let post: PostCommit[] = [];
    await db.transaction(async (tx) => {
      post = (await applyChargeSuccess(tx, t)).postCommit;
    });
    for (const fn of post) await fn().catch((e) => console.error("[paystack] post-commit failed", e));
    const after = await db.query.payments.findFirst({ where: eq(payments.id, p.id), columns: { status: true } });
    return after?.status === "SUCCESS" ? ("success" as const) : ("failed" as const);
  }
  if (t.status === "failed" || t.status === "abandoned" || t.status === "reversed") return "failed" as const;
  return "pending" as const;
}

// ───────────────────────────── managing a subscription ─────────────────────────────

async function mainSubscription(actor: Actor) {
  if (actor.role !== "STUDENT") throw new UserError("Plans are for student accounts.", "forbidden");
  const live = await liveSubscriptions(actor.id);
  const sub = live.sort((a, b) => TIER_RANK[b.plan.tier] - TIER_RANK[a.plan.tier])[0];
  if (!sub) throw new UserError("You don't have a monthly plan.", "not_found");
  if (!sub.paystackSubCode || !sub.paystackEmailToken) {
    throw new UserError("Your subscription is still being set up with Paystack. Try again in a minute.", "conflict");
  }
  return sub as typeof sub & { paystackSubCode: string; paystackEmailToken: string };
}

/** Stop renewing. Access continues until the end of the paid period. */
export async function cancelSubscription(actor: Actor) {
  const sub = await mainSubscription(actor);
  if (sub.status === "NON_RENEWING" && !sub.pendingSubCode) throw new UserError("Your plan is already set to end.", "conflict");
  await paystack.disableSubscription(sub.paystackSubCode, sub.paystackEmailToken);
  if (sub.pendingSubCode && sub.pendingSubToken) {
    await paystack.disableSubscription(sub.pendingSubCode, sub.pendingSubToken).catch(() => {});
  }
  await db
    .update(subscriptions)
    .set({ status: "NON_RENEWING", cancelAtPeriodEnd: true, pendingPlanId: null, pendingSubCode: null, pendingSubToken: null })
    .where(eq(subscriptions.id, sub.id));
  await audit(db, { actorId: actor.id, action: "subscription.cancelled", targetType: "Subscription", targetId: sub.id });
}

/** Undo a cancellation or a scheduled downgrade before the period ends. */
export async function resumeSubscription(actor: Actor) {
  const sub = await mainSubscription(actor);
  if (sub.status !== "NON_RENEWING") throw new UserError("Your plan is already set to renew.", "conflict");
  await paystack.enableSubscription(sub.paystackSubCode, sub.paystackEmailToken);
  if (sub.pendingSubCode && sub.pendingSubToken) {
    await paystack.disableSubscription(sub.pendingSubCode, sub.pendingSubToken).catch(() => {});
  }
  await db
    .update(subscriptions)
    .set({ status: "ACTIVE", cancelAtPeriodEnd: false, pendingPlanId: null, pendingSubCode: null, pendingSubToken: null })
    .where(eq(subscriptions.id, sub.id));
  await audit(db, { actorId: actor.id, action: "subscription.resumed", targetType: "Subscription", targetId: sub.id });
}

/**
 * Downgrade at the end of the period: the current plan stops renewing, and a
 * subscription to the lower plan is created with Paystack to start on the
 * renewal date, charging the same card. Nothing changes until then.
 */
export async function scheduleDowngrade(actor: Actor, toTier: string) {
  const sub = await mainSubscription(actor);
  const target = await db.query.plans.findFirst({ where: eq(plans.tier, toTier as Tier) });
  if (!target || TIER_RANK[target.tier] >= TIER_RANK[sub.plan.tier]) throw new UserError("Choose a lower plan.");
  if (target.tier === "FREE") return cancelSubscription(actor);
  if (!target.paystackPlanCode) throw new UserError("Monthly billing for that plan isn't set up yet.");
  if (!sub.paystackCustomerCode || !sub.paystackAuthorizationCode) {
    throw new UserError("We can't schedule the switch with your saved card. Cancel instead, then subscribe to the new plan when this one ends.");
  }
  if (sub.pendingPlanId) throw new UserError("You already have a switch scheduled. Undo it first.", "conflict");

  const scheduled = await paystack.createSubscription({
    customer: sub.paystackCustomerCode,
    plan: target.paystackPlanCode,
    authorization: sub.paystackAuthorizationCode,
    start_date: sub.currentPeriodEnd.toISOString(),
  });
  try {
    await paystack.disableSubscription(sub.paystackSubCode, sub.paystackEmailToken);
  } catch (e) {
    await paystack.disableSubscription(scheduled.subscription_code, scheduled.email_token).catch(() => {});
    throw e;
  }
  await db
    .update(subscriptions)
    .set({
      status: "NON_RENEWING", cancelAtPeriodEnd: true,
      pendingPlanId: target.id, pendingSubCode: scheduled.subscription_code, pendingSubToken: scheduled.email_token,
    })
    .where(eq(subscriptions.id, sub.id));
  await audit(db, { actorId: actor.id, action: "subscription.downgrade_scheduled", targetType: "Subscription", targetId: sub.id, data: { to: target.tier, on: sub.currentPeriodEnd } });
}

export async function manageCardLink(actor: Actor) {
  const sub = await mainSubscription(actor);
  return (await paystack.manageLink(sub.paystackSubCode)).link;
}

// ───────────────────────────── reading ─────────────────────────────

export async function billingOverview(userId: string) {
  const [tier, live, userPasses, history, allPlans] = await Promise.all([
    getUserTier(userId),
    liveSubscriptions(userId),
    db.query.passes.findMany({ where: and(eq(passes.userId, userId), gt(passes.endsAt, new Date())), with: { plan: true }, orderBy: desc(passes.endsAt) }),
    db.query.payments.findMany({ where: and(eq(payments.userId, userId), inArray(payments.status, ["SUCCESS", "REVERSED"])), orderBy: desc(payments.paidAt), limit: 50 }),
    db.query.plans.findMany({ where: eq(plans.active, true), orderBy: (p, { asc }) => asc(p.sortOrder) }),
  ]);
  const pendingPlan = live.find((s) => s.pendingPlanId) ? allPlans.find((p) => p.id === live.find((s) => s.pendingPlanId)!.pendingPlanId) : null;
  return { tier, subscription: live.sort((a, b) => TIER_RANK[b.plan.tier] - TIER_RANK[a.plan.tier])[0] ?? null, passes: userPasses, history, plans: allPlans, pendingPlan };
}

export async function loadReceipt(actor: Actor, paymentId: string) {
  const p = await db.query.payments.findFirst({ where: eq(payments.id, paymentId), with: { user: { columns: { name: true, email: true } } } });
  if (!p || (p.userId !== actor.id && actor.role !== "ADMIN") || !["SUCCESS", "REVERSED"].includes(p.status)) {
    throw new UserError("Receipt not found.", "not_found");
  }
  return p;
}
