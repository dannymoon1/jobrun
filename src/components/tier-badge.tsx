import { tierLabel } from "@/lib/format";

const styles = {
  FREE: "bg-brand-soft text-brand",
  PLUS: "bg-accent-soft text-accent",
  PRO: "bg-ink text-white",
} as const;

export function TierBadge({ tier }: { tier: keyof typeof styles }) {
  return <span className={`pill ${styles[tier]}`}>{tierLabel[tier]}</span>;
}
