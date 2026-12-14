import Link from "next/link";
import { Logo } from "./logo";
import { signOut } from "@/lib/auth";

type NavItem = { href: string; label: string };

/** Shell for signed-in areas. Nav scrolls horizontally on small screens. */
export function AppShell({
  home,
  nav,
  userLabel,
  areaLabel,
  children,
}: {
  home: string;
  nav: NavItem[];
  userLabel: string;
  areaLabel?: string;
  children: React.ReactNode;
}) {
  async function doSignOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }
  return (
    <>
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo href={home} />
            {areaLabel && <span className="pill bg-accent-soft text-accent">{areaLabel}</span>}
          </div>
          <form action={doSignOut} className="flex items-center gap-3">
            <span className="hidden max-w-48 truncate text-sm text-muted sm:inline">{userLabel}</span>
            <button className="btn-secondary py-1.5">Sign out</button>
          </form>
        </div>
        <nav aria-label="Main" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2 text-sm">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="btn-ghost shrink-0 py-1.5">
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="card text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
