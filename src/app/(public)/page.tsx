import Link from "next/link";

const steps = [
  { n: "1", t: "Pick a simulation", b: "Short, self-paced projects written by real Nigerian employers: banking, fintech, logistics, media and more." },
  { n: "2", t: "Do the work", b: "Read the brief, use the resources, hand in your answer. See a model answer straight after." },
  { n: "3", t: "Get seen", b: "Earn a verifiable certificate, build a portfolio, and apply to roles from the companies behind the work." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  return (
    <>
      {deleted && <p role="status" className="bg-brand-soft px-4 py-3 text-center text-sm text-brand">Your account and personal data have been deleted.</p>}
      <section className="bg-card">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:py-20">
          <p className="pill bg-brand-soft text-brand">Free to start · No experience needed</p>
          <h1 className="mt-4 max-w-2xl text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
            Try the job before you get the job.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Short, practical projects from real Nigerian employers. Finish one, earn a certificate anyone can verify, and apply to the company behind it.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signin" className="btn-primary px-5 py-3 text-base">Start for free</Link>
            <Link href="/simulations" className="btn-secondary px-5 py-3 text-base">Browse simulations</Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12">
        <h2 className="text-xl font-bold">How it works</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {steps.map((s) => (
            <li key={s.n} className="card">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft font-bold text-accent">{s.n}</span>
              <p className="mt-3 font-semibold">{s.t}</p>
              <p className="mt-1 text-sm text-muted">{s.b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <div className="card flex flex-col gap-4 bg-brand text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-lg font-semibold">Hiring interns or graduates?</p>
            <p className="text-sm text-white/80">Publish a simulation, see how people actually work, then hire from those who finish.</p>
          </div>
          <Link href="/for-companies" className="btn bg-white text-brand hover:bg-paper">For companies</Link>
        </div>
      </section>
    </>
  );
}
