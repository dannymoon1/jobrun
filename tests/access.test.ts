import { describe, expect, it } from "vitest";
import { decideAccess, type SimForAccess } from "@/lib/access/simulation";

const now = new Date("2026-12-14T12:00:00Z");
const day = 86_400_000;
const sim = (o: Partial<SimForAccess> = {}): SimForAccess => ({ status: "PUBLISHED", requiredTier: "PLUS", earlyAccessUntil: null, ...o });
const enrolled = (tierAtEnrollment: "FREE" | "PLUS" | "PRO", completed = false) => ({
  tierAtEnrollment,
  completedAt: completed ? new Date(now.getTime() - day) : null,
});

describe("decideAccess: starting a simulation", () => {
  it("free content is open to every signed-in student", () => {
    expect(decideAccess(sim({ requiredTier: "FREE" }), "FREE", null, now)).toMatchObject({ canEnroll: true, canPreview: true });
  });
  it("paid content shows a preview but can't be started on a lower tier", () => {
    expect(decideAccess(sim(), "FREE", null, now)).toMatchObject({ canPreview: true, canEnroll: false, canWork: false, reason: "locked_tier", neededTier: "PLUS" });
    expect(decideAccess(sim({ requiredTier: "PRO" }), "PLUS", null, now)).toMatchObject({ reason: "locked_tier", neededTier: "PRO" });
    expect(decideAccess(sim({ requiredTier: "PRO" }), "PRO", null, now).canEnroll).toBe(true);
  });
  it("signed-out visitors get the preview only", () => {
    expect(decideAccess(sim({ requiredTier: "FREE" }), null, null, now)).toMatchObject({ canPreview: true, canEnroll: false, canWork: false });
  });
  it("during early access, only Pro can start, whatever the simulation's tier", () => {
    const early = sim({ requiredTier: "FREE", earlyAccessUntil: new Date(now.getTime() + day) });
    expect(decideAccess(early, "PLUS", null, now)).toMatchObject({ canEnroll: false, reason: "early_access", neededTier: "PRO" });
    expect(decideAccess(early, "PRO", null, now).canEnroll).toBe(true);
    const over = sim({ requiredTier: "FREE", earlyAccessUntil: new Date(now.getTime() - 1) });
    expect(decideAccess(over, "FREE", null, now).canEnroll).toBe(true);
  });
  it("drafts, submissions and archived simulations can't be started or previewed", () => {
    for (const status of ["DRAFT", "SUBMITTED", "CHANGES_REQUESTED", "ARCHIVED"]) {
      expect(decideAccess(sim({ status, requiredTier: "FREE" }), "PRO", null, now)).toMatchObject({ canPreview: false, canEnroll: false, canWork: false });
    }
  });
});

describe("decideAccess: enrolled students", () => {
  it("can work while their tier covers it", () => {
    expect(decideAccess(sim(), "PLUS", enrolled("PLUS"), now)).toMatchObject({ canWork: true, reason: "ok" });
  });
  it("unfinished paid content locks when the subscription lapses, progress kept", () => {
    expect(decideAccess(sim(), "FREE", enrolled("PLUS"), now)).toMatchObject({ canWork: false, canPreview: true, reason: "locked_tier", neededTier: "PLUS" });
  });
  it("completed simulations stay open after expiry", () => {
    expect(decideAccess(sim({ requiredTier: "PRO" }), "FREE", enrolled("PRO", true), now)).toMatchObject({ canWork: true, completed: true });
    expect(decideAccess(sim({ requiredTier: "PRO" }), null, enrolled("PRO", true), now).canWork).toBe(true);
  });
  it("a tier increase doesn't lock out students already enrolled", () => {
    // Enrolled when it was Free; admin later raised it to Pro.
    expect(decideAccess(sim({ requiredTier: "PRO" }), "FREE", enrolled("FREE"), now)).toMatchObject({ canWork: true, neededTier: "FREE" });
    // Enrolled at Plus, raised to Pro: a Plus student carries on.
    expect(decideAccess(sim({ requiredTier: "PRO" }), "PLUS", enrolled("PLUS"), now).canWork).toBe(true);
  });
  it("a tier decrease helps enrolled students too", () => {
    expect(decideAccess(sim({ requiredTier: "FREE" }), "FREE", enrolled("PRO"), now).canWork).toBe(true);
  });
  it("early access doesn't affect people already enrolled", () => {
    const early = sim({ requiredTier: "FREE", earlyAccessUntil: new Date(now.getTime() + day) });
    expect(decideAccess(early, "FREE", enrolled("FREE"), now).canWork).toBe(true);
  });
  it("enrolled students can finish an archived simulation", () => {
    expect(decideAccess(sim({ status: "ARCHIVED" }), "PLUS", enrolled("PLUS"), now).canWork).toBe(true);
    expect(decideAccess(sim({ status: "ARCHIVED" }), "FREE", enrolled("PLUS"), now).canWork).toBe(false);
  });
  it("unpublished content stays shut even for enrolled students", () => {
    expect(decideAccess(sim({ status: "DRAFT" }), "PRO", enrolled("FREE"), now).canWork).toBe(false);
  });
});
