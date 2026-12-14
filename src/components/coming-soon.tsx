import { PageTitle } from "./app-shell";

export function ComingSoon({ title, phase, what }: { title: string; phase: number; what: string }) {
  return (
    <>
      <PageTitle title={title} />
      <div className="card text-sm text-muted">
        <p>{what}</p>
        <p className="mt-2">Arrives in build phase {phase}.</p>
      </div>
    </>
  );
}
