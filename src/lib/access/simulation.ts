import { TIER_RANK, type TierName } from "@/lib/auth/roles";

/**
 * THE content-locking rules, as one pure function. Every page, action and
 * file route that touches simulation content asks this, on the server.
 *
 *  - Completed simulations stay open forever (progress and certificates are kept).
 *  - Unfinished paid content locks when the student's tier drops below what's needed.
 *  - A tier INCREASE never locks out someone already enrolled: an enrolment needs
 *    the lower of the simulation's tier now and its tier when they enrolled.
 *  - During early access only Pro students can start a new simulation.
 *  - Archived simulations accept no new students; enrolled students can carry on.
 */
export type SimForAccess = {
  status: string;
  requiredTier: TierName;
  earlyAccessUntil: Date | null;
};

export type EnrollmentForAccess = { tierAtEnrollment: TierName; completedAt: Date | null } | null;

export type Access = {
  /** Can see the overview and module titles (the "preview"). */
  canPreview: boolean;
  /** Can start it now (no enrolment yet). */
  canEnroll: boolean;
  /** Can open modules, resources and submit work. */
  canWork: boolean;
  /** Finished: can open everything, read-only. */
  completed: boolean;
  /** Tier this person needs to work on it. */
  neededTier: TierName;
  reason: "ok" | "completed" | "locked_tier" | "early_access" | "unavailable";
};

const minTier = (a: TierName, b: TierName) => (TIER_RANK[a] <= TIER_RANK[b] ? a : b);
const atLeast = (have: TierName, need: TierName) => TIER_RANK[have] >= TIER_RANK[need];

export function decideAccess(
  sim: SimForAccess,
  userTier: TierName | null, // null = signed out / not a student
  enrollment: EnrollmentForAccess,
  now = new Date(),
): Access {
  const published = sim.status === "PUBLISHED";
  const archived = sim.status === "ARCHIVED";
  const deny = (reason: Access["reason"], neededTier: TierName, canPreview: boolean): Access => ({
    canPreview, canEnroll: false, canWork: false, completed: false, neededTier, reason,
  });

  if (!published && !(archived && enrollment)) return deny("unavailable", sim.requiredTier, false);

  if (enrollment?.completedAt) {
    return { canPreview: true, canEnroll: false, canWork: true, completed: true, neededTier: "FREE", reason: "completed" };
  }

  if (enrollment) {
    const needed = minTier(sim.requiredTier, enrollment.tierAtEnrollment);
    if (userTier && atLeast(userTier, needed)) {
      return { canPreview: true, canEnroll: false, canWork: true, completed: false, neededTier: needed, reason: "ok" };
    }
    return deny("locked_tier", needed, true);
  }

  // Not enrolled yet.
  if (archived) return deny("unavailable", sim.requiredTier, false);
  const inEarlyAccess = sim.earlyAccessUntil !== null && sim.earlyAccessUntil > now;
  if (inEarlyAccess && userTier !== "PRO") return deny("early_access", "PRO", true);
  if (!userTier || !atLeast(userTier, sim.requiredTier)) return deny("locked_tier", sim.requiredTier, true);
  return { canPreview: true, canEnroll: true, canWork: false, completed: false, neededTier: sim.requiredTier, reason: "ok" };
}
