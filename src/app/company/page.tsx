import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const metadata = { title: "Company overview" };

const banner = {
  UNVERIFIED: ["bg-accent-soft text-ink", "Your company isn't verified yet. Upload your CAC certificate in Company settings so our team can review it. You can build simulations now, but you can't publish until you're verified."],
  PENDING: ["bg-accent-soft text-ink", "We're reviewing your company details. This usually takes 1–2 working days."],
  VERIFIED: ["bg-brand-soft text-brand", "Your company is verified. Simulations you submit go to our team for a quick content check."],
  REJECTED: ["bg-danger-soft text-danger", "We couldn't verify your company. See the note in Company settings and resubmit."],
} as const;

export default async function CompanyHome() {
  const user = await requireArea("company");
  if (!user.companyId) return <p>No company is linked to this account. Contact support.</p>;

  const company = await db.company.findUniqueOrThrow({
    where: { id: user.companyId },
    select: {
      name: true,
      verificationStatus: true,
      _count: { select: { simulations: true, jobs: true } },
    },
  });
  const [enrolments, completions] = await Promise.all([
    db.enrollment.count({ where: { simulation: { companyId: user.companyId } } }),
    db.enrollment.count({ where: { simulation: { companyId: user.companyId }, completedAt: { not: null } } }),
  ]);
  const [cls, text] = banner[company.verificationStatus];

  return (
    <>
      <PageTitle title={company.name} subtitle="Your simulations and hiring at a glance." />
      <p className={`mb-6 rounded-md p-4 text-sm ${cls}`}>{text}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Simulations", company._count.simulations],
          ["Enrolments", enrolments],
          ["Completion rate", enrolments ? `${Math.round((completions / enrolments) * 100)}%` : "–"],
          ["Open roles", company._count.jobs],
        ].map(([label, value]) => (
          <div key={label} className="card">
            <p className="text-sm text-muted">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>
    </>
  );
}
