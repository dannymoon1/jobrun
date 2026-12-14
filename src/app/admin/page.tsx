import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, simulations, users } from "@/db/schema";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  await requireArea("admin");
  const [students, companyCount, pendingCompanies, submittedSims, publishedSims] = await Promise.all([
    db.$count(users, eq(users.role, "STUDENT")),
    db.$count(companies),
    db.$count(companies, eq(companies.verificationStatus, "PENDING")),
    db.$count(simulations, eq(simulations.status, "SUBMITTED")),
    db.$count(simulations, eq(simulations.status, "PUBLISHED")),
  ]);
  const stats: [string, number][] = [
    ["Students", students],
    ["Companies", companyCount],
    ["Companies awaiting verification", pendingCompanies],
    ["Simulations awaiting approval", submittedSims],
    ["Published simulations", publishedSims],
  ];
  return (
    <>
      <PageTitle title="Platform overview" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map(([l, v]) => (
          <div key={l} className="card">
            <p className="text-sm text-muted">{l}</p>
            <p className="text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>
    </>
  );
}
