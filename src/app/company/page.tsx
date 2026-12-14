import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { companies, enrollments, jobs, simulations } from "@/db/schema";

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

  const companyId = user.companyId;
  const company = await db.query.companies.findFirst({
    where: eq(companies.id, companyId),
    columns: { name: true, verificationStatus: true },
  });
  if (!company) return <p>Company not found.</p>;

  const enrolmentCount = (onlyCompleted: boolean) =>
    db
      .select({ n: count() })
      .from(enrollments)
      .innerJoin(simulations, eq(simulations.id, enrollments.simulationId))
      .where(and(eq(simulations.companyId, companyId), onlyCompleted ? isNotNull(enrollments.completedAt) : undefined))
      .then((r) => r[0].n);

  const [simCount, openJobs, enrolments, completions] = await Promise.all([
    db.$count(simulations, eq(simulations.companyId, companyId)),
    db.$count(jobs, and(eq(jobs.companyId, companyId), eq(jobs.status, "OPEN"))),
    enrolmentCount(false),
    enrolmentCount(true),
  ]);
  const [cls, text] = banner[company.verificationStatus];

  return (
    <>
      <PageTitle title={company.name} subtitle="Your simulations and hiring at a glance." />
      <p className={`mb-6 rounded-md p-4 text-sm ${cls}`}>{text}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Simulations", simCount],
          ["Enrolments", enrolments],
          ["Completion rate", enrolments ? `${Math.round((completions / enrolments) * 100)}%` : "–"],
          ["Open roles", openJobs],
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
