"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";
import { clientIp } from "@/lib/rate-limit";
import { completeOnboarding, onboardingSchema } from "@/server/onboarding";

export type OnboardingState = { errors?: Record<string, string> };

export async function onboard(_: OnboardingState, form: FormData): Promise<OnboardingState> {
  const user = await requireUser();
  const parsed = onboardingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { errors };
  }
  const role = await completeOnboarding(user.id, parsed.data, await clientIp());
  redirect(homeFor(role));
}
