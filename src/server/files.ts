import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, modules, resources, simulations } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";
import { storage } from "@/lib/storage";

/**
 * Resolves a private file to a short-lived URL after checking who may read it.
 * Students' access to resources is added with the content-locking rules in phase 3/4.
 */
export async function fileUrlFor(actor: Actor, kind: string, id: string): Promise<string> {
  if (kind === "resource") {
    const [row] = await db
      .select({ fileKey: resources.fileKey, title: resources.title, companyId: simulations.companyId })
      .from(resources)
      .innerJoin(modules, eq(modules.id, resources.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .where(eq(resources.id, id));
    if (!row?.fileKey) throw new UserError("File not found.", "not_found");
    const allowed = actor.role === "ADMIN" || (actor.role === "COMPANY" && actor.companyId === row.companyId);
    if (!allowed) throw new UserError("You don't have access to this file.", "forbidden");
    return storage().signedUrl(row.fileKey, { downloadName: downloadName(row.title, row.fileKey) });
  }

  if (kind === "verification") {
    const company = await db.query.companies.findFirst({
      where: eq(companies.id, id),
      columns: { verificationDocKey: true, name: true },
    });
    if (!company?.verificationDocKey) throw new UserError("File not found.", "not_found");
    const allowed = actor.role === "ADMIN" || (actor.role === "COMPANY" && actor.companyId === id);
    if (!allowed) throw new UserError("You don't have access to this file.", "forbidden");
    return storage().signedUrl(company.verificationDocKey, {
      downloadName: downloadName(`${company.name} verification`, company.verificationDocKey),
    });
  }

  throw new UserError("File not found.", "not_found");
}

function downloadName(title: string, key: string) {
  const ext = key.split(".").pop();
  return `${title.replace(/[\\/:*?"<>|]/g, "").slice(0, 80)}.${ext}`;
}
