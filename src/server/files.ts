import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, modules, resources, simulations, submissions, tasks } from "@/db/schema";
import { featureOn, getPlanFeatures } from "@/lib/access/features";
import type { Actor } from "@/lib/auth/actor";
import { UserError } from "@/lib/errors";
import { storage } from "@/lib/storage";
import { accessFor } from "./learning";

/**
 * Resolves a private file to a short-lived URL after checking who may read it.
 * Students go through the same content-locking rules as the player.
 */
export async function fileUrlFor(actor: Actor, kind: string, id: string): Promise<string> {
  if (kind === "resource") {
    const [row] = await db
      .select({
        fileKey: resources.fileKey,
        title: resources.title,
        downloadable: resources.downloadable,
        companyId: simulations.companyId,
        sim: { id: simulations.id, status: simulations.status, requiredTier: simulations.requiredTier, earlyAccessUntil: simulations.earlyAccessUntil },
      })
      .from(resources)
      .innerJoin(modules, eq(modules.id, resources.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .where(eq(resources.id, id));
    if (!row?.fileKey) throw new UserError("File not found.", "not_found");
    let allowed = actor.role === "ADMIN" || (actor.role === "COMPANY" && actor.companyId === row.companyId);
    if (actor.role === "STUDENT") {
      const { access, tier } = await accessFor(actor, row.sim);
      allowed = access.canWork;
      if (allowed && row.downloadable && !access.completed) {
        const features = await getPlanFeatures(tier ?? "FREE");
        if (!featureOn(features.downloads)) {
          throw new UserError("Templates are downloadable on the Plus and Pro plans.", "forbidden");
        }
      }
    }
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

  if (kind === "submission") {
    const [row] = await db
      .select({ fileKey: submissions.fileKey, fileName: submissions.fileName, userId: submissions.userId, companyId: simulations.companyId })
      .from(submissions)
      .innerJoin(tasks, eq(tasks.id, submissions.taskId))
      .innerJoin(modules, eq(modules.id, tasks.moduleId))
      .innerJoin(simulations, eq(simulations.id, modules.simulationId))
      .where(eq(submissions.id, id));
    if (!row?.fileKey) throw new UserError("File not found.", "not_found");
    const allowed =
      actor.role === "ADMIN" ||
      (actor.role === "STUDENT" && actor.id === row.userId) ||
      (actor.role === "COMPANY" && actor.companyId === row.companyId);
    if (!allowed) throw new UserError("You don't have access to this file.", "forbidden");
    return storage().signedUrl(row.fileKey, { downloadName: row.fileName ?? undefined });
  }

  throw new UserError("File not found.", "not_found");
}

function downloadName(title: string, key: string) {
  const ext = key.split(".").pop();
  return `${title.replace(/[\\/:*?"<>|]/g, "").slice(0, 80)}.${ext}`;
}
