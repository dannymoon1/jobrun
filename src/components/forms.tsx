"use client";

import { createContext, startTransition, useActionState, useContext, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/errors";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

const PendingContext = createContext<boolean | null>(null);

/**
 * A form wired to a server action, with inline error/success messages.
 *
 * With JavaScript, we submit manually so React doesn't reset the fields after
 * the action: a validation error must never wipe what the person typed (or
 * silently revert a select). Without JavaScript it falls back to a plain POST.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(async (prev: ActionState, data: FormData) => {
    const next = await action(prev, data);
    if (resetOnSuccess && next.ok && !next.error) ref.current?.reset();
    return next;
  }, {});

  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (confirm && !window.confirm(confirm)) return;
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(data));
      }}
    >
      <PendingContext value={pending}>{children}</PendingContext>
      <FormMessage state={state} />
    </form>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>;
  if (state.ok) return <p role="status" className="mt-2 text-sm text-brand">{state.ok}</p>;
  return null;
}

export function SubmitButton({
  children,
  pendingText = "Saving…",
  variant = "primary",
  className = "",
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  className?: string;
}) {
  const fromContext = useContext(PendingContext);
  const { pending: fromForm } = useFormStatus();
  const pending = fromContext ?? fromForm;
  const cls = {
    primary: "btn-primary",
    secondary: "btn-secondary",
    ghost: "btn-ghost",
    danger: "btn border border-danger/30 bg-card text-danger hover:bg-danger-soft",
  }[variant];
  return (
    <button className={`${cls} ${className}`} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
