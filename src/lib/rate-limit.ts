import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Fixed-window rate limiter stored in Postgres (no extra service needed).
 * One atomic upsert per call: safe across server instances.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const { rows } = await db.execute<{ count: number; reset_at: Date }>(sql`
    INSERT INTO rate_limit_buckets (key, count, reset_at)
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT (key) DO UPDATE SET
      count    = CASE WHEN rate_limit_buckets.reset_at < now() THEN 1 ELSE rate_limit_buckets.count + 1 END,
      reset_at = CASE WHEN rate_limit_buckets.reset_at < now() THEN now() + make_interval(secs => ${windowSec}) ELSE rate_limit_buckets.reset_at END
    RETURNING count, reset_at`);
  const { count, reset_at } = rows[0];
  return { ok: count <= limit, remaining: Math.max(0, limit - count), resetAt: new Date(reset_at) };
}

export async function clientIp() {
  const { headers } = await import("next/headers");
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
