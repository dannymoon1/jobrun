"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import * as C from "@/server/candidates";

export async function shortlistAddAction(userId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => C.shortlistAdd(user, userId, Object.fromEntries(form)), "On your shortlist.");
  revalidatePath("/company", "layout");
  return r;
}

export async function shortlistRemoveAction(userId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => C.shortlistRemove(user, userId), "Removed from your shortlist.");
  revalidatePath("/company", "layout");
  return r;
}

export async function inviteAction(userId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  return toActionState(() => C.inviteToApply(user, userId, String(form.get("jobId") ?? "")), "Invitation sent. They'll get an email with a link to the role.");
}
