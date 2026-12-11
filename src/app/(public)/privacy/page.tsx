import { brand } from "@/config/brand";
import { PRIVACY_VERSION } from "@/lib/legal";

export const metadata = { title: "Privacy" };

// DRAFT: have a Nigerian data-protection lawyer review before launch.
export default function Privacy() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-12 leading-relaxed">
      <h1 className="text-3xl font-bold">Privacy notice</h1>
      <p className="text-sm text-muted">Version {PRIVACY_VERSION}. Draft pending legal review.</p>
      <p>{brand.legalEntity} processes your personal data under the Nigeria Data Protection Act 2023 (NDPA).</p>
      <h2 className="text-xl font-semibold">What we collect</h2>
      <p>Your name, email, profile details you add, your work on simulations, and payment records. Card details are handled by Paystack; we never see or store them.</p>
      <h2 className="text-xl font-semibold">Who sees it</h2>
      <p>Companies only see your profile and work if you apply to one of their roles, or if you switch on “Visible to recruiters”. You can switch that off at any time.</p>
      <h2 className="text-xl font-semibold">Your rights</h2>
      <p>You can download a copy of your data and delete your account from your privacy settings. Deletion removes your personal data within 30 days; anonymised payment records are kept for tax law.</p>
      <p>Questions: {brand.supportEmail}</p>
    </article>
  );
}
