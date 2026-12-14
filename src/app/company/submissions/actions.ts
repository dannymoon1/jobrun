"use server";

import { revalidatePath } from "next/cache";
import { requireArea } from "@/lib/auth/session";
import { toActionState, type ActionState } from "@/lib/errors";
import { saveReview } from "@/server/reviews";

export async function saveReviewAction(submissionId: string, _: ActionState, form: FormData) {
  const user = await requireArea("company");
  const r = await toActionState(() => saveReview(user, submissionId, Object.fromEntries(form)), "Review saved. The student can see it now.");
  revalidatePath("/company/submissions", "layout");
  return r;
}
