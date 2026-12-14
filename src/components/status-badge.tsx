const sim: Record<string, [string, string]> = {
  DRAFT: ["Draft", "bg-paper text-muted border border-line"],
  SUBMITTED: ["In review", "bg-accent-soft text-accent"],
  CHANGES_REQUESTED: ["Changes requested", "bg-danger-soft text-danger"],
  APPROVED: ["Approved", "bg-brand-soft text-brand"],
  PUBLISHED: ["Live", "bg-brand text-white"],
  ARCHIVED: ["Archived", "bg-paper text-muted border border-line"],
};
const company: Record<string, [string, string]> = {
  UNVERIFIED: ["Not verified", "bg-paper text-muted border border-line"],
  PENDING: ["Awaiting review", "bg-accent-soft text-accent"],
  VERIFIED: ["Verified", "bg-brand-soft text-brand"],
  REJECTED: ["Not approved", "bg-danger-soft text-danger"],
};

export function SimStatusBadge({ status }: { status: string }) {
  const [label, cls] = sim[status] ?? [status, ""];
  return <span className={`pill ${cls}`}>{label}</span>;
}

export function CompanyStatusBadge({ status }: { status: string }) {
  const [label, cls] = company[status] ?? [status, ""];
  return <span className={`pill ${cls}`}>{label}</span>;
}
