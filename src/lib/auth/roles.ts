/** Pure role rules, shared by server guards and tests. No I/O here. */
export type AppRole = "STUDENT" | "COMPANY" | "ADMIN";
export type Area = "student" | "company" | "admin";

const AREA_ROLES: Record<Area, AppRole[]> = {
  student: ["STUDENT"],
  company: ["COMPANY"],
  admin: ["ADMIN"],
};

export function canEnterArea(role: AppRole, area: Area) {
  return AREA_ROLES[area].includes(role);
}

/** Where a signed-in user lands by default. */
export function homeFor(role: AppRole) {
  return role === "ADMIN" ? "/admin" : role === "COMPANY" ? "/company" : "/app";
}

export const TIER_RANK = { FREE: 0, PLUS: 1, PRO: 2 } as const;
export type TierName = keyof typeof TIER_RANK;
