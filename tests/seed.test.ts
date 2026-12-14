import { afterAll, describe, expect, it } from "vitest";
import { and, asc, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { companies, planFeatures, plans, simulations, users } from "@/db/schema";
import { getUserTier } from "@/lib/access/user-tier";

describe("seed data", () => {
  it("has 3 verified fictional companies (plus 1 awaiting verification)", async () => {
    expect(await db.$count(companies, eq(companies.verificationStatus, "VERIFIED"))).toBe(3);
    expect(await db.$count(companies, eq(companies.verificationStatus, "PENDING"))).toBe(1);
  });

  it("has 6 published simulations, two per tier, each with ordered modules and a task", async () => {
    const sims = await db.query.simulations.findMany({
      where: eq(simulations.status, "PUBLISHED"),
      with: { modules: { with: { task: true }, orderBy: (m, { asc }) => asc(m.order) } },
    });
    expect(sims).toHaveLength(6);
    for (const tier of ["FREE", "PLUS", "PRO"] as const) {
      expect(sims.filter((s) => s.requiredTier === tier)).toHaveLength(2);
    }
    for (const s of sims) {
      expect(s.modules.length).toBeGreaterThan(0);
      expect(s.modules.map((m) => m.order)).toEqual(s.modules.map((_, i) => i + 1));
      expect(s.modules.every((m) => m.task)).toBe(true);
    }
    const types = new Set(sims.flatMap((s) => s.modules.map((m) => m.task!.type)));
    expect(types).toEqual(new Set(["QUIZ", "WRITTEN", "FILE_UPLOAD", "LINK_CODE"]));
  });

  it("logs the admin's tier decision, including the override", async () => {
    const sim = await db.query.simulations.findFirst({
      where: eq(simulations.slug, "ferrow-sme-credit-risk"),
      with: { tierChanges: true },
    });
    expect(sim?.proposedTier).toBe("PLUS");
    expect(sim?.requiredTier).toBe("PRO");
    expect(sim?.tierChanges[0]).toMatchObject({ fromTier: "PLUS", toTier: "PRO" });
  });

  it("stores the three plans with prices in kobo and editable features", async () => {
    const rows = await db.query.plans.findMany({ with: { features: true }, orderBy: asc(plans.sortOrder) });
    expect(rows.map((p) => [p.tier, p.priceKobo])).toEqual([["FREE", 0], ["PLUS", 500000], ["PRO", 900000]]);
    const val = async (tier: "FREE" | "PLUS" | "PRO", key: string) => {
      const plan = rows.find((p) => p.tier === tier)!;
      const f = await db.query.planFeatures.findFirst({ where: and(eq(planFeatures.planId, plan.id), eq(planFeatures.key, key)) });
      return f?.value;
    };
    expect(await val("FREE", "downloads")).toBe("false");
    expect(await val("PLUS", "skills_report")).toBe("basic");
    expect(await val("PRO", "portfolio")).toBe("custom_link");
    expect(await val("PRO", "early_access")).toBe("true");
  });

  it("gives each test student the expected tier", async () => {
    const tierOf = async (email: string) => {
      const u = await db.query.users.findFirst({ where: eq(users.email, email) });
      return getUserTier(u!.id);
    };
    expect(await tierOf("free@test.jobrun.dev")).toBe("FREE");
    expect(await tierOf("plus@test.jobrun.dev")).toBe("PLUS");
    expect(await tierOf("pro@test.jobrun.dev")).toBe("PRO");
    expect(await tierOf("pass@test.jobrun.dev")).toBe("PLUS");
    expect(await tierOf("expired@test.jobrun.dev")).toBe("FREE");
  });

  it("has a test login for every role", async () => {
    for (const role of ["ADMIN", "COMPANY", "STUDENT"] as const) {
      expect(await db.$count(users, and(eq(users.role, role), like(users.email, "%@test.jobrun.dev")))).toBeGreaterThan(0);
    }
  });

  afterAll(async () => {
    await db.$client.end();
  });
});
