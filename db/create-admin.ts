/**
 * Creates (or promotes) a platform admin. Use this once in production, since
 * the seed must never run there.
 *
 *   npm run admin:create -- you@yourdomain.ng "Your Name"
 *
 * Then sign in with that email (magic link or Google).
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as s from "../src/db/schema";

async function main() {
  const [email, ...nameParts] = process.argv.slice(2);
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('Usage: npm run admin:create -- you@example.com "Your Name"');
    process.exit(1);
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const db = drizzle(pool, { schema: s, casing: "snake_case" });
  const addr = email.toLowerCase();
  const existing = await db.query.users.findFirst({ where: eq(s.users.email, addr) });
  let id: string;
  if (existing) {
    await db.update(s.users).set({ role: "ADMIN", status: "ACTIVE", onboardedAt: existing.onboardedAt ?? new Date() }).where(eq(s.users.id, existing.id));
    id = existing.id;
    console.log(`Promoted ${addr} to admin.`);
  } else {
    const [u] = await db.insert(s.users).values({ email: addr, name: nameParts.join(" ") || null, role: "ADMIN", onboardedAt: new Date(), ageConfirmed: true }).returning({ id: s.users.id });
    id = u.id;
    console.log(`Created admin ${addr}. Sign in with this email.`);
  }
  await db.insert(s.auditLogs).values({ actorId: null, action: "admin.created_by_script", targetType: "User", targetId: id });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
