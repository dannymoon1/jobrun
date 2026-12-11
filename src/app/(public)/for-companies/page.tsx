import Link from "next/link";

export const metadata = { title: "For companies" };

export default function ForCompanies() {
  const points = [
    ["Build a simulation", "Turn a real task from your team into 3–6 short modules: quizzes, written answers, uploads or code links."],
    ["Get verified", "Our team checks your company details before anything goes live, so students can trust every listing."],
    ["Hire from results", "See enrolments and submissions, score work with your rubric, and shortlist people who opted in."],
  ];
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-bold tracking-tight">Find talent by watching them work</h1>
      <p className="mt-3 text-muted">Free for verified companies while we grow.</p>
      <div className="mt-8 grid gap-4">
        {points.map(([t, b]) => (
          <div key={t} className="card">
            <p className="font-semibold">{t}</p>
            <p className="mt-1 text-sm text-muted">{b}</p>
          </div>
        ))}
      </div>
      <Link href="/signin?as=company" className="btn-primary mt-8">Create a company account</Link>
    </div>
  );
}
