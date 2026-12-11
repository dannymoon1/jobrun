import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { completeOnboarding, onboardingSchema, slugify } from "@/server/onboarding";

const base = { name: "Test Person", ageConfirmed: "on", acceptTerms: "on" };

describe("onboarding validation", () => {
  it("requires the 16+ confirmation and terms acceptance", () => {
    expect(onboardingSchema.safeParse({ kind: "student", name: "Ola" }).success).toBe(false);
    expect(onboardingSchema.safeParse({ kind: "student", ...base }).success).toBe(true);
  });
  it("can't self-select the admin role", () => {
    expect(onboardingSchema.safeParse({ kind: "admin", ...base }).success).toBe(false);
  });
  it("validates CAC numbers loosely", () => {
    const ok = onboardingSchema.safeParse({ kind: "company", ...base, companyName: "Acme", cacNumber: "RC 123456" });
    const bad = onboardingSchema.safeParse({ kind: "company", ...base, companyName: "Acme", cacNumber: "DROP TABLE" });
    expect(ok.success).toBe(true);
    expect(bad.success).toBe(false);
  });
  it("slugifies company names", () => {
    expect(slugify("Ọ̀kọ̀ Freight & Sons Ltd.")).toBe("oko-freight-sons-ltd");
  });
});

describe("completeOnboarding", () => {
  it("creates a student profile and records consent; recruiter visibility is opt-in", async () => {
    const u = await db.user.create({ data: { email: "onb-student@example.com" } });
    const input = onboardingSchema.parse({ kind: "student", ...base, school: "UNILAG" });
    expect(await completeOnboarding(u.id, input, "1.2.3.4")).toBe("STUDENT");
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id }, include: { studentProfile: true, consents: true } });
    expect(row.onboardedAt).not.toBeNull();
    expect(row.studentProfile?.recruiterOptIn).toBe(false);
    expect(row.consents.map((c) => c.type).sort()).toEqual(["PRIVACY", "TERMS"]);
    await db.user.delete({ where: { id: u.id } });
  });

  it("creates an UNVERIFIED company owned by the user", async () => {
    const u = await db.user.create({ data: { email: "onb-company@example.com" } });
    const input = onboardingSchema.parse({ kind: "company", ...base, companyName: "Ferrow Bank" });
    expect(await completeOnboarding(u.id, input, null)).toBe("COMPANY");
    const m = await db.companyMember.findFirstOrThrow({ where: { userId: u.id }, include: { company: true } });
    expect(m.role).toBe("OWNER");
    expect(m.company.verificationStatus).toBe("UNVERIFIED");
    expect(m.company.slug).toBe("ferrow-bank-2"); // seed already has ferrow-bank
    // idempotent: a second submit changes nothing
    await completeOnboarding(u.id, input, null);
    expect(await db.companyMember.count({ where: { userId: u.id } })).toBe(1);
    await db.company.delete({ where: { id: m.companyId } });
    await db.user.delete({ where: { id: u.id } });
  });

  it("refuses to onboard an admin into another role", async () => {
    const admin = await db.user.findUniqueOrThrow({ where: { email: "admin@test.jobrun.dev" } });
    await db.user.update({ where: { id: admin.id }, data: { onboardedAt: null } });
    const input = onboardingSchema.parse({ kind: "student", ...base });
    await expect(completeOnboarding(admin.id, input, null)).rejects.toThrow();
    await db.user.update({ where: { id: admin.id }, data: { onboardedAt: new Date() } });
  });

  afterAll(async () => {
    await db.$disconnect();
  });
});
