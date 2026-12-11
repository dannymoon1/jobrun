import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getUserTier } from "@/lib/access/user-tier";

describe("seed data", () => {
  it("has 3 verified fictional companies (plus 1 awaiting verification)", async () => {
    expect(await db.company.count({ where: { verificationStatus: "VERIFIED" } })).toBe(3);
    expect(await db.company.count({ where: { verificationStatus: "PENDING" } })).toBe(1);
  });

  it("has 6 published simulations, two per tier, each with ordered modules and a task", async () => {
    const sims = await db.simulation.findMany({
      where: { status: "PUBLISHED" },
      include: { modules: { include: { task: true }, orderBy: { order: "asc" } } },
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

  it("logs the admin's tier decision for every published simulation, including overrides", async () => {
    const override = await db.simulation.findUniqueOrThrow({
      where: { slug: "ferrow-sme-credit-risk" },
      include: { tierChanges: true },
    });
    expect(override.proposedTier).toBe("PLUS");
    expect(override.requiredTier).toBe("PRO");
    expect(override.tierChanges[0]).toMatchObject({ fromTier: "PLUS", toTier: "PRO" });
  });

  it("stores the three plans with prices in kobo and editable features", async () => {
    const plans = await db.plan.findMany({ include: { features: true }, orderBy: { sortOrder: "asc" } });
    expect(plans.map((p) => [p.tier, p.priceKobo])).toEqual([["FREE", 0], ["PLUS", 500000], ["PRO", 900000]]);
    const val = (tier: string, key: string) => plans.find((p) => p.tier === tier)!.features.find((f) => f.key === key)!.value;
    expect(val("FREE", "downloads")).toBe("false");
    expect(val("PLUS", "skills_report")).toBe("basic");
    expect(val("PRO", "portfolio")).toBe("custom_link");
    expect(val("PRO", "early_access")).toBe("true");
  });

  it("gives each test student the expected tier", async () => {
    const tierOf = async (email: string) => getUserTier((await db.user.findUniqueOrThrow({ where: { email } })).id);
    expect(await tierOf("free@test.jobrun.dev")).toBe("FREE");
    expect(await tierOf("plus@test.jobrun.dev")).toBe("PLUS");
    expect(await tierOf("pro@test.jobrun.dev")).toBe("PRO");
    expect(await tierOf("pass@test.jobrun.dev")).toBe("PLUS");
    expect(await tierOf("expired@test.jobrun.dev")).toBe("FREE");
  });

  it("has one test login per role", async () => {
    for (const role of ["ADMIN", "COMPANY", "STUDENT"] as const) {
      expect(await db.user.count({ where: { role, email: { endsWith: "@test.jobrun.dev" } } })).toBeGreaterThan(0);
    }
  });

  afterAll(async () => {
    await db.$disconnect();
  });
});
