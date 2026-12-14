"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import * as J from "@/server/jobs";

const fields = (f: FormData) => Object.fromEntries(f);

export async function createJobAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("company");
  let id: string;
  try {
    id = await J.createJob(user, fields(form));
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(`/company/jobs/${id}`);
}

export async function updateJobAction(jobId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => J.updateJob(user, jobId, fields(form)), "Saved.");
  revalidatePath("/company/jobs", "layout");
  revalidatePath(`/jobs/${jobId}`);
  return r;
}

export async function jobStatusAction(jobId: string, status: "OPEN" | "CLOSED" | "DRAFT", _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => J.setJobStatus(user, jobId, status), status === "OPEN" ? "Published. Students can apply now." : status === "CLOSED" ? "Closed to new applications." : "Moved back to draft.");
  revalidatePath("/company", "layout");
  revalidatePath("/jobs", "layout");
  return r;
}

export async function deleteJobAction(jobId: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("company");
  const r = await toActionState(() => J.deleteDraftJob(user, jobId));
  if (r.error) return r;
  redirect("/company/jobs");
}

export async function applicationStatusAction(jobId: string, applicationId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => J.setApplicationStatus(user, applicationId, String(form.get("status") ?? "")), "Updated. The student has been emailed.");
  revalidatePath(`/company/jobs/${jobId}`);
  revalidatePath("/company");
  return r;
}
