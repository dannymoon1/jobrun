import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CvEditor } from "@/components/cv/editor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { loadCvForEditing, TEMPLATES } from "@/server/cv";
import { deleteCvAction, saveCvAction } from "../actions";

export const metadata = { title: "Edit CV" };

export default async function EditCv({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("student");
  const { id } = await params;
  const data = await loadCvForEditing(user, id).catch((e) => { if (e instanceof UserError) notFound(); throw e; });
  if (data.level === "none") redirect(`/cv/${id}`);
  const templates = Object.entries(TEMPLATES).map(([tid, t]) => ({ id: tid, label: t.label, locked: t.pro && data.level !== "extra" }));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/app/cv" className="text-sm text-brand">← Your CVs</Link>
        <Link href={`/cv/${id}`} className="btn-secondary">View / print</Link>
      </div>
      <ActionForm action={saveCvAction.bind(null, id)} className="space-y-4">
        <CvEditor
          initial={data.cv.content}
          title={data.cv.title}
          template={data.cv.template}
          templates={templates}
          certificates={data.certificates.map((c) => ({ code: c.code, title: c.simulation.title, company: c.simulation.company.name }))}
        />
        <div className="sticky bottom-0 -mx-4 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <SubmitButton>Save CV</SubmitButton>
        </div>
      </ActionForm>
      <ActionForm action={deleteCvAction.bind(null, id)} confirm="Delete this CV? Applications you sent keep their status but lose the attached CV." className="mt-6">
        <SubmitButton variant="danger" pendingText="Deleting…">Delete CV</SubmitButton>
      </ActionForm>
    </div>
  );
}
