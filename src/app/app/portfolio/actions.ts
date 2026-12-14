"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import * as P from "@/server/portfolio";

const done = () => { revalidatePath("/app/portfolio"); revalidatePath("/p/[slug]", "page"); };

export async function publishAction(on: boolean, _: ActionState) {
  const user = await requireArea("student");
  const r = await toActionState(() => P.setPublished(user, on), on ? "Your portfolio is live." : "Your portfolio is private again.");
  done();
  return r;
}
export async function customSlugAction(_: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(() => P.setCustomSlug(user, form.get("slug")), "Custom link saved.");
  done();
  return r;
}
export async function addFromSubmissionAction(_: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(() => P.addSampleFromSubmission(user, Object.fromEntries(form)), "Added.");
  done();
  return r;
}
export async function addLinkAction(_: ActionState, form: FormData) {
  const user = await requireArea("student");
  const r = await toActionState(() => P.addSampleLink(user, Object.fromEntries(form)), "Added.");
  done();
  return r;
}
export async function removeSampleAction(id: string, _: ActionState) {
  const user = await requireArea("student");
  const r = await toActionState(() => P.removeSample(user, id));
  done();
  return r;
}
export async function moveSampleAction(id: string, dir: "up" | "down") {
  const user = await requireArea("student");
  await P.moveSample(user, id, dir);
  done();
}
