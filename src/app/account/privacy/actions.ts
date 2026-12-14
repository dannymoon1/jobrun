"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { UserError, type ActionState } from "@/lib/errors";
import { deleteOwnAccount } from "@/server/privacy";
import { signOut } from "@/lib/auth";

export async function deleteAccountAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  try {
    await deleteOwnAccount(user, form.get("confirm"));
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  await signOut({ redirect: false }).catch(() => {});
  redirect("/?deleted=1");
}
