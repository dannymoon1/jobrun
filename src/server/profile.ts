import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { consentRecords, studentProfiles, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { PRIVACY_VERSION } from "@/lib/legal";

const url = z.union([z.literal(""), z.string().trim().url("Enter a full link starting with https://").startsWith("https://", "Links must start with https://").max(200)]);

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  headline: z.string().trim().max(120).optional().default(""),
  bio: z.string().trim().max(1500).optional().default(""),
  school: z.string().trim().max(120).optional().default(""),
  course: z.string().trim().max(120).optional().default(""),
  graduationYear: z.union([z.literal(""), z.coerce.number().int().min(1990).max(2040)]).optional().default(""),
  state: z.string().trim().max(40).optional().default(""),
  skills: z
    .string()
    .trim()
    .max(400)
    .optional()
    .default("")
    .transform((s) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 15)),
  linkedinUrl: url.optional().default(""),
  githubUrl: url.optional().default(""),
});

export async function updateProfile(actor: Actor, raw: unknown) {
  if (actor.role !== "STUDENT") throw new UserError("Only students have this profile.", "forbidden");
  const r = profileSchema.safeParse(raw);
  if (!r.success) throw new UserError(r.error.issues[0].message);
  const v = r.data;
  await db.transaction(async (tx) => {
    await tx.update(users).set({ name: v.name }).where(eq(users.id, actor.id));
    const values = {
      headline: v.headline || null, bio: v.bio || null, school: v.school || null, course: v.course || null,
      graduationYear: v.graduationYear === "" ? null : v.graduationYear, state: v.state || null, skills: v.skills,
      linkedinUrl: v.linkedinUrl || null, githubUrl: v.githubUrl || null,
    };
    await tx.insert(studentProfiles).values({ userId: actor.id, ...values }).onConflictDoUpdate({ target: studentProfiles.userId, set: values });
  });
}

/** Turning recruiter visibility on or off is a consent decision: recorded with time and IP. */
export async function setRecruiterVisibility(actor: Actor, on: boolean, ip: string | null) {
  if (actor.role !== "STUDENT") throw new UserError("Only students have this setting.", "forbidden");
  await db.transaction(async (tx) => {
    await tx.insert(studentProfiles).values({ userId: actor.id, recruiterOptIn: on })
      .onConflictDoUpdate({ target: studentProfiles.userId, set: { recruiterOptIn: on } });
    if (on) {
      await tx.insert(consentRecords).values({ userId: actor.id, type: "RECRUITER_VISIBILITY", version: PRIVACY_VERSION, ipAddress: ip });
    } else {
      await tx
        .update(consentRecords)
        .set({ withdrawnAt: new Date() })
        .where(and(eq(consentRecords.userId, actor.id), eq(consentRecords.type, "RECRUITER_VISIBILITY"), isNull(consentRecords.withdrawnAt)));
    }
    await audit(tx, { actorId: actor.id, action: on ? "consent.recruiter_visibility_granted" : "consent.recruiter_visibility_withdrawn", targetType: "User", targetId: actor.id });
  });
}
