import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site-header";

export const metadata = { title: "Verify a certificate" };

export default async function VerifyLookup({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  if (code?.trim()) redirect(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 py-14">
        <h1 className="text-2xl font-bold">Verify a certificate</h1>
        <p className="mt-2 text-muted">Enter the code printed on the certificate, e.g. JR-ABCD-2345.</p>
        <form className="mt-6 flex gap-2" action="/verify">
          <input name="code" required placeholder="JR-XXXX-XXXX" className="input uppercase" aria-label="Certificate code" />
          <button className="btn-primary">Check</button>
        </form>
      </main>
      <SiteFooter />
    </>
  );
}
