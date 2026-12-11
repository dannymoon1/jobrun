import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PrismaAdapter } from "@/lib/auth/adapter";

const adapter = PrismaAdapter(db);

describe("Auth.js adapter", () => {
  it("creates users with lower-cased emails and finds them case-insensitively", async () => {
    const u = await adapter.createUser!({ id: "", email: "New.Person@Example.com", emailVerified: null });
    expect(u.email).toBe("new.person@example.com");
    expect((await adapter.getUserByEmail!("NEW.PERSON@example.com"))?.id).toBe(u.id);
    await db.user.delete({ where: { id: u.id } });
  });

  it("new users default to the STUDENT role and are not onboarded", async () => {
    const u = await adapter.createUser!({ id: "", email: "fresh@example.com", emailVerified: null });
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.role).toBe("STUDENT");
    expect(row.onboardedAt).toBeNull();
    await db.user.delete({ where: { id: u.id } });
  });

  it("magic-link tokens work exactly once", async () => {
    const t = { identifier: "once@example.com", token: "hashed-token-1", expires: new Date(Date.now() + 60_000) };
    await adapter.createVerificationToken!(t);
    expect(await adapter.useVerificationToken!({ identifier: t.identifier, token: t.token })).toMatchObject({ token: t.token });
    expect(await adapter.useVerificationToken!({ identifier: t.identifier, token: t.token })).toBeNull();
  });

  it("returns no session for suspended users", async () => {
    const u = await db.user.create({ data: { email: "suspended@example.com", status: "SUSPENDED" } });
    await adapter.createSession!({ sessionToken: "tok-suspended", userId: u.id, expires: new Date(Date.now() + 60_000) });
    expect(await adapter.getSessionAndUser!("tok-suspended")).toBeNull();
    await db.user.update({ where: { id: u.id }, data: { status: "ACTIVE" } });
    expect((await adapter.getSessionAndUser!("tok-suspended"))?.user.id).toBe(u.id);
    await db.user.delete({ where: { id: u.id } });
  });

  afterAll(async () => {
    await db.$disconnect();
  });
});
