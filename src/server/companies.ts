import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { companies } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { newKey, storage } from "@/lib/storage";
import { checkUpload } from "@/lib/storage/files";
import { companyIdOf } from "./guards";
import { notify } from "./notify";

export const companyProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(120),
  website: z.union([z.literal(""), z.string().trim().url("Enter a full web address, e.g. https://…").max(200)]),
  industry: z.string().trim().max(80),
  about: z.string().trim().max(1500),
  cacNumber: z
    .string()
    .trim()
    .max(20)
    .regex(/^((RC|BN|IT)?\s?\d{1,10})?$/i, "Use the RC/BN number from your CAC certificate"),
});

export async function updateCompanyProfile(actor: Actor, raw: unknown) {
  const companyId = companyIdOf(actor);
  const parsed = companyProfileSchema.safeParse(raw);
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  const v = parsed.data;
  const current = await db.query.companies.findFirst({ where: eq(companies.id, companyId) });
  if (!current) throw new UserError("Company not found.", "not_found");

  const cac = v.cacNumber ? v.cacNumber.toUpperCase().replace(/\s/g, "") : null;
  // Changing the legal identity of a verified company sends it back for review.
  const identityChanged = current.verificationStatus === "VERIFIED" && (v.name !== current.name || cac !== current.cacNumber);

  await db.transaction(async (tx) => {
    await tx
      .update(companies)
      .set({
        name: v.name,
        website: v.website || null,
        industry: v.industry || null,
        about: v.about || null,
        cacNumber: cac,
        ...(identityChanged ? { verificationStatus: "PENDING" as const, verifiedAt: null, verifiedById: null } : {}),
      })
      .where(eq(companies.id, companyId));
    await audit(tx, {
      actorId: actor.id,
      action: identityChanged ? "company.identity_changed" : "company.updated",
      targetType: "Company",
      targetId: companyId,
    });
  });
  return { reverified: identityChanged };
}

/** Upload (or replace) the CAC certificate. Moves the company into the admin queue. */
export async function uploadVerificationDoc(actor: Actor, file: File | null) {
  const companyId = companyIdOf(actor);
  const company = await db.query.companies.findFirst({ where: eq(companies.id, companyId) });
  if (!company) throw new UserError("Company not found.", "not_found");
  if (company.verificationStatus === "VERIFIED") throw new UserError("Your company is already verified.", "conflict");
  if (!company.cacNumber) throw new UserError("Add your CAC number in the company details first.");

  const f = await checkUpload(file, "verification");
  const key = newKey(`companies/${companyId}/verification`, f.ext);
  await storage().put(key, f.bytes, f.mimeType);

  await db.transaction(async (tx) => {
    await tx
      .update(companies)
      .set({ verificationDocKey: key, verificationStatus: "PENDING", verificationNote: null })
      .where(eq(companies.id, companyId));
    await audit(tx, { actorId: actor.id, action: "company.verification_requested", targetType: "Company", targetId: companyId });
  });
  if (company.verificationDocKey) await storage().remove(company.verificationDocKey).catch(() => {});
  await notify.verificationRequested(company.name);
}
