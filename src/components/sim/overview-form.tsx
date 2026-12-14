import { Field, Select, TextArea } from "@/components/field";
import { ActionForm, SubmitButton } from "@/components/forms";
import type { ActionState } from "@/lib/errors";

type Defaults = {
  title?: string; summary?: string; overview?: string; skills?: string[];
  estimatedHours?: number; difficulty?: string; proposedTier?: string;
};

export function OverviewForm({
  action, defaults = {}, submitLabel,
}: { action: (s: ActionState, f: FormData) => Promise<ActionState>; defaults?: Defaults; submitLabel: string }) {
  return (
    <ActionForm action={action} className="space-y-4">
      <Field name="title" label="Title" required defaultValue={defaults.title} maxLength={120}
        placeholder="e.g. Retail Banking: Customer Onboarding and KYC" />
      <Field name="summary" label="One-line summary" required defaultValue={defaults.summary} maxLength={200}
        hint="Shown on the catalogue card." />
      <TextArea name="overview" label="Overview" required defaultValue={defaults.overview} rows={6} maxLength={5000}
        hint="Set the scene: who the student is, what the team does, what they'll produce." />
      <Field name="skills" label="Skills" required defaultValue={defaults.skills?.join(", ")}
        hint="Comma-separated, up to 10. e.g. Excel, Data analysis, Business writing" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="estimatedHours" label="Estimated hours" type="number" required min={1} max={40}
          defaultValue={defaults.estimatedHours ?? 3} />
        <Select name="difficulty" label="Difficulty" defaultValue={defaults.difficulty ?? "BEGINNER"} options={[
          { value: "BEGINNER", label: "Beginner" },
          { value: "INTERMEDIATE", label: "Intermediate" },
          { value: "ADVANCED", label: "Advanced" },
        ]} />
        <Select name="proposedTier" label="Proposed tier" defaultValue={defaults.proposedTier ?? "FREE"} options={[
          { value: "FREE", label: "Free" },
          { value: "PLUS", label: "Plus" },
          { value: "PRO", label: "Pro" },
        ]} hint="Our team makes the final call." />
      </div>
      <SubmitButton>{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
