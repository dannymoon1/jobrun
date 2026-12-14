import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/forms";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { db } from "@/db";
import { consentRecords } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";
import { formatDate } from "@/lib/format";
import { deletionBlocker } from "@/server/privacy";
import { deleteAccountAction } from "./actions";

export const metadata = { title: "Privacy and your data" };

const consentLabel: Record<string, string> = {
  TERMS: "Terms of use", PRIVACY: "Privacy notice", RECRUITER_VISIBILITY: "Visible to recruiters", MARKETING_EMAIL: "Marketing emails",
};

export default async function Privacy() {
  const user = await requireUser();
  const [consents, blocker] = await Promise.all([
    db.query.consentRecords.findMany({ where: eq(consentRecords.userId, user.id), orderBy: desc(consentRecords.grantedAt) }),
    deletionBlocker(user.id),
  ]);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 py-10">
        <Link href={homeFor(user.role)} className="text-sm text-brand">← Back</Link>
        <h1 className="text-2xl font-bold">Privacy and your data</h1>
        <p className="text-muted">
          Under the Nigeria Data Protection Act 2023 you can get a copy of your data and ask us to delete it. Read the <Link href="/privacy" className="text-brand underline">privacy notice</Link>.
        </p>

        <section className="card space-y-2">
          <h2 className="font-semibold">Download your data</h2>
          <p className="text-sm text-muted">A file with your account, profile, progress, submissions, certificates, payments, applications and consents.</p>
          <a href="/api/account/export" className="btn-secondary">Download (JSON)</a>
        </section>

        <section className="card">
          <h2 className="mb-2 font-semibold">Your consent history</h2>
          {consents.length === 0 ? <p className="text-sm text-muted">No records.</p> : (
            <ul className="divide-y divide-line text-sm">
              {consents.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{consentLabel[c.type] ?? c.type} <span className="text-muted">(v{c.version})</span></span>
                  <span className="text-muted">given {formatDate(c.grantedAt)}{c.withdrawnAt && ` · withdrawn ${formatDate(c.withdrawnAt)}`}</span>
                </li>
              ))}
            </ul>
          )}
          {user.role === "STUDENT" && <p className="mt-2 text-xs text-muted">Change recruiter visibility on your <Link href="/app/profile" className="underline">profile</Link>.</p>}
        </section>

        <section className="card space-y-3 border-danger/30">
          <h2 className="font-semibold text-danger">Delete your account</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Your profile, progress, submissions, CVs, portfolio and applications are deleted straight away.</li>
            <li>Your certificates are deleted, so their verification links stop working.</li>
            <li>Any subscription is cancelled. Payment records are kept without your details, as tax law requires.</li>
            <li>This can&rsquo;t be undone. Download your data first if you want a copy.</li>
          </ul>
          {blocker ? (
            <p className="rounded-md bg-accent-soft p-3 text-sm">{blocker}</p>
          ) : (
            <ActionForm action={deleteAccountAction} className="flex flex-wrap items-end gap-2" confirm="Delete your account permanently?">
              <div className="flex-1">
                <label htmlFor="confirm" className="label">Type DELETE to confirm</label>
                <input id="confirm" name="confirm" required autoComplete="off" className="input" />
              </div>
              <SubmitButton variant="danger" pendingText="Deleting…">Delete my account</SubmitButton>
            </ActionForm>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
