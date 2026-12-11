import { TIER_RANK, type TierName } from "@/lib/auth/roles";

/** Statuses that still grant access until currentPeriodEnd. */
const LIVE_SUB_STATUSES = new Set(["ACTIVE", "NON_RENEWING", "ATTENTION"]);

export type SubLike = { status: string; currentPeriodEnd: Date; plan: { tier: TierName } };
export type PassLike = { startsAt: Date; endsAt: Date; plan: { tier: TierName } };

/**
 * A user's tier right now = highest tier among live subscriptions and passes.
 * Pure function: callers load the rows; tests pass fixtures.
 */
export function effectiveTier(subs: SubLike[], passes: PassLike[], now = new Date()): TierName {
  let best: TierName = "FREE";
  const consider = (t: TierName) => {
    if (TIER_RANK[t] > TIER_RANK[best]) best = t;
  };
  for (const s of subs) if (LIVE_SUB_STATUSES.has(s.status) && s.currentPeriodEnd > now) consider(s.plan.tier);
  for (const p of passes) if (p.startsAt <= now && p.endsAt > now) consider(p.plan.tier);
  return best;
}

export const tierAtLeast = (have: TierName, need: TierName) => TIER_RANK[have] >= TIER_RANK[need];
