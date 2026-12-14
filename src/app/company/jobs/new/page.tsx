import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { JobForm } from "@/components/job-form";
import { requireArea } from "@/lib/auth/session";
import { ownedPublishedSimulations } from "@/server/jobs";
import { createJobAction } from "../actions";

export const metadata = { title: "Post a role" };

export default async function NewJob() {
  const user = await requireArea("company");
  const sims = await ownedPublishedSimulations(user.companyId!);
  return (
    <>
      <Link href="/company/jobs" className="text-sm text-brand">← Jobs</Link>
      <PageTitle title="Post a role" subtitle="It's saved as a draft. Publish when you're ready." />
      <div className="card"><JobForm action={createJobAction} sims={sims} submitLabel="Save draft" /></div>
    </>
  );
}
