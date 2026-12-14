import Link from "next/link";
import { TierBadge } from "@/components/tier-badge";
import { difficultyLabel } from "@/lib/format";

export type SimCardData = {
  slug: string; title: string; summary: string; requiredTier: "FREE" | "PLUS" | "PRO";
  estimatedHours: number; difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"; skills: string[];
  companyName: string; state?: "locked" | "early" | "enrolled" | "completed" | null;
};

const stateLabel = {
  locked: ["🔒 Upgrade to start", "text-muted"],
  early: ["Pro early access", "text-accent"],
  enrolled: ["In progress", "text-brand"],
  completed: ["✓ Completed", "text-brand"],
} as const;

export function SimCard({ s }: { s: SimCardData }) {
  return (
    <Link href={`/simulations/${s.slug}`} className="card flex flex-col hover:border-brand">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">{s.companyName}</p>
        <TierBadge tier={s.requiredTier} />
      </div>
      <h2 className="mt-1 font-semibold">{s.title}</h2>
      <p className="mt-1 flex-1 text-sm text-muted">{s.summary}</p>
      <p className="mt-3 text-xs text-muted">
        {difficultyLabel[s.difficulty]} · about {s.estimatedHours} h · {s.skills.slice(0, 3).join(", ")}
      </p>
      {s.state && <p className={`mt-2 text-xs font-semibold ${stateLabel[s.state][1]}`}>{stateLabel[s.state][0]}</p>}
    </Link>
  );
}
