import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { OverviewForm } from "@/components/sim/overview-form";
import { requireArea } from "@/lib/auth/session";
import { createSimulationAction } from "../actions";

export const metadata = { title: "New simulation" };

export default async function NewSimulation() {
  await requireArea("company");
  return (
    <>
      <Link href="/company/simulations" className="text-sm text-brand">← Simulations</Link>
      <PageTitle title="New simulation" subtitle="Start with the overview. You'll add modules next." />
      <div className="card"><OverviewForm action={createSimulationAction} submitLabel="Create draft" /></div>
    </>
  );
}
