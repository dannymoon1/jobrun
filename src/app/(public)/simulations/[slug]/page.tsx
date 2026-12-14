import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Prose } from "@/components/prose";
import { TierBadge } from "@/components/tier-badge";
import { getCurrentUser } from "@/lib/auth/session";
import { difficultyLabel, formatDate, tierLabel } from "@/lib/format";
import { loadSimulationForStudent } from "@/server/learning";
import { enrollAction } from "@/app/app/sim/actions";
import { db } from "@/db";
import { certificates } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const data = await loadSimulationForStudent(null, (await params).slug);
  return { title: data?.sim.title ?? "Simulation", description: data?.sim.summary };
}

export default async function SimulationDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const data = await loadSimulationForStudent(user, slug);
  if (!data) notFound();
  const { sim, access, enrollment, completedModuleIds } = data;
  const nextModule = sim.modules.find((m) => !completedModuleIds.has(m.id)) ?? sim.modules[0];
  const cert = enrollment?.completedAt
    ? await db.query.certificates.findFirst({ where: eq(certificates.enrollmentId, enrollment.id), columns: { code: true } })
    : null;
  const totalMins = sim.modules.reduce((a, m) => a + m.estimatedMins, 0);

  let cta: React.ReactNode;
  if (!user) {
    cta = <Link href={`/signin?next=/simulations/${slug}`} className="btn-primary w-full sm:w-auto">Sign in to start, free</Link>;
  } else if (user.role !== "STUDENT") {
    cta = <p className="text-sm text-muted">Sign in with a student account to take simulations.</p>;
  } else if (access.completed) {
    cta = (
      <div className="flex flex-wrap gap-2">
        <Link href={`/app/sim/${slug}/1`} className="btn-secondary">Review your work</Link>
        {cert && <Link href={`/verify/${cert.code}`} className="btn-primary">View certificate</Link>}
      </div>
    );
  } else if (enrollment && access.canWork) {
    cta = <Link href={`/app/sim/${slug}/${nextModule.order}`} className="btn-primary">Continue: module {nextModule.order}</Link>;
  } else if (enrollment) {
    cta = (
      <div className="space-y-2">
        <p className="text-sm">Your progress is saved ({completedModuleIds.size} of {sim.modules.length} modules). Renew {tierLabel[access.neededTier]} to carry on.</p>
        <Link href="/app/billing" className="btn-primary">Upgrade to {tierLabel[access.neededTier]}</Link>
      </div>
    );
  } else if (access.canEnroll) {
    cta = (
      <ActionForm action={enrollAction.bind(null, sim.id, slug)}>
        <SubmitButton pendingText="Starting…">Start simulation</SubmitButton>
      </ActionForm>
    );
  } else if (access.reason === "early_access") {
    cta = (
      <div className="space-y-2">
        <p className="text-sm">New: Pro members get it first{sim.earlyAccessUntil ? `, until ${formatDate(sim.earlyAccessUntil)}` : ""}.</p>
        <Link href="/app/billing" className="btn-primary">Get Pro</Link>
      </div>
    );
  } else {
    cta = (
      <div className="space-y-2">
        <p className="text-sm">This simulation is part of the {tierLabel[access.neededTier]} plan.</p>
        <Link href="/app/billing" className="btn-primary">Upgrade to {tierLabel[access.neededTier]}</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/simulations" className="text-sm text-brand">← All simulations</Link>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>{sim.company.name}</span>·<span>{difficultyLabel[sim.difficulty]}</span>·<span>about {sim.estimatedHours} h</span>
        <TierBadge tier={sim.requiredTier} />
      </div>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{sim.title}</h1>
      <p className="mt-2 text-lg text-muted">{sim.summary}</p>

      <div className="card mt-6">{cta}</div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">What you&rsquo;ll do</h2>
        <Prose text={sim.overview} />
        <div className="mt-4 flex flex-wrap gap-1.5">
          {sim.skills.map((s) => <span key={s} className="pill bg-brand-soft text-brand">{s}</span>)}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">{sim.modules.length} modules · about {Math.round(totalMins / 6) / 10} hours</h2>
        <ol className="space-y-2">
          {sim.modules.map((m) => (
            <li key={m.id} className="card flex items-center gap-3 p-4">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${completedModuleIds.has(m.id) ? "bg-brand text-white" : "bg-brand-soft text-brand"}`}>
                {completedModuleIds.has(m.id) ? "✓" : m.order}
              </span>
              <span className="flex-1">{m.title}</span>
              <span className="text-xs text-muted">{m.estimatedMins} min</span>
            </li>
          ))}
        </ol>
      </section>

      {sim.company.about && (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">About {sim.company.name}</h2>
          <p className="text-muted">{sim.company.about}</p>
        </section>
      )}
    </div>
  );
}
