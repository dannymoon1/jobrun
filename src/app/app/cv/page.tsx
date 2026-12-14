import Link from "next/link";
import { EmptyState, PageTitle } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { UpgradeNote } from "@/components/upgrade-note";
import { featureOn, getPlanFeatures } from "@/lib/access/features";
import { getUserTier } from "@/lib/access/user-tier";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { listCvs, TEMPLATES, type TemplateId } from "@/server/cv";
import { createCvAction } from "./actions";

export const metadata = { title: "CV builder" };

export default async function Cvs() {
  const user = await requireArea("student");
  const [cvs, features] = await Promise.all([listCvs(user), getPlanFeatures(await getUserTier(user.id))]);
  const on = featureOn(features.cv_builder);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="CV builder" subtitle="Starts from your profile and certificates. Print or save as PDF, or attach it when you apply." />
        {on && cvs.length < 5 && (
          <ActionForm action={createCvAction.bind(null, "classic")}><SubmitButton pendingText="Creating…">New CV</SubmitButton></ActionForm>
        )}
      </div>
      {!on && <div className="mb-4"><UpgradeNote>Build a clean, employer-ready CV with Plus. Pro adds two more templates.</UpgradeNote></div>}
      {cvs.length === 0 ? (
        on && <EmptyState title="No CVs yet" body="We'll fill in what we already know about you." />
      ) : (
        <ul className="space-y-2">
          {cvs.map((c) => (
            <li key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{c.title}</p>
                <p className="text-sm text-muted">{TEMPLATES[c.template as TemplateId]?.label ?? "Classic"} · updated {formatDate(c.updatedAt)}</p>
              </div>
              <div className="flex gap-2">
                <Link href={`/cv/${c.id}`} className="btn-secondary">View / print</Link>
                {on && <Link href={`/app/cv/${c.id}`} className="btn-primary">Edit</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!on && cvs.length > 0 && <p className="mt-3 text-xs text-muted">Your CVs are kept. You can still view and print them; editing needs Plus.</p>}
    </>
  );
}
