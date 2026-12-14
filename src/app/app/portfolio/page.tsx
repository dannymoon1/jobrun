import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Field } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import { UpgradeNote } from "@/components/upgrade-note";
import { brand } from "@/config/brand";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { loadPortfolioSettings } from "@/server/portfolio";
import { addFromSubmissionAction, addLinkAction, customSlugAction, moveSampleAction, publishAction, removeSampleAction } from "./actions";

export const metadata = { title: "Portfolio" };

export default async function Portfolio() {
  const user = await requireArea("student");
  const { profile, level, items, candidates } = await loadPortfolioSettings(user);
  const published = profile?.portfolioPublic ?? false;
  const slug = level === "custom_link" && profile?.portfolioSlug ? profile.portfolioSlug : profile?.portfolioDefaultSlug;

  return (
    <>
      <PageTitle title="Portfolio" subtitle="A public page to share on your CV, LinkedIn or WhatsApp. You choose what's on it." />

      <section className={`card mb-6 space-y-3 ${published ? "border-brand" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{published ? "Your portfolio is public" : "Your portfolio is private"}</p>
            {published && slug ? (
              <p className="text-sm"><Link href={`/p/${slug}`} className="break-all text-brand underline">{brand.domain}/p/{slug}</Link></p>
            ) : (
              <p className="text-sm text-muted">Publish it to get a link. It shows your profile, skills, certificates{level !== "basic" && " and the work samples you pick"}. Never your email.</p>
            )}
          </div>
          <ActionForm action={publishAction.bind(null, !published)} confirm={published ? "Make your portfolio private? The link will stop working." : undefined}>
            <SubmitButton variant={published ? "secondary" : "primary"} pendingText="Saving…">{published ? "Make private" : "Publish"}</SubmitButton>
          </ActionForm>
        </div>
        <p className="text-xs text-muted">Edit your headline, bio, skills and links on your <Link href="/app/profile" className="underline">profile</Link>.</p>
      </section>

      <section className="card mb-6">
        <h2 className="mb-2 font-semibold">Custom link</h2>
        {level === "custom_link" ? (
          <ActionForm action={customSlugAction} className="flex flex-wrap items-end gap-2">
            <div className="flex-1">
              <Field name="slug" label={`${brand.domain}/p/`} defaultValue={profile?.portfolioSlug} placeholder="your-name" maxLength={40} required />
            </div>
            <SubmitButton>Save link</SubmitButton>
          </ActionForm>
        ) : (
          <UpgradeNote plan="Pro">Choose a link like {brand.domain}/p/your-name with Pro.</UpgradeNote>
        )}
      </section>

      <section className="card">
        <h2 className="mb-1 font-semibold">Work samples</h2>
        {level === "basic" ? (
          <>
            <UpgradeNote>Show off your best simulation work and outside projects with Plus.</UpgradeNote>
            {items.length > 0 && <p className="mt-2 text-xs text-muted">You have {items.length} saved sample{items.length === 1 ? "" : "s"}. They&rsquo;ll show again when you upgrade.</p>}
          </>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">Up to 12. Written answers and links are shown in full; files can be downloaded.</p>
            {items.length > 0 && (
              <ul className="mb-4 divide-y divide-line">
                {items.map((it, i) => (
                  <li key={it.id} className="flex flex-wrap items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{it.title}</p>
                      <p className="truncate text-xs text-muted">{it.url ?? "From your simulation work"}{it.description && ` · ${it.description}`}</p>
                    </div>
                    <form action={moveSampleAction.bind(null, it.id, "up")}><button className="btn-ghost px-2 py-1" disabled={i === 0} aria-label="Move up">↑</button></form>
                    <form action={moveSampleAction.bind(null, it.id, "down")}><button className="btn-ghost px-2 py-1" disabled={i === items.length - 1} aria-label="Move down">↓</button></form>
                    <ActionForm action={removeSampleAction.bind(null, it.id)}><SubmitButton variant="ghost" pendingText="…" className="py-1 text-danger">Remove</SubmitButton></ActionForm>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <ActionForm action={addFromSubmissionAction} resetOnSuccess className="space-y-3 rounded-md border border-line p-4">
                <p className="text-sm font-semibold">From your simulation work</p>
                {candidates.length === 0 ? (
                  <p className="text-sm text-muted">Submit written, file or link work in a simulation to add it here.</p>
                ) : (
                  <>
                    <select name="submissionId" className="input" aria-label="Submission" required>
                      {candidates.map((c) => <option key={c.id} value={c.id}>{c.simTitle}: {c.moduleTitle} ({formatDate(c.createdAt)})</option>)}
                    </select>
                    <Field id="subDesc" name="description" label="What it shows" maxLength={500} />
                    <SubmitButton pendingText="Adding…">Add</SubmitButton>
                  </>
                )}
              </ActionForm>
              <ActionForm action={addLinkAction} resetOnSuccess className="space-y-3 rounded-md border border-line p-4">
                <p className="text-sm font-semibold">An outside project</p>
                <Field id="linkTitle" name="title" label="Title" required maxLength={120} />
                <Field id="linkUrl" name="url" label="Link" type="url" required placeholder="https://" maxLength={500} />
                <Field id="linkDesc" name="description" label="What it shows" maxLength={500} />
                <SubmitButton pendingText="Adding…">Add</SubmitButton>
              </ActionForm>
            </div>
          </>
        )}
      </section>
    </>
  );
}
