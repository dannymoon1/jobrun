"use server";

import { z } from "zod";
import { signIn } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const safeNext = (v: unknown) =>
  typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : "/onboarding";

export type SignInState = { error?: string };

export async function emailSignIn(_: SignInState, form: FormData): Promise<SignInState> {
  const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  const email = parsed.data;

  const ip = await clientIp();
  const [byEmail, byIp] = await Promise.all([
    rateLimit(`signin:email:${email}`, 5, 15 * 60),
    rateLimit(`signin:ip:${ip}`, 20, 15 * 60),
  ]);
  if (!byEmail.ok || !byIp.ok) return { error: "Too many attempts. Please wait a few minutes and try again." };

  // Throws a redirect to the "check your email" page on success.
  await signIn("resend", { email, redirectTo: safeNext(form.get("next")) });
  return {};
}

export async function googleSignIn(form: FormData) {
  await signIn("google", { redirectTo: safeNext(form.get("next")) });
}
