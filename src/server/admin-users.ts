import "server-only";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { getUserTier } from "@/lib/access/user-tier";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { assertAdmin } from "./guards";

export async function searchUsers(admin: Actor, q: { text?: string; role?: string; status?: string; page?: number }) {
  assertAdmin(admin);
  const where: SQL[] = [];
  const text = (q.text ?? "").trim().slice(0, 80);
  if (text) {
    const like = `%${text.replace(/[%_\\]/g, "\\$&")}%`;
    where.push(or(ilike(users.email, like), ilike(users.name, like))!);
  }
  if (q.role === "STUDENT" || q.role === "COMPANY" || q.role === "ADMIN") where.push(eq(users.role, q.role));
  if (q.status === "ACTIVE" || q.status === "SUSPENDED") where.push(eq(users.status, q.status));
  const page = Math.max(1, q.page ?? 1);
  const rows = await db
    .select({
      id: users.id, name: users.name, email: users.email, role: users.role, status: users.status, createdAt: users.createdAt,
      company: sql<string | null>`(select c.name from companies c join company_members m on m.company_id = c.id where m.user_id = ${sql.raw('"users"."id"')} limit 1)`,
    })
    .from(users)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(51)
    .offset((page - 1) * 50);
  return { rows: rows.slice(0, 50), hasMore: rows.length > 50 };
}

export async function loadUserForAdmin(admin: Actor, userId: string) {
  assertAdmin(admin);
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    with: {
      studentProfile: { columns: { school: true, state: true, recruiterOptIn: true } },
      memberships: { with: { company: { columns: { id: true, name: true, verificationStatus: true } } } },
    },
  });
  if (!user) throw new UserError("User not found.", "not_found");
  const [tier, activeSessions] = await Promise.all([
    user.role === "STUDENT" ? getUserTier(user.id) : Promise.resolve(null),
    db.$count(sessions, and(eq(sessions.userId, userId), sql`${sessions.expires} > now()`)),
  ]);
  return { user, tier, activeSessions };
}

export async function setSuspended(admin: Actor, userId: string, suspended: boolean, reason: unknown) {
  assertAdmin(admin);
  if (userId === admin.id) throw new UserError("You can't suspend yourself.", "conflict");
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw new UserError("User not found.", "not_found");
  if (user.role === "ADMIN") throw new UserError("Admins can't be suspended here.", "conflict");
  const why = String(reason ?? "").trim().slice(0, 500);
  if (suspended && why.length < 5) throw new UserError("Add a short reason (kept in the audit log).");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ status: suspended ? "SUSPENDED" : "ACTIVE" }).where(eq(users.id, userId));
    if (suspended) await tx.delete(sessions).where(eq(sessions.userId, userId)); // signed out everywhere, now
    await audit(tx, { actorId: admin.id, action: suspended ? "user.suspended" : "user.restored", targetType: "User", targetId: userId, data: why ? { reason: why } : undefined });
  });
}


