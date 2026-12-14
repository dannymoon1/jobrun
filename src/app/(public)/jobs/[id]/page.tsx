import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Prose } from "@/components/prose";
import { getCurrentUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { loadPublicJob } from "@/server/jobs";
import { listCvs } from "@/server/cv";
import { applyAction } from "../actions";

export const dynamic = "force-dynamic";

const appLabel: Record<string, string> = {
  APPLIED: "Application sent", SHORTLISTED: "You've been shortlisted", INTERVIEW: "Interview stage",
  OFFERED: "You've received an offer", REJECTED: "Not progressing this time",
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const data = await loadPublicJob((await params).id, null);
  return { title: data ? `${data.job.title} at ${data.job.company.name}` : "Role" };
}

export default async function Job({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const data = await loadPublicJob(id, user);
  if (!data) notFound();
  const { job, open, application, completedSimulation } = data;
  const blocked = job.requireCompletion && !completedSimulation;
  const cvs = user?.role === "STUDENT" && !application && open ? await listCvs(user) : [];

  let action: React.ReactNode;
  if (application) {
    action = <p className="font-semibold text-brand">{appLabel[application.status]} · <Link href="/app/jobs" className="underline">Your applications</Link></p>;
  } else if (!open) {
    action = <p className="text-sm text-muted">This role is no longer taking applications.</p>;
  } else if (!user) {
    action = <Link href={`/signin?next=/jobs/${id}`} className="btn-primary">Sign in to apply</Link>;
  } else if (user.role !== "STUDENT") {
    action = <p className="text-sm text-muted">Sign in with a student account to apply.</p>;
  } else if (blocked) {
    action = (
      <div className="space-y-2">
        <p className="text-sm">{job.company.name} asks applicants to finish <strong>{job.simulation?.title}</strong> first.</p>
        <Link href={`/simulations/${job.simulation?.slug}`} className="btn-primary">Go to the simulation</Link>
      </div>
    );
  } else {
    action = (
      <ActionForm action={applyAction.bind(null, id)} className="space-y-3">
        <div>
          <label htmlFor="coverNote" className="label">A short note to {job.company.name} <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="coverNote" name="coverNote" rows={4} maxLength={2000} className="input" placeholder="Why this role, and what you'd bring." />
        </div>
        {cvs.length > 0 && (
          <div>
            <label htmlFor="cvDocumentId" className="label">Attach a CV <span className="font-normal text-muted">(optional)</span></label>
            <select id="cvDocumentId" name="cvDocumentId" className="input" defaultValue="">
              <option value="">No CV</option>
              {cvs.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
        )}
        <label className="flex gap-3 text-sm">
          <input type="checkbox" name="consent" required className="mt-1 h-4 w-4 shrink-0 accent-brand" />
          <span>Share my profile, email, certificates and my work on {job.company.name}&rsquo;s simulations with {job.company.name} for this application.</span>
        </label>
        <SubmitButton pendingText="Sending…">Apply</SubmitButton>
      </ActionForm>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/jobs" className="text-sm text-brand">← All roles</Link>
      <p className="mt-3 text-sm text-muted">{job.company.name}</p>
      <h1 className="text-3xl font-bold tracking-tight">{job.title}</h1>
      <p className="mt-2 text-muted">
        {job.type === "JOB" ? "Job" : "Internship"} · {job.location}{job.remote && " · remote/hybrid"}{job.salaryRange && ` · ${job.salaryRange}`}
        {job.closesAt && ` · closes ${formatDate(job.closesAt)}`}
      </p>

      {job.simulation && job.simulation.status === "PUBLISHED" && (
        <div className="card mt-6 border-accent/40 bg-accent-soft/50 text-sm">
          <p>
            <strong>{job.requireCompletion ? "Required" : "Recommended"}:</strong> complete{" "}
            <Link href={`/simulations/${job.simulation.slug}`} className="text-brand underline">{job.simulation.title}</Link>, set by {job.company.name}.
            {completedSimulation && " ✓ You've done it."}
          </p>
        </div>
      )}

      <div className="card mt-6">{action}</div>

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-semibold">About the role</h2>
        <Prose text={job.description} />
      </section>
      {job.requirements && (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-semibold">Requirements</h2>
          <Prose text={job.requirements} />
        </section>
      )}
      {job.company.about && (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-semibold">About {job.company.name}</h2>
          <p className="text-muted">{job.company.about}</p>
        </section>
      )}
    </div>
  );
}
