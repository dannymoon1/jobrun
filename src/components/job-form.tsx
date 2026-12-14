import { Field, Select, TextArea } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import type { ActionState } from "@/lib/errors";

type Job = {
  title?: string; type?: string; location?: string; remote?: boolean; description?: string; requirements?: string | null;
  salaryRange?: string | null; simulationId?: string | null; requireCompletion?: boolean; closesAt?: Date | null;
};

export function JobForm({
  action, sims, job = {}, submitLabel,
}: { action: (s: ActionState, f: FormData) => Promise<ActionState>; sims: { id: string; title: string }[]; job?: Job; submitLabel: string }) {
  const closes = job.closesAt ? job.closesAt.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" }) : "";
  return (
    <ActionForm action={action} className="space-y-4">
      <Field name="title" label="Role title" required defaultValue={job.title} maxLength={120} placeholder="e.g. Operations Intern" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Select name="type" label="Type" defaultValue={job.type ?? "INTERNSHIP"} options={[{ value: "INTERNSHIP", label: "Internship" }, { value: "JOB", label: "Job" }]} />
        <Field name="location" label="Location" required defaultValue={job.location} maxLength={80} placeholder="e.g. Lagos" />
        <Field name="closesAt" label="Closing date" type="date" defaultValue={closes} />
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remote" defaultChecked={job.remote} className="h-4 w-4 accent-brand" /> Remote or hybrid</label>
      <TextArea name="description" label="Description" required rows={6} maxLength={8000} defaultValue={job.description} />
      <TextArea name="requirements" label="Requirements" rows={3} maxLength={4000} defaultValue={job.requirements} />
      <Field name="salaryRange" label="Pay" maxLength={80} defaultValue={job.salaryRange} placeholder="e.g. ₦150,000/month" hint="Roles that show pay get more applicants." />
      <div className="rounded-md border border-line p-4">
        <Select name="simulationId" label="Linked simulation" defaultValue={job.simulationId ?? ""}
          options={[{ value: "", label: "None" }, ...sims.map((s) => ({ value: s.id, label: s.title }))]}
          hint="Applicants see it as the way to show they can do the work." />
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="requireCompletion" defaultChecked={job.requireCompletion} className="h-4 w-4 accent-brand" /> Applicants must complete it first</label>
      </div>
      <SubmitButton>{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
