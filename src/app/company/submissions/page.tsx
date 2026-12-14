import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { listSubmissions } from "@/server/reviews";

export const metadata = { title: "Submissions" };

const typeLabel = { WRITTEN: "Written", FILE_UPLOAD: "File", LINK_CODE: "Link", QUIZ: "Quiz" } as const;

export default async function Submissions({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireArea("company");
  const tab = (await searchParams).tab === "reviewed" ? "reviewed" : "pending";
  const rows = await listSubmissions(user, tab);
  return (
    <>
      <PageTitle title="Submissions" subtitle="Score student work against your rubric. Quizzes are marked automatically." />
      <nav className="mb-4 flex gap-1 text-sm">
        <Link href="/company/submissions" className={tab === "pending" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>To review</Link>
        <Link href="/company/submissions?tab=reviewed" className={tab === "reviewed" ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Reviewed</Link>
      </nav>
      <p className="mb-4 text-xs text-muted">
        Students are shown by name only if they&rsquo;ve opted in to recruiter visibility or applied to one of your roles. Otherwise you see a code.
      </p>
      {rows.length === 0 ? (
        <p className="card text-sm text-muted">{tab === "pending" ? "Nothing waiting for review." : "No reviews yet."}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/company/submissions/${s.id}`} className="card flex flex-wrap items-center justify-between gap-2 hover:border-brand">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.student}</p>
                  <p className="truncate text-sm text-muted">{s.simTitle} · module {s.moduleOrder}: {s.moduleTitle}</p>
                </div>
                <div className="text-right text-xs text-muted">
                  <p>{typeLabel[s.taskType]}{s.attempt > 1 ? ` · attempt ${s.attempt}` : ""}</p>
                  <p>{formatDate(s.createdAt)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
