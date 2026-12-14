import "server-only";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";

/** Defence in depth: server logic re-checks the role even though pages already did. */
export function companyIdOf(actor: Actor): string {
  if (actor.role !== "COMPANY" || !actor.companyId) throw new UserError("Only company accounts can do this.", "forbidden");
  return actor.companyId;
}

export function assertAdmin(actor: Actor) {
  if (actor.role !== "ADMIN") throw new UserError("Only platform admins can do this.", "forbidden");
}
