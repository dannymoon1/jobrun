import "server-only";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, companyMembers, consentRecords, studentProfiles, users } from "@/db/schema";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { audit } from "@/lib/audit";

/** Validation + persistence for onboarding, kept separate from the action so it can be tested. */
export const onboardingSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("student"),
    name: z.string().trim().min(2, "Enter your full name").max(80),
    ageConfirmed: z.literal("on", { message: "You must be 16 or older to use JobRun" }),
    acceptTerms: z.literal("on", { message: "Please accept the terms and privacy notice" }),
    recruiterOptIn: z.literal("on").optional(),
    school: z.string().trim().max(120).optional(),
    course: z.string().trim().max(120).optional(),
  }),
  z.object({
    kind: z.literal("company"),
    name: z.string().trim().min(2, "Enter your full name").max(80),
    ageConfirmed: z.literal("on", { message: "Please confirm you're 16 or older" }),
    acceptTerms: z.literal("on", { message: "Please accept the terms and privacy notice" }),
    companyName: z.string().trim().min(2, "Enter your company's name").max(120),
    website: z.union([z.literal(""), z.string().trim().url("Enter a full web address, e.g. https://…").max(200)]).optional(),
    industry: z.string().trim().max(80).optional(),
    cacNumber: z.string().trim().max(20).regex(/^(RC|BN|IT)?\s?\d{1,10}$/i, "Use the RC/BN number from your CAC certificate").optional().or(z.literal("")),
  }),
]);

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "company";

async function uniqueCompanySlug(name: string) {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const taken = await db.query.companies.findFirst({ where: eq(companies.slug, slug), columns: { id: true } });
    if (!taken) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function completeOnboarding(userId: string, input: OnboardingInput, ip: string | null) {
  const existing = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { onboardedAt: true, role: true },
  });
  if (!existing) throw new Error("User not found");
  if (existing.onboardedAt) return existing.role; // idempotent
  if (existing.role === "ADMIN") throw new Error("Admins don't onboard");

  const consents: { type: "TERMS" | "PRIVACY" | "RECRUITER_VISIBILITY"; version: string }[] = [
    { type: "TERMS", version: TERMS_VERSION },
    { type: "PRIVACY", version: PRIVACY_VERSION },
  ];
  const consentRows = () => consents.map((c) => ({ ...c, userId, ipAddress: ip }));

  if (input.kind === "student") {
    if (input.recruiterOptIn) consents.push({ type: "RECRUITER_VISIBILITY", version: PRIVACY_VERSION });
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ name: input.name, role: "STUDENT", ageConfirmed: true, onboardedAt: new Date() })
        .where(eq(users.id, userId));
      await tx
        .insert(studentProfiles)
        .values({
          userId,
          school: input.school || null,
          course: input.course || null,
          recruiterOptIn: Boolean(input.recruiterOptIn),
        })
        .onConflictDoNothing({ target: studentProfiles.userId });
      await tx.insert(consentRecords).values(consentRows());
    });
    return "STUDENT" as const;
  }

  const slug = await uniqueCompanySlug(input.companyName);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ name: input.name, role: "COMPANY", ageConfirmed: true, onboardedAt: new Date() })
      .where(eq(users.id, userId));
    const [company] = await tx
      .insert(companies)
      .values({
        name: input.companyName,
        slug,
        website: input.website || null,
        industry: input.industry || null,
        cacNumber: input.cacNumber ? input.cacNumber.toUpperCase().replace(/\s/g, "") : null,
      })
      .returning({ id: companies.id });
    await tx.insert(companyMembers).values({ companyId: company.id, userId, role: "OWNER" });
    await tx.insert(consentRecords).values(consentRows());
    await audit(tx, { actorId: userId, action: "company.created", targetType: "Company", targetId: company.id });
  });
  return "COMPANY" as const;
}
