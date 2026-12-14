"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import * as CV from "@/server/cv";

export async function createCvAction(template: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("student");
  let id: string;
  try {
    id = await CV.createCv(user, template);
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(`/app/cv/${id}`);
}

export async function saveCvAction(id: string, _: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(
    () => CV.updateCv(user, id, { title: form.get("title"), template: form.get("template"), content: form.get("content") }),
    "Saved.",
  );
  revalidatePath("/app/cv");
  return r;
}

export async function deleteCvAction(id: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("student");
  const r = await toActionState(() => CV.deleteCv(user, id));
  if (r.error) return r;
  redirect("/app/cv");
}
