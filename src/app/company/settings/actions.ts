"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import { updateCompanyProfile, uploadVerificationDoc } from "@/server/companies";

export async function saveProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("company");
  let message = "Saved.";
  const res = await toActionState(async () => {
    const { reverified } = await updateCompanyProfile(user, Object.fromEntries(form));
    if (reverified) message = "Saved. Because you changed the company name or CAC number, our team will re-verify it.";
  });
  revalidatePath("/company", "layout");
  return res.error ? res : { ok: message };
}

export async function uploadDoc(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("company");
  const res = await toActionState(
    () => uploadVerificationDoc(user, form.get("document") as File | null),
    "Uploaded. We'll review it within 1–2 working days.",
  );
  revalidatePath("/company", "layout");
  return res;
}
