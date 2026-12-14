import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DrizzleAdapter } from "@/lib/auth/adapter";

const adapter = DrizzleAdapter(db);
const findUser = (id: string) => db.query.users.findFirst({ where: eq(users.id, id) });

describe("Auth.js adapter", () => {
  it("creates users with lower-cased emails and finds them case-insensitively", async () => {
    const u = await adapter.createUser!({ id: "", email: "New.Person@Example.com", emailVerified: null });
    expect(u.email).toBe("new.person@example.com");
    expect((await adapter.getUserByEmail!("NEW.PERSON@example.com"))?.id).toBe(u.id);
    await db.delete(users).where(eq(users.id, u.id));
  });

  it("new users default to the STUDENT role and are not onboarded", async () => {
    const u = await adapter.createUser!({ id: "", email: "fresh@example.com", emailVerified: null });
    const row = await findUser(u.id);
    expect(row?.role).toBe("STUDENT");
    expect(row?.onboardedAt).toBeNull();
    await db.delete(users).where(eq(users.id, u.id));
  });

  it("magic-link tokens work exactly once", async () => {
    const t = { identifier: "once@example.com", token: "hashed-token-1", expires: new Date(Date.now() + 60_000) };
    await adapter.createVerificationToken!(t);
    expect(await adapter.useVerificationToken!({ identifier: t.identifier, token: t.token })).toMatchObject({ token: t.token });
    expect(await adapter.useVerificationToken!({ identifier: t.identifier, token: t.token })).toBeNull();
  });

  it("links OAuth accounts and finds the user by them", async () => {
    const u = await adapter.createUser!({ id: "", email: "google-user@example.com", emailVerified: new Date() });
    await adapter.linkAccount!({ userId: u.id, type: "oidc", provider: "google", providerAccountId: "g-123" });
    expect((await adapter.getUserByAccount!({ provider: "google", providerAccountId: "g-123" }))?.id).toBe(u.id);
    await db.delete(users).where(eq(users.id, u.id));
    expect(await adapter.getUserByAccount!({ provider: "google", providerAccountId: "g-123" })).toBeNull();
  });

  it("returns no session for suspended users", async () => {
    const [u] = await db.insert(users).values({ email: "suspended@example.com", status: "SUSPENDED" }).returning();
    await adapter.createSession!({ sessionToken: "tok-suspended", userId: u.id, expires: new Date(Date.now() + 60_000) });
    expect(await adapter.getSessionAndUser!("tok-suspended")).toBeNull();
    await db.update(users).set({ status: "ACTIVE" }).where(eq(users.id, u.id));
    expect((await adapter.getSessionAndUser!("tok-suspended"))?.user.id).toBe(u.id);
    await db.delete(users).where(eq(users.id, u.id));
  });

  afterAll(async () => {
    await db.$client.end();
  });
});
