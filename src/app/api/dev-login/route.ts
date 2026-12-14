import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { devLoginEnabled } from "@/lib/env";
import { homeFor } from "@/lib/auth/roles";

/**
 * Development-only shortcut: sign in as a seeded test account without email.
 * Refuses outside development/test, for any non-test address, and unless
 * ENABLE_DEV_LOGIN=true.
 */
export async function POST(req: NextRequest) {
  if (!devLoginEnabled()) return new NextResponse("Not found", { status: 404 });
  const form = await req.formData();
  const email = String(form.get("email") ?? "").toLowerCase();
  if (!email.endsWith("@test.jobrun.dev")) return new NextResponse("Forbidden", { status: 403 });

  const user = await db.query.users.findFirst({
    where: eq(users.email, email),
    columns: { id: true, role: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") return new NextResponse("Unknown test user", { status: 404 });

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ sessionToken, userId: user.id, expires });

  const res = NextResponse.redirect(new URL(homeFor(user.role), req.url), 303);
  res.cookies.set("authjs.session-token", sessionToken, {
    httpOnly: true, sameSite: "lax", path: "/", expires, secure: false,
  });
  return res;
}
