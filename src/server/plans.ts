import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { planFeatures, plans } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { paystack, PaystackError } from "@/lib/paystack";
import { assertAdmin } from "./guards";

/**
 * Admin-editable plans. Prices are entered in naira and stored in kobo.
 * Paystack fixes a plan's price, so a price change needs a new Paystack plan:
 * the old code is kept so existing subscribers keep renewing at their price.
 */

/** Values code understands for each feature key. Labels are free text. */
export const FEATURE_VALUES: Record<string, string[]> = {
  sims_free: ["true", "false"],
  sims_plus: ["true", "false"],
  sims_pro: ["true", "false"],
  certificates: ["true", "false"],
  apply_jobs: ["true", "false"],
  recruiter_visibility: ["true", "false"],
  portfolio: ["basic", "full", "custom_link"],
  downloads: ["true", "false"],
  skills_report: ["none", "basic", "detailed"],
  cv_builder: ["none", "standard", "extra_templates"],
  early_access: ["true", "false"],
  support: ["help_centre", "email", "priority_email"],
};

const naira = z.coerce.number().min(0).max(1_000_000).transform((n) => Math.round(n * 100));

export async function updatePlan(admin: Actor, planId: string, raw: Record<string, unknown>) {
  assertAdmin(admin);
  const v = z
    .object({
      name: z.string().trim().min(2).max(40),
      description: z.string().trim().max(200),
      price: naira,
      passPrice: z.union([z.literal(""), naira]),
      active: z.literal("on").optional(),
    })
    .safeParse(raw);
  if (!v.success) throw new UserError(v.error.issues[0].message);
  const plan = await db.query.plans.findFirst({ where: eq(plans.id, planId) });
  if (!plan) throw new UserError("Plan not found.", "not_found");
  if (plan.tier === "FREE" && v.data.price !== 0) throw new UserError("The Free plan must cost ₦0.");
  if (plan.tier !== "FREE" && v.data.price < 100_00) throw new UserError("Paid plans must cost at least ₦100.");
  if (plan.tier === "FREE" && !v.data.active) throw new UserError("The Free plan can't be switched off.");

  const priceChanged = v.data.price !== plan.priceKobo;
  const retire = priceChanged && plan.paystackPlanCode;
  await db.transaction(async (tx) => {
    await tx
      .update(plans)
      .set({
        name: v.data.name,
        description: v.data.description || null,
        priceKobo: v.data.price,
        passPriceKobo: v.data.passPrice === "" ? null : v.data.passPrice,
        active: Boolean(v.data.active),
        ...(retire
          ? { paystackPlanCode: null, previousPaystackPlanCodes: [...plan.previousPaystackPlanCodes, plan.paystackPlanCode!] }
          : {}),
      })
      .where(eq(plans.id, planId));
    await audit(tx, {
      actorId: admin.id, action: "plan.updated", targetType: "Plan", targetId: planId,
      data: { before: { price: plan.priceKobo, pass: plan.passPriceKobo, active: plan.active }, after: { price: v.data.price, pass: v.data.passPrice, active: Boolean(v.data.active) } },
    });
  });
  return { needsSync: Boolean(retire) || (plan.tier !== "FREE" && !plan.paystackPlanCode) };
}

/** Creates the Paystack plan for the current price and makes it the one new subscribers use. */
export async function syncPlanToPaystack(admin: Actor | null, planId: string) {
  if (admin) assertAdmin(admin);
  const plan = await db.query.plans.findFirst({ where: eq(plans.id, planId) });
  if (!plan) throw new UserError("Plan not found.", "not_found");
  if (plan.tier === "FREE") throw new UserError("The Free plan doesn't need Paystack.");
  let code: string;
  try {
    code = (await paystack.createPlan({ name: `JobRun ${plan.name} (₦${plan.priceKobo / 100}/month)`, amount: plan.priceKobo, interval: "monthly", currency: "NGN" })).plan_code;
  } catch (e) {
    if (e instanceof PaystackError) throw new UserError(`Paystack said: ${e.message}`);
    throw e;
  }
  const previous = plan.paystackPlanCode ? [...plan.previousPaystackPlanCodes, plan.paystackPlanCode] : plan.previousPaystackPlanCodes;
  await db.update(plans).set({ paystackPlanCode: code, previousPaystackPlanCodes: previous }).where(eq(plans.id, planId));
  await audit(db, { actorId: admin?.id ?? null, action: "plan.paystack_synced", targetType: "Plan", targetId: planId, data: { code } });
  return code;
}

export async function updateFeature(admin: Actor, featureId: string, raw: Record<string, unknown>) {
  assertAdmin(admin);
  const f = await db.query.planFeatures.findFirst({ where: eq(planFeatures.id, featureId) });
  if (!f) throw new UserError("Feature not found.", "not_found");
  const allowed = FEATURE_VALUES[f.key] ?? ["true", "false"];
  const v = z.object({ value: z.enum(allowed as [string, ...string[]]), label: z.string().trim().min(2).max(120) }).safeParse(raw);
  if (!v.success) throw new UserError(v.error.issues[0].message);
  await db.update(planFeatures).set(v.data).where(eq(planFeatures.id, featureId));
  await audit(db, { actorId: admin.id, action: "plan.feature_updated", targetType: "PlanFeature", targetId: featureId, data: { key: f.key, from: f.value, to: v.data.value } });
}
