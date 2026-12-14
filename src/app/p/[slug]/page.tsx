import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { Prose } from "@/components/prose";
import { brand } from "@/config/brand";
import { formatDate } from "@/lib/format";
import { loadPublicPortfolio } from "@/server/portfolio";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const p = await loadPublicPortfolio((await params).slug);
  return p
    ? { title: `${p.name}: portfolio`, description: p.profile.headline ?? undefined, alternates: { canonical: `/p/${p.canonical}` } }
    : { title: "Portfolio not found", robots: { index: false } };
}

export default async function PublicPortfolio({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await loadPublicPortfolio(slug);
  if (!p) notFound();
  if (slug !== slug.toLowerCase()) permanentRedirect(`/p/${slug.toLowerCase()}`);
  const pr = p.profile;
  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{p.name}</h1>
        {pr.headline && <p className="mt-1 text-lg text-muted">{pr.headline}</p>}
        <p className="mt-2 text-sm text-muted">{[pr.course, pr.school, pr.graduationYear && `class of ${pr.graduationYear}`, pr.state].filter(Boolean).join(" · ")}</p>
        <div className="mt-3 flex gap-3 text-sm">
          {pr.linkedinUrl && <a href={pr.linkedinUrl} rel="noopener noreferrer nofollow" target="_blank" className="text-brand underline">LinkedIn</a>}
          {pr.githubUrl && <a href={pr.githubUrl} rel="noopener noreferrer nofollow" target="_blank" className="text-brand underline">GitHub</a>}
        </div>
      </header>
      {pr.bio && <section className="mt-6"><Prose text={pr.bio} /></section>}
      {pr.skills.length > 0 && (
        <section className="mt-6 flex flex-wrap gap-1.5">{pr.skills.map((s) => <span key={s} className="pill bg-brand-soft text-brand">{s}</span>)}</section>
      )}

      {p.certificates.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Verified simulations</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {p.certificates.map((c) => (
              <li key={c.id}>
                <Link href={`/verify/${c.code}`} className="card block hover:border-brand">
                  <p className="font-semibold">{c.simulation.title}</p>
                  <p className="text-sm text-muted">{c.simulation.company.name} · {formatDate(c.issuedAt)}</p>
                  <p className="mt-1 text-xs text-brand">✓ Verified certificate</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.items.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Work samples</h2>
          <ul className="space-y-3">
            {p.items.map((it) => (
              <li key={it.id} className="card space-y-2">
                <p className="font-semibold">{it.title}</p>
                {it.description && <p className="text-sm text-muted">{it.description}</p>}
                {it.url && <a href={it.url} rel="noopener noreferrer nofollow" target="_blank" className="break-all text-sm text-brand underline">{it.url}</a>}
                {it.submission?.textAnswer && (
                  <details className="text-sm"><summary className="cursor-pointer text-brand">Read it</summary><Prose text={it.submission.textAnswer} className="mt-2" /></details>
                )}
                {it.submission?.linkUrl && <a href={it.submission.linkUrl} rel="noopener noreferrer nofollow" target="_blank" className="break-all text-sm text-brand underline">{it.submission.linkUrl}</a>}
                {it.submission?.fileKey && <a href={`/api/portfolio-files/${it.id}`} className="text-sm text-brand underline">Download {it.submission.fileName ?? "file"}</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-12 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
        <span>Portfolio on</span>
        <Logo />
      </footer>
      <p className="sr-only">{brand.name}</p>
    </main>
  );
}
