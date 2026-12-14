"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import { setSuspended } from "@/server/admin-users";
import { adminDeleteAccount } from "@/server/privacy";

export async function suspendAction(userId: string, suspended: boolean, _: ActionState, form: FormData) {
  const admin = await requireArea("admin");
  const r = await toActionState(() => setSuspended(admin, userId, suspended, form.get("reason")), suspended ? "Suspended and signed out everywhere." : "Restored.");
  revalidatePath(`/admin/users/${userId}`);
  return r;
}

export async function adminDeleteAction(userId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireArea("admin");
  try {
    await adminDeleteAccount(admin, userId, form.get("confirm"));
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin/users");
  redirect("/admin/users?deleted=1");
}
