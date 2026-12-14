/**
 * An error whose message is safe to show the user (validation, permission,
 * state conflicts). Anything else is treated as an internal error.
 */
export class UserError extends Error {
  constructor(message: string, readonly code: "invalid" | "forbidden" | "not_found" | "conflict" = "invalid") {
    super(message);
    this.name = "UserError";
  }
}

export type ActionState = { error?: string; ok?: string; fieldErrors?: Record<string, string> };

/** Run server logic from an action, turning UserErrors into form state. */
export async function toActionState(fn: () => Promise<unknown>, ok?: string): Promise<ActionState> {
  try {
    await fn();
    return ok ? { ok } : {};
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
}
