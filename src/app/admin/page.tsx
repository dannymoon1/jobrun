import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  await requireArea("admin");
  const [students, companies, pendingCompanies, submittedSims, publishedSims] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.company.count(),
    db.company.count({ where: { verificationStatus: "PENDING" } }),
    db.simulation.count({ where: { status: "SUBMITTED" } }),
    db.simulation.count({ where: { status: "PUBLISHED" } }),
  ]);
  const stats: [string, number][] = [
    ["Students", students],
    ["Companies", companies],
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
