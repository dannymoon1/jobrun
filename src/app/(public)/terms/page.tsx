import { TERMS_VERSION, MIN_AGE } from "@/lib/legal";

export const metadata = { title: "Terms" };

// DRAFT: have a lawyer review before launch.
export default function Terms() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-12 leading-relaxed">
      <h1 className="text-3xl font-bold">Terms of use</h1>
      <p className="text-sm text-muted">Version {TERMS_VERSION}. Draft pending legal review.</p>
      <p>You must be {MIN_AGE} or older to create an account.</p>
      <p>Submit only your own work. Companies may review it if you apply or opt in to recruiter visibility.</p>
      <p>Paid plans renew monthly until cancelled; downgrades and cancellations take effect at the end of the paid period. Your progress and certificates are kept if your plan ends.</p>
    </article>
  );
}
