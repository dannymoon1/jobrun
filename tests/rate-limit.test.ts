import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rateLimitBuckets } from "@/db/schema";
import { rateLimit } from "@/lib/rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit then blocks", async () => {
    const key = `test:${Date.now()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await rateLimit(key, 3, 60)).ok);
    expect(results).toEqual([true, true, true, false]);
  });

  it("is atomic under concurrency", async () => {
    const key = `test:conc:${Date.now()}`;
    const results = await Promise.all(Array.from({ length: 10 }, () => rateLimit(key, 5, 60)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  });

  it("resets after the window", async () => {
    const key = `test:reset:${Date.now()}`;
    await rateLimit(key, 1, 60);
    await db.update(rateLimitBuckets).set({ resetAt: new Date(Date.now() - 1000) }).where(eq(rateLimitBuckets.key, key));
    expect((await rateLimit(key, 1, 60)).ok).toBe(true);
  });

  afterAll(async () => {
    await db.$client.end();
  });
});
