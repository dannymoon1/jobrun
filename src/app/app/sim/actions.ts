"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireArea, requireUser } from "@/lib/auth/session";
import { toActionState, UserError, type ActionState } from "@/lib/errors";
import * as L from "@/server/learning";

export async function enrollAction(simId: string, slug: string, _: ActionState): Promise<ActionState> {
  const user = await requireUser();
  if (user.role !== "STUDENT") return { error: "Only student accounts can take simulations." };
  try {
    await L.enroll(user, simId);
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  redirect(`/app/sim/${slug}/1`);
}

export async function saveDraftAction(moduleId: string, draft: Record<string, string>) {
  const user = await requireArea("student");
  await L.saveDraft(user, moduleId, draft);
}

export async function submitQuizAction(moduleId: string, path: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("student");
  const answers: Record<string, string[]> = {};
  for (const [k, v] of form.entries()) {
    if (k.startsWith("q_") && typeof v === "string") (answers[k.slice(2)] ??= []).push(v);
  }
  let msg = "";
  const r = await toActionState(async () => {
    const res = await L.submitQuiz(user, moduleId, answers);
    msg = res.passed
      ? `You scored ${res.scorePct}%. Passed! ${res.certificateCode ? "You've finished the simulation." : "On to the next module."}`
      : `You scored ${res.scorePct}%. You need ${res.passMark}% to pass. Check the explanations below and try again.`;
  });
  revalidatePath(path);
  revalidatePath("/app", "layout");
  return r.error ? r : { ok: msg };
}

export async function submitWorkAction(moduleId: string, path: string, _: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireArea("student");
  let msg = "";
  const r = await toActionState(async () => {
    const res = await L.submitWork(user, moduleId, {
      text: form.get("text"),
      link: form.get("link"),
      file: form.get("file") as File | null,
    });
    msg = res.certificateCode ? "Submitted. That was the last module: you've finished!" : "Submitted. Compare your work with the model answer below.";
  });
  revalidatePath(path);
  revalidatePath("/app", "layout");
  return r.error ? r : { ok: msg };
}
