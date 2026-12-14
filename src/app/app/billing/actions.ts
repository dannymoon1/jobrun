"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import { PaystackError } from "@/lib/paystack";
import * as billing from "@/server/billing";

const friendly = async (fn: () => Promise<unknown>, ok: string): Promise<ActionState> => {
  try {
    return await toActionState(fn, ok);
  } catch (e) {
    if (e instanceof PaystackError) return { error: "Paystack didn't respond. Please try again in a moment." };
    throw e;
  }
};

export async function checkoutAction(tier: string, kind: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("student");
  let url: string;
  try {
    url = await billing.startCheckout(user, { tier, kind });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(url); // Paystack's hosted checkout
}

export async function cancelAction(_: ActionState) {
  const user = await requireArea("student");
  const r = await friendly(() => billing.cancelSubscription(user), "Done. Your plan won't renew; you keep access until the end of the period.");
  revalidatePath("/app", "layout");
  return r;
}

export async function resumeAction(_: ActionState) {
  const user = await requireArea("student");
  const r = await friendly(() => billing.resumeSubscription(user), "Your plan will renew as normal.");
  revalidatePath("/app", "layout");
  return r;
}

export async function downgradeAction(tier: string, _: ActionState) {
  const user = await requireArea("student");
  const r = await friendly(() => billing.scheduleDowngrade(user, tier), "Switch scheduled for the end of your current period.");
  revalidatePath("/app", "layout");
  return r;
}

export async function manageCardAction(_: ActionState): Promise<ActionState> {
  const user = await requireArea("student");
  let url: string;
  try {
    url = await billing.manageCardLink(user);
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (e instanceof PaystackError) return { error: "Paystack didn't respond. Please try again in a moment." };
    throw e;
  }
  redirect(url);
}
