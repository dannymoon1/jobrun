"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import { syncPlanToPaystack, updateFeature, updatePlan } from "@/server/plans";

export async function updatePlanAction(planId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("admin");
  let needsSync = false;
  const r = await toActionState(async () => {
    needsSync = (await updatePlan(user, planId, Object.fromEntries(form))).needsSync;
  });
  revalidatePath("/", "layout");
  if (r.error) return r;
  return { ok: needsSync ? "Saved. Now create the Paystack plan so new subscribers pay the new price." : "Saved." };
}

export async function syncPlanAction(planId: string, _: ActionState) {
  const user = await requireArea("admin");
  const r = await toActionState(() => syncPlanToPaystack(user, planId), "Paystack plan created. New subscribers use it from now on.");
  revalidatePath("/admin/plans");
  return r;
}

export async function updateFeatureAction(featureId: string, _: ActionState, form: FormData) {
  const user = await requireArea("admin");
  const r = await toActionState(() => updateFeature(user, featureId, Object.fromEntries(form)), "Saved.");
  revalidatePath("/", "layout");
  return r;
}
