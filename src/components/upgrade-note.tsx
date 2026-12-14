import Link from "next/link";

export function UpgradeNote({ children, plan = "Plus" }: { children: React.ReactNode; plan?: "Plus" | "Pro" }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/40 bg-accent-soft p-4 text-sm">
      <p>{children}</p>
      <Link href={`/app/billing?plan=${plan === "Pro" ? "PRO" : "PLUS"}`} className="btn-primary py-1.5">See {plan}</Link>
    </div>
  );
}
