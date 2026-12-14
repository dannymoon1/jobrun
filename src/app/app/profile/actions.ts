"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import { clientIp } from "@/lib/rate-limit";
import { setRecruiterVisibility, updateProfile } from "@/server/profile";

export async function saveProfileAction(_: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(() => updateProfile(user, Object.fromEntries(form)), "Profile saved.");
  revalidatePath("/app", "layout");
  return r;
}

export async function visibilityAction(on: boolean, _: ActionState) {
  const user = await requireArea("student");
  const ip = await clientIp();
  const r = await toActionState(() => setRecruiterVisibility(user, on, ip), on ? "Recruiters can now find you." : "You're hidden from recruiter search.");
  revalidatePath("/app/profile");
  return r;
}
