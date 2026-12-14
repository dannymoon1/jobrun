"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import * as sims from "@/server/simulations";

/**
 * Thin wrappers: authenticate, call server logic (which re-checks ownership
 * and state), refresh the page. Ids arrive via .bind(), never trusted alone.
 */
const fields = (form: FormData) => Object.fromEntries(form);
const refresh = (simId: string) => revalidatePath(`/company/simulations/${simId}`, "layout");

export async function createSimulationAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("company");
  let id: string;
  try {
    id = await sims.createSimulation(user, fields(form));
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(`/company/simulations/${id}`);
}

export async function updateOverviewAction(simId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.updateOverview(user, simId, fields(form)), "Overview saved.");
  refresh(simId);
  return r;
}

export async function addModuleAction(simId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("company");
  let moduleId: string;
  try {
    moduleId = await sims.addModule(user, simId, fields(form));
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(`/company/simulations/${simId}/modules/${moduleId}`);
}

export async function moveModuleAction(simId: string, moduleId: string, direction: "up" | "down") {
  const user = await requireArea("company");
  await sims.moveModule(user, moduleId, direction).catch((e) => { if (!(e instanceof UserError)) throw e; });
  refresh(simId);
}

export async function deleteModuleAction(simId: string, moduleId: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.deleteModule(user, moduleId));
  if (r.error) return r;
  refresh(simId);
  redirect(`/company/simulations/${simId}`);
}

export async function updateModuleAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.updateModule(user, moduleId, fields(form)), "Module saved.");
  refresh(simId);
  return r;
}

export async function addLinkAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.addLinkResource(user, moduleId, fields(form)), "Link added.");
  refresh(simId);
  return r;
}

export async function addFileAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(
    () =>
      sims.addFileResource(
        user,
        moduleId,
        { title: form.get("title"), downloadable: form.get("downloadable") },
        form.get("file") as File | null,
      ),
    "File uploaded.",
  );
  refresh(simId);
  return r;
}

export async function deleteResourceAction(simId: string, resourceId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.deleteResource(user, resourceId));
  refresh(simId);
  return r;
}

export async function updateTaskAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.updateTask(user, moduleId, fields(form)), "Task saved.");
  refresh(simId);
  return r;
}

export async function addQuestionAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.addQuestion(user, moduleId, fields(form)), "Question added.");
  refresh(simId);
  return r;
}

export async function updateQuestionAction(simId: string, questionId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.updateQuestion(user, questionId, fields(form)), "Question saved.");
  refresh(simId);
  return r;
}

export async function deleteQuestionAction(simId: string, questionId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.deleteQuestion(user, questionId));
  refresh(simId);
  return r;
}

export async function addCriterionAction(simId: string, moduleId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.addCriterion(user, moduleId, fields(form)), "Criterion added.");
  refresh(simId);
  return r;
}

export async function updateCriterionAction(simId: string, criterionId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.updateCriterion(user, criterionId, fields(form)), "Saved.");
  refresh(simId);
  return r;
}

export async function deleteCriterionAction(simId: string, criterionId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.deleteCriterion(user, criterionId));
  refresh(simId);
  return r;
}

export async function submitAction(simId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.submitForApproval(user, simId), "Submitted. We'll review it within 2 working days.");
  refresh(simId);
  return r;
}

export async function withdrawAction(simId: string, _: ActionState) {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.withdrawSubmission(user, simId), "Withdrawn. You can edit it again.");
  refresh(simId);
  return r;
}

export async function deleteDraftAction(simId: string, _: ActionState): Promise<ActionState> {
  const user = await requireArea("company");
  const r = await toActionState(() => sims.deleteDraft(user, simId));
  if (r.error) return r;
  revalidatePath("/company/simulations");
  redirect("/company/simulations");
}
