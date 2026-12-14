import Link from "next/link";
import { brand } from "@/config/brand";
import { Logo } from "@/components/logo";
import { formatDate } from "@/lib/format";
import { loadCertificate } from "@/server/learning";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const cert = await loadCertificate(decodeURIComponent((await params).code));
  return {
    title: cert ? `${cert.holderName}: ${cert.simulation.title}` : "Certificate not found",
    robots: { index: false }, // shareable by link, not listed in search engines
  };
}

/**
 * Public verification page. Shows only what's printed on the certificate:
 * name, simulation, company and date. Nothing else about the holder.
 */
export default async function VerifyCertificate({ params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await params).code).toUpperCase();
  const cert = await loadCertificate(code);

  if (!cert) {
    return (
      <main id="main" className="mx-auto max-w-md flex-1 px-4 py-20 text-center">
        <Logo />
        <h1 className="mt-6 text-2xl font-bold">No certificate found</h1>
        <p className="mt-2 text-muted">We couldn&rsquo;t find a certificate with the code <strong>{code}</strong>. Check it was typed exactly as printed.</p>
        <Link href="/verify" className="btn-secondary mt-6">Try another code</Link>
      </main>
    );
  }

  const valid = !cert.revokedAt;
  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 print:p-0">
      <div className={`mb-4 rounded-md p-3 text-sm print:hidden ${valid ? "bg-brand-soft text-brand" : "bg-danger-soft text-danger"}`}>
        {valid
          ? <>✓ Verified by {brand.name}. This certificate is genuine and was issued on {formatDate(cert.issuedAt)}.</>
          : <>✗ This certificate was revoked on {formatDate(cert.revokedAt!)} and is no longer valid.</>}
      </div>

      <article className="relative overflow-hidden rounded-lg border-2 border-brand bg-card p-8 text-center sm:p-12 print:border-4">
        <div className="absolute inset-x-0 top-0 h-2 bg-brand" aria-hidden />
        <div className="flex justify-center"><Logo href="/" /></div>
        <p className="mt-8 text-sm uppercase tracking-[0.2em] text-muted">Certificate of completion</p>
        <p className="mt-6 text-sm text-muted">This certifies that</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{cert.holderName}</h1>
        <p className="mt-4 text-sm text-muted">completed the job simulation</p>
        <p className="mt-2 text-xl font-semibold">{cert.simulation.title}</p>
        <p className="mt-1 text-muted">set by <strong className="text-ink">{cert.simulation.company.name}</strong></p>
        <div className="mx-auto mt-6 flex max-w-md flex-wrap justify-center gap-1.5">
          {cert.simulation.skills.map((s) => <span key={s} className="pill bg-brand-soft text-brand">{s}</span>)}
        </div>
        <div className="mt-10 grid gap-4 text-sm sm:grid-cols-2">
          <div><p className="text-muted">Issued</p><p className="font-semibold">{formatDate(cert.issuedAt)}</p></div>
          <div><p className="text-muted">Certificate code</p><p className="font-mono font-semibold">{cert.code}</p></div>
        </div>
        <p className="mt-8 text-xs text-muted">Verify at {brand.domain}/verify/{cert.code}</p>
      </article>

      <div className="mt-4 flex flex-wrap justify-center gap-2 print:hidden">
        <PrintButton />
        <Link href={`/simulations/${cert.simulation.slug}`} className="btn-secondary">About this simulation</Link>
      </div>
    </main>
  );
}
