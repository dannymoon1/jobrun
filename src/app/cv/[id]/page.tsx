import Link from "next/link";
import { notFound } from "next/navigation";
import { CvDocument } from "@/components/cv/render";
import { PrintButton } from "@/app/verify/[code]/print-button";
import { requireUser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { loadCvForViewing } from "@/server/cv";

export const metadata = { title: "CV", robots: { index: false } };

export default async function ViewCv({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireUser();
  const { id } = await params;
  const cv = await loadCvForViewing(viewer, id).catch((e) => { if (e instanceof UserError) notFound(); throw e; });
  return (
    <main id="main" className="flex-1 bg-paper py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4 print:hidden">
        {cv.isOwner ? <Link href="/app/cv" className="text-sm text-brand">← Your CVs</Link> : <span className="text-sm text-muted">Shared with you through an application</span>}
        <div className="flex gap-2">
          {cv.isOwner && <Link href={`/app/cv/${id}`} className="btn-secondary">Edit</Link>}
          <PrintButton />
        </div>
      </div>
      <div className="mx-auto max-w-[210mm] shadow-sm print:shadow-none">
        <CvDocument cv={cv.content} template={cv.template} certificates={cv.certificates} />
      </div>
      <p className="mx-auto mt-3 max-w-[210mm] px-4 text-xs text-muted print:hidden">Tip: in the print dialog choose “Save as PDF” and turn off headers and footers.</p>
    </main>
  );
}
