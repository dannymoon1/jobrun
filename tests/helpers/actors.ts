import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companyMembers, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";

export async function actor(emailPrefix: string): Promise<Actor> {
  const [u] = await db
    .select({ id: users.id, role: users.role, companyId: companyMembers.companyId })
    .from(users)
    .leftJoin(companyMembers, eq(companyMembers.userId, users.id))
    .where(eq(users.email, `${emailPrefix}@test.jobrun.dev`));
  if (!u) throw new Error(`No test user ${emailPrefix}`);
  return u;
}

/** Builds a File like the browser would send. */
export function fakeFile(bytes: Buffer | string, name: string, type = "application/octet-stream") {
  return new File([typeof bytes === "string" ? Buffer.from(bytes) : new Uint8Array(bytes)], name, { type });
}

export async function expectUserError(p: Promise<unknown>, code?: string, match?: RegExp) {
  try {
    await p;
  } catch (e) {
    const err = e as { name?: string; code?: string; message: string };
    if (err.name !== "UserError") throw e;
    if (code && err.code !== code) throw new Error(`Expected code ${code}, got ${err.code}: ${err.message}`);
    if (match && !match.test(err.message)) throw new Error(`Message "${err.message}" doesn't match ${match}`);
    return err;
  }
  throw new Error("Expected a UserError, but the call succeeded");
}
