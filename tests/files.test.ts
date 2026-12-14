import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { resources } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { signLocal, verifyLocal } from "@/lib/storage";
import { fileUrlFor } from "@/server/files";
import { actor, expectUserError } from "./helpers/actors";

let adminA: Actor, ferrow: Actor, tolani: Actor, student: Actor, owode: Actor;
let ferrowFileId: string;

beforeAll(async () => {
  [adminA, ferrow, tolani, student, owode] = await Promise.all(["admin", "ferrow", "tolani", "free", "owode"].map(actor));
  const r = await db.query.resources.findFirst({ where: eq(resources.fileKey, "seed/ferrow/kyc-tiers.pdf") });
  ferrowFileId = r!.id;
});

describe("private file access", () => {
  it("lets the owning company, admins and enrolled students read a resource", async () => {
    expect(await fileUrlFor(ferrow, "resource", ferrowFileId)).toMatch(/^\/api\/files\/local\?/);
    expect(await fileUrlFor(adminA, "resource", ferrowFileId)).toMatch(/sig=/);
    await expectUserError(fileUrlFor(tolani, "resource", ferrowFileId), "forbidden");
    // `free` completed this simulation in the seed; `pro` never started it.
    expect(await fileUrlFor(student, "resource", ferrowFileId)).toMatch(/sig=/);
    await expectUserError(fileUrlFor(await actor("pro"), "resource", ferrowFileId), "forbidden");
  });

  it("lets only the company itself and admins read a verification document", async () => {
    expect(await fileUrlFor(owode, "verification", owode.companyId!)).toMatch(/sig=/);
    expect(await fileUrlFor(adminA, "verification", owode.companyId!)).toMatch(/sig=/);
    await expectUserError(fileUrlFor(ferrow, "verification", owode.companyId!), "forbidden");
    await expectUserError(fileUrlFor(student, "verification", owode.companyId!), "forbidden");
  });

  it("returns not found for unknown kinds and ids", async () => {
    await expectUserError(fileUrlFor(adminA, "resource", "nope"), "not_found");
    await expectUserError(fileUrlFor(adminA, "passwd", "x"), "not_found");
  });

  it("signed local URLs expire and can't be tampered with", () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const sig = signLocal("a/b.pdf", exp, "B.pdf");
    expect(verifyLocal("a/b.pdf", exp, "B.pdf", sig)).toBe(true);
    expect(verifyLocal("a/c.pdf", exp, "B.pdf", sig)).toBe(false);
    expect(verifyLocal("a/b.pdf", exp + 1, "B.pdf", sig)).toBe(false);
    expect(verifyLocal("a/b.pdf", exp, "Other.pdf", sig)).toBe(false);
    const past = Math.floor(Date.now() / 1000) - 1;
    expect(verifyLocal("a/b.pdf", past, "B.pdf", signLocal("a/b.pdf", past, "B.pdf"))).toBe(false);
  });
});

afterAll(async () => {
  await db.$client.end();
});
