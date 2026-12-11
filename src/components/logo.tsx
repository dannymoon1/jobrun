import Link from "next/link";
import { brand } from "@/config/brand";

/** Text wordmark with a simple mark: no image request needed. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-bold text-ink" aria-label={`${brand.name} home`}>
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <rect width="26" height="26" rx="6" fill="var(--color-brand)" />
        <path d="M8 17.5c1.2 1.3 2.6 2 4.2 2 2.6 0 4.3-1.7 4.3-4.6V6.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="16.5" cy="6.5" r="1.9" fill="var(--color-accent)" />
      </svg>
      <span className="text-lg tracking-tight">{brand.name}</span>
    </Link>
  );
}
