import { eq } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { Field, TextArea } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { db } from "@/db";
import { studentProfiles } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";
import { saveProfileAction, visibilityAction } from "./actions";

export const metadata = { title: "Profile" };

export default async function Profile() {
  const user = await requireArea("student");
  const p = await db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, user.id) });
  const visible = p?.recruiterOptIn ?? false;
  return (
    <>
      <PageTitle title="Profile" subtitle="Companies see this when you apply, or when you're visible to recruiters." />

      <section className={`card mb-6 ${visible ? "border-brand" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{visible ? "Visible to recruiters" : "Hidden from recruiters"}</p>
            <p className="text-sm text-muted">
              {visible
                ? "Verified companies can find you in candidate search and see your profile, certificates and work on their own simulations. They don't see your email unless you apply."
                : "Only companies you apply to can see your profile."}
            </p>
          </div>
          <ActionForm action={visibilityAction.bind(null, !visible)}>
            <SubmitButton variant={visible ? "secondary" : "primary"} pendingText="Saving…">{visible ? "Hide me" : "Make me visible"}</SubmitButton>
          </ActionForm>
        </div>
      </section>

      <section className="card">
        <ActionForm action={saveProfileAction} className="space-y-4">
          <Field name="name" label="Full name" required defaultValue={user.name} maxLength={80} />
          <Field name="headline" label="Headline" defaultValue={p?.headline} maxLength={120} placeholder="e.g. Economics graduate interested in banking operations" />
          <TextArea name="bio" label="About you" defaultValue={p?.bio} rows={4} maxLength={1500} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="school" label="School" defaultValue={p?.school} maxLength={120} />
            <Field name="course" label="Course" defaultValue={p?.course} maxLength={120} />
            <Field name="graduationYear" label="Graduation year" type="number" min={1990} max={2040} defaultValue={p?.graduationYear} />
            <Field name="state" label="State" defaultValue={p?.state} maxLength={40} placeholder="e.g. Lagos" />
          </div>
          <Field name="skills" label="Skills" defaultValue={p?.skills.join(", ")} maxLength={400} hint="Comma-separated. Skills from completed simulations are added automatically in search." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="linkedinUrl" label="LinkedIn" type="url" defaultValue={p?.linkedinUrl} placeholder="https://linkedin.com/in/…" />
            <Field name="githubUrl" label="GitHub" type="url" defaultValue={p?.githubUrl} placeholder="https://github.com/…" />
          </div>
          <SubmitButton>Save profile</SubmitButton>
        </ActionForm>
      </section>
      <p className="mt-4 text-sm"><a href="/account/privacy" className="text-brand underline">Privacy, data download and account deletion</a></p>
    </>
  );
}
