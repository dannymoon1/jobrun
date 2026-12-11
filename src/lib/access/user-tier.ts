import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { effectiveTier } from "./tier";

export const getUserTier = cache(async (userId: string) => {
  const now = new Date();
  const [subs, passes] = await Promise.all([
    db.subscription.findMany({
      where: { userId, currentPeriodEnd: { gt: now } },
      select: { status: true, currentPeriodEnd: true, plan: { select: { tier: true } } },
    }),
    db.pass.findMany({
      where: { userId, endsAt: { gt: now } },
      select: { startsAt: true, endsAt: true, plan: { select: { tier: true } } },
    }),
  ]);
  return effectiveTier(subs, passes, now);
});
