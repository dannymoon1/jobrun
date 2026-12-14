import Link from "next/link";
import { notFound } from "next/navigation";
import { SimulationPreview } from "@/components/sim/preview";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { loadOwnedTree } from "@/server/simulations";

export const metadata = { title: "Preview" };

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("company");
  const { id } = await params;
  const sim = await loadOwnedTree(user, id).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  const live = sim.status === "PUBLISHED" || sim.status === "ARCHIVED";
  return (
    <>
      <Link href={`/company/simulations/${id}`} className="text-sm text-brand">← Back to editing</Link>
      <p className="my-3 rounded-md bg-accent-soft p-3 text-sm">
        Preview with answers shown. Students won&rsquo;t see correct quiz answers or the model answer until after they submit.
      </p>
      <SimulationPreview sim={sim} tierToShow={live ? sim.requiredTier : sim.proposedTier} />
    </>
  );
}
