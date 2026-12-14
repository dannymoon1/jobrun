"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import * as admin from "@/server/admin";

const fields = (f: FormData) => Object.fromEntries(f);

export async function decideCompanyAction(companyId: string, _: ActionState, form: FormData) {
  const user = await requireArea("admin");
  const decision = form.get("decision");
  const r = await toActionState(
    () => admin.decideCompany(user, companyId, fields(form)),
    decision === "verify" ? "Company verified." : "Company rejected. They've been emailed your note.",
  );
  revalidatePath("/admin", "layout");
  return r;
}

export async function approveAction(simId: string, _: ActionState, form: FormData) {
  const user = await requireArea("admin");
  const r = await toActionState(() => admin.approveSimulation(user, simId, fields(form)), "Approved and published.");
  revalidatePath("/admin", "layout");
  return r;
}

export async function requestChangesAction(simId: string, _: ActionState, form: FormData) {
  const user = await requireArea("admin");
  const r = await toActionState(() => admin.requestChanges(user, simId, fields(form)), "Sent back to the company.");
  revalidatePath("/admin", "layout");
  return r;
}

export async function changeTierAction(simId: string, _: ActionState, form: FormData) {
  const user = await requireArea("admin");
  const r = await toActionState(() => admin.changeTier(user, simId, fields(form)), "Tier changed and logged.");
  revalidatePath("/admin", "layout");
  return r;
}

export async function archiveAction(simId: string, archived: boolean, _: ActionState) {
  const user = await requireArea("admin");
  const r = await toActionState(() => admin.setArchived(user, simId, archived), archived ? "Archived." : "Restored.");
  revalidatePath("/admin", "layout");
  return r;
}
