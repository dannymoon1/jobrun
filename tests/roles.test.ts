import { describe, expect, it } from "vitest";
import { canEnterArea, homeFor } from "@/lib/auth/roles";

describe("role areas", () => {
  it("lets each role into its own area only", () => {
    expect(canEnterArea("STUDENT", "student")).toBe(true);
    expect(canEnterArea("STUDENT", "company")).toBe(false);
    expect(canEnterArea("STUDENT", "admin")).toBe(false);
    expect(canEnterArea("COMPANY", "company")).toBe(true);
    expect(canEnterArea("COMPANY", "admin")).toBe(false);
    expect(canEnterArea("COMPANY", "student")).toBe(false);
    expect(canEnterArea("ADMIN", "admin")).toBe(true);
  });

  it("does not let an admin act as a student or company by default", () => {
    expect(canEnterArea("ADMIN", "student")).toBe(false);
    expect(canEnterArea("ADMIN", "company")).toBe(false);
  });

  it("sends people to the right home", () => {
    expect(homeFor("STUDENT")).toBe("/app");
    expect(homeFor("COMPANY")).toBe("/company");
    expect(homeFor("ADMIN")).toBe("/admin");
  });
});
