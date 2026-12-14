import "server-only";
import { cache } from "react";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { passes, plans, subscriptions } from "@/db/schema";
import { effectiveTier } from "./tier";

export const getUserTier = cache(async (userId: string) => {
  const now = new Date();
  const [subs, userPasses] = await Promise.all([
    db
      .select({ status: subscriptions.status, currentPeriodEnd: subscriptions.currentPeriodEnd, tier: plans.tier })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .where(and(eq(subscriptions.userId, userId), gt(subscriptions.currentPeriodEnd, now))),
    db
      .select({ startsAt: passes.startsAt, endsAt: passes.endsAt, tier: plans.tier })
      .from(passes)
      .innerJoin(plans, eq(plans.id, passes.planId))
      .where(and(eq(passes.userId, userId), gt(passes.endsAt, now))),
  ]);
  return effectiveTier(
    subs.map((s) => ({ ...s, plan: { tier: s.tier } })),
    userPasses.map((p) => ({ ...p, plan: { tier: p.tier } })),
    now,
  );
});
