"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { onboard, type OnboardingState } from "./actions";

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-sm text-danger">{msg}</p> : null;
}

export function OnboardingForm({ initialKind, defaultName }: { initialKind: "student" | "company"; defaultName: string }) {
  const [kind, setKind] = useState(initialKind);
  const [state, action, pending] = useActionState<OnboardingState, FormData>(onboard, {});
  const e = state.errors ?? {};

  return (
    <form
      action={action}
      onSubmit={(e) => {
        // Submit manually so React doesn't clear the fields when there's an error.
        e.preventDefault();
        if (pending) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-5">
      <fieldset>
        <legend className="label">I am…</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["student", "company"] as const).map((k) => (
            <label key={k} className={`card cursor-pointer p-3 text-center text-sm font-semibold ${kind === k ? "border-brand bg-brand-soft text-brand" : ""}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {k === "student" ? "A student or graduate" : "Hiring for a company"}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="name" className="label">Your full name</label>
        <input id="name" name="name" defaultValue={defaultName} required className="input" autoComplete="name" />
        <Err msg={e.name} />
      </div>

      {kind === "student" ? (
        <>
          <div>
            <label htmlFor="school" className="label">School <span className="font-normal text-muted">(optional)</span></label>
            <input id="school" name="school" className="input" placeholder="e.g. University of Lagos" />
          </div>
          <div>
            <label htmlFor="course" className="label">Course <span className="font-normal text-muted">(optional)</span></label>
            <input id="course" name="course" className="input" placeholder="e.g. Economics" />
          </div>
          <label className="flex gap-3 text-sm">
            <input type="checkbox" name="recruiterOptIn" className="mt-1 h-4 w-4 accent-brand" />
            <span>
              <strong>Let recruiters find me.</strong> Verified companies can see my profile and completed work in candidate search. I can turn this off any time.
            </span>
          </label>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="companyName" className="label">Company name</label>
            <input id="companyName" name="companyName" required className="input" autoComplete="organization" />
            <Err msg={e.companyName} />
          </div>
          <div>
            <label htmlFor="website" className="label">Website <span className="font-normal text-muted">(optional)</span></label>
            <input id="website" name="website" type="url" className="input" placeholder="https://" />
            <Err msg={e.website} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="industry" className="label">Industry</label>
              <input id="industry" name="industry" className="input" placeholder="e.g. Fintech" />
            </div>
            <div>
              <label htmlFor="cacNumber" className="label">CAC number</label>
              <input id="cacNumber" name="cacNumber" className="input" placeholder="RC 1234567" />
              <Err msg={e.cacNumber} />
            </div>
          </div>
          <p className="text-sm text-muted">Our team verifies every company before its simulations or jobs go live.</p>
        </>
      )}

      <div className="space-y-3 border-t border-line pt-4 text-sm">
        <label className="flex gap-3">
          <input type="checkbox" name="ageConfirmed" required className="mt-1 h-4 w-4 accent-brand" />
          <span>I am 16 or older.</span>
        </label>
        <Err msg={e.ageConfirmed} />
        <label className="flex gap-3">
          <input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4 accent-brand" />
          <span>
            I accept the <Link href="/terms" className="text-brand underline" target="_blank">terms</Link> and have read the{" "}
            <Link href="/privacy" className="text-brand underline" target="_blank">privacy notice</Link>.
          </span>
        </label>
        <Err msg={e.acceptTerms} />
      </div>

      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Continue"}</button>
    </form>
  );
}
