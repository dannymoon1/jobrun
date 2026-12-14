import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { companies, simulations, tierChangeLogs } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { tierLabel } from "@/lib/format";
import { assertAdmin } from "./guards";
import { notify } from "./notify";
import { loadSimulationTree, readinessProblems } from "./simulations";

const DAY = 24 * 60 * 60 * 1000;
const tierEnum = z.enum(["FREE", "PLUS", "PRO"]);
const note = (min: number, msg: string) => z.string().trim().min(min, msg).max(1000);

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  return r.data;
}

// ───────────────────────────── companies ─────────────────────────────

export async function decideCompany(admin: Actor, companyId: string, raw: unknown) {
  assertAdmin(admin);
  const v = parse(
    z.discriminatedUnion("decision", [
      z.object({ decision: z.literal("verify"), note: z.string().trim().max(1000).optional() }),
      z.object({ decision: z.literal("reject"), note: note(5, "Tell the company why, so they can fix it.") }),
    ]),
    raw,
  );
  const company = await db.query.companies.findFirst({ where: eq(companies.id, companyId) });
  if (!company) throw new UserError("Company not found.", "not_found");
  if (v.decision === "verify" && !company.cacNumber) throw new UserError("This company hasn't given a CAC number.");

  await db.transaction(async (tx) => {
    await tx
      .update(companies)
      .set(
        v.decision === "verify"
          ? { verificationStatus: "VERIFIED", verifiedAt: new Date(), verifiedById: admin.id, verificationNote: v.note || null }
          : { verificationStatus: "REJECTED", verifiedAt: null, verifiedById: null, verificationNote: v.note },
      )
      .where(eq(companies.id, companyId));
    await audit(tx, {
      actorId: admin.id,
      action: v.decision === "verify" ? "company.verified" : "company.rejected",
      targetType: "Company",
      targetId: companyId,
      data: { note: v.note ?? null, previous: company.verificationStatus },
    });
  });

  if (v.decision === "verify") await notify.companyVerified(companyId, company.name);
  else await notify.companyRejected(companyId, company.name, v.note);
}

// ───────────────────────────── simulations ─────────────────────────────

export const approveSchema = z
  .object({
    tier: tierEnum,
    reason: z.string().trim().max(500).optional().default(""),
    earlyAccessDays: z.coerce.number().int().min(0).max(60).default(14),
  });

/**
 * Approve and publish. The admin's tier is final; any change from the
 * company's proposal needs a reason, and every decision is logged.
 */
export async function approveSimulation(admin: Actor, simulationId: string, raw: unknown) {
  assertAdmin(admin);
  const v = parse(approveSchema, raw);
  const tree = await loadSimulationTree(simulationId);
  if (!tree) throw new UserError("Simulation not found.", "not_found");
  if (tree.status !== "SUBMITTED") throw new UserError("Only simulations in review can be approved.", "conflict");
  if (tree.company.verificationStatus !== "VERIFIED") {
    throw new UserError("The company isn't verified. Verify the company first.", "conflict");
  }
  const problems = readinessProblems(tree);
  if (problems.length) throw new UserError(`This simulation isn't complete: ${problems[0]}`);

  const overridden = v.tier !== tree.proposedTier;
  if (overridden && v.reason.length < 5) {
    throw new UserError("You changed the proposed tier. Add a short reason (the company will see it).");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(simulations)
      .set({
        status: "PUBLISHED",
        requiredTier: v.tier,
        approvedAt: now,
        publishedAt: tree.publishedAt ?? now,
        earlyAccessUntil: v.earlyAccessDays > 0 ? new Date(now.getTime() + v.earlyAccessDays * DAY) : null,
        reviewNote: null,
      })
      .where(and(eq(simulations.id, simulationId), eq(simulations.status, "SUBMITTED")))
      .returning({ id: simulations.id });
    if (!updated.length) throw new UserError("Someone else already decided on this simulation.", "conflict");

    await tx.insert(tierChangeLogs).values({
      simulationId,
      fromTier: tree.proposedTier,
      toTier: v.tier,
      changedById: admin.id,
      reason: v.reason || (overridden ? null : "Approved as proposed"),
    });
    await audit(tx, {
      actorId: admin.id,
      action: overridden ? "simulation.approved_with_tier_override" : "simulation.approved",
      targetType: "Simulation",
      targetId: simulationId,
      data: { proposedTier: tree.proposedTier, tier: v.tier, reason: v.reason || null, earlyAccessDays: v.earlyAccessDays },
    });
  });

  await notify.simulationPublished(tree.companyId, tree.title, tierLabel[v.tier], overridden, v.reason);
}

export async function requestChanges(admin: Actor, simulationId: string, raw: unknown) {
  assertAdmin(admin);
  const v = parse(z.object({ note: note(10, "Explain what needs to change (at least 10 characters).") }), raw);
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, simulationId) });
  if (!sim) throw new UserError("Simulation not found.", "not_found");

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(simulations)
      .set({ status: "CHANGES_REQUESTED", reviewNote: v.note })
      .where(and(eq(simulations.id, simulationId), eq(simulations.status, "SUBMITTED")))
      .returning({ id: simulations.id });
    if (!updated.length) throw new UserError("Only simulations in review can be sent back.", "conflict");
    await audit(tx, {
      actorId: admin.id,
      action: "simulation.changes_requested",
      targetType: "Simulation",
      targetId: simulationId,
      data: { note: v.note },
    });
  });
  await notify.changesRequested(sim.companyId, sim.title, sim.id, v.note);
}

/**
 * Change the tier of a live simulation. Students already enrolled keep access
 * (their enrolment records the tier they joined at); only new enrolments are affected.
 */
export async function changeTier(admin: Actor, simulationId: string, raw: unknown) {
  assertAdmin(admin);
  const v = parse(z.object({ tier: tierEnum, reason: note(5, "Add a reason for the change.") }), raw);
  const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, simulationId) });
  if (!sim) throw new UserError("Simulation not found.", "not_found");
  if (!["PUBLISHED", "ARCHIVED"].includes(sim.status)) throw new UserError("Use the review form for simulations that aren't live yet.", "conflict");
  if (sim.requiredTier === v.tier) throw new UserError(`It's already ${tierLabel[v.tier]}.`);

  await db.transaction(async (tx) => {
    await tx.update(simulations).set({ requiredTier: v.tier }).where(eq(simulations.id, simulationId));
    await tx.insert(tierChangeLogs).values({
      simulationId,
      fromTier: sim.requiredTier,
      toTier: v.tier,
      changedById: admin.id,
      reason: v.reason,
    });
    await audit(tx, {
      actorId: admin.id,
      action: "simulation.tier_changed",
      targetType: "Simulation",
      targetId: simulationId,
      data: { from: sim.requiredTier, to: v.tier, reason: v.reason },
    });
  });
}

export async function setArchived(admin: Actor, simulationId: string, archived: boolean) {
  assertAdmin(admin);
  const from = archived ? "PUBLISHED" : "ARCHIVED";
  const to = archived ? "ARCHIVED" : "PUBLISHED";
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(simulations)
      .set({ status: to })
      .where(and(eq(simulations.id, simulationId), inArray(simulations.status, [from])))
      .returning({ id: simulations.id });
    if (!updated.length) throw new UserError(archived ? "Only live simulations can be archived." : "Only archived simulations can be restored.", "conflict");
    await audit(tx, {
      actorId: admin.id,
      action: archived ? "simulation.archived" : "simulation.restored",
      targetType: "Simulation",
      targetId: simulationId,
    });
  });
}
