import { eq } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { Field, TextArea } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { CompanyStatusBadge } from "@/components/status-badge";
import { db } from "@/db";
import { companies } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { UPLOAD_RULES } from "@/lib/storage/files";
import { saveProfile, uploadDoc } from "./actions";

export const metadata = { title: "Company settings" };

export default async function CompanySettings() {
  const user = await requireArea("company");
  const c = await db.query.companies.findFirst({ where: eq(companies.id, user.companyId!) });
  if (!c) return null;
  const canUpload = c.verificationStatus !== "VERIFIED";

  return (
    <>
      <PageTitle title="Company settings" />

      <section className="card mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Verification</h2>
          <CompanyStatusBadge status={c.verificationStatus} />
        </div>
        {c.verificationStatus === "VERIFIED" && c.verifiedAt && (
          <p className="mt-2 text-sm text-muted">Verified on {formatDate(c.verifiedAt)}.</p>
        )}
        {c.verificationStatus === "REJECTED" && c.verificationNote && (
          <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-danger">Reviewer&rsquo;s note: {c.verificationNote}</p>
        )}
        {c.verificationDocKey && (
          <p className="mt-3 text-sm">
            <a className="text-brand underline" href={`/api/files/verification/${c.id}`}>View the document you uploaded</a>
          </p>
        )}
        {canUpload && (
          <ActionForm action={uploadDoc} className="mt-4 space-y-3">
            <p className="text-sm text-muted">
              Upload your CAC certificate of incorporation (PDF, PNG or JPEG, up to {UPLOAD_RULES.verification.maxMb} MB).
              Make sure the RC/BN number below matches it.
            </p>
            <input type="file" name="document" required accept=".pdf,.png,.jpg,.jpeg" className="block w-full text-sm" />
            <SubmitButton pendingText="Uploading…">
              {c.verificationDocKey ? "Upload a new document" : "Upload and request verification"}
            </SubmitButton>
          </ActionForm>
        )}
      </section>

      <p className="mb-6 text-sm"><a href="/account/privacy" className="text-brand underline">Your personal data and account</a></p>

      <section className="card">
        <h2 className="mb-4 font-semibold">Company details</h2>
        <ActionForm action={saveProfile} className="space-y-4">
          <Field name="name" label="Company name" required defaultValue={c.name} maxLength={120} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="cacNumber" label="CAC number" defaultValue={c.cacNumber} placeholder="RC1234567" maxLength={20}
              hint={c.verificationStatus === "VERIFIED" ? "Changing this sends your company back for verification." : undefined} />
            <Field name="industry" label="Industry" defaultValue={c.industry} maxLength={80} />
          </div>
          <Field name="website" label="Website" type="url" defaultValue={c.website} placeholder="https://" maxLength={200} />
          <TextArea name="about" label="About the company" defaultValue={c.about} maxLength={1500}
            hint="Shown to students on your simulations and job posts." />
          <SubmitButton>Save details</SubmitButton>
        </ActionForm>
      </section>
    </>
  );
}
