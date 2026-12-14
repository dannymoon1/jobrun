import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";
import { Logo } from "./logo";

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Logo />
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/simulations" className="btn-ghost hidden sm:inline-flex">Simulations</Link>
          <Link href="/jobs" className="btn-ghost hidden sm:inline-flex">Jobs</Link>
          <Link href="/pricing" className="btn-ghost hidden sm:inline-flex">Pricing</Link>
          <Link href="/for-companies" className="btn-ghost hidden sm:inline-flex">For companies</Link>
          {user ? (
            <Link href={user.onboardedAt || user.role === "ADMIN" ? homeFor(user.role) : "/onboarding"} className="btn-primary">Dashboard</Link>
          ) : (
            <Link href="/signin" className="btn-primary">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line bg-card">
      <nav aria-label="Footer" className="mx-auto flex max-w-5xl flex-wrap gap-x-5 gap-y-1 px-4 py-6 text-sm text-muted [&_a]:inline-block [&_a]:py-1.5">
        <Link href="/simulations">Simulations</Link>
        <Link href="/jobs">Jobs</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/for-companies">For companies</Link>
        <Link href="/verify">Verify a certificate</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/help">Help centre</Link>
        <span className="ml-auto py-1.5">Made in Lagos</span>
      </nav>
    </footer>
  );
}
