"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import { applyToJob, withdrawApplication } from "@/server/jobs";

export async function applyAction(jobId: string, _: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(() => applyToJob(user, jobId, Object.fromEntries(form)), "Application sent. We'll email you when the company updates it.");
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/app/jobs");
  return r;
}

export async function withdrawAction(applicationId: string, _: ActionState) {
  const user = await requireArea("student");
  const r = await toActionState(() => withdrawApplication(user, applicationId), "Application withdrawn.");
  revalidatePath("/app/jobs");
  revalidatePath("/jobs", "layout");
  return r;
}
