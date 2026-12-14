import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { planFeatures, plans, type Tier } from "@/db/schema";

/** Feature values for a tier, read from the admin-editable plan tables. */
export const getPlanFeatures = cache(async (tier: Tier): Promise<Record<string, string>> => {
  const rows = await db
    .select({ key: planFeatures.key, value: planFeatures.value })
    .from(planFeatures)
    .innerJoin(plans, eq(plans.id, planFeatures.planId))
    .where(eq(plans.tier, tier));
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
});

/** "false", "none" or missing = off. Anything else = on. */
export const featureOn = (value: string | undefined) => Boolean(value) && value !== "false" && value !== "none";
