import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { redirect, forbidden } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { companyMembers, users } from "@/db/schema";
import { canEnterArea, homeFor, type Area } from "./roles";

/**
 * Data Access Layer for "who is asking". Every page, server action and route
 * handler goes through these helpers; nothing trusts the client for identity.
 * cache() dedupes the lookup within one request.
 */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      role: users.role,
      status: users.status,
      onboardedAt: users.onboardedAt,
      companyId: companyMembers.companyId,
    })
    .from(users)
    .leftJoin(companyMembers, eq(companyMembers.userId, users.id))
    .where(eq(users.id, id))
    .limit(1);
  if (!user || user.status !== "ACTIVE") return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/signin");
  return user;
}

/** Signed in, onboarded, and allowed into this area. */
export async function requireArea(area: Area): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.onboardedAt && user.role !== "ADMIN") redirect("/onboarding");
  if (!canEnterArea(user.role, area)) {
    // Send people to their own area rather than a dead end.
    if (area !== "admin") redirect(homeFor(user.role));
    forbidden();
  }
  return user;
}
