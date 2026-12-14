import { desc } from "drizzle-orm";
import { PageTitle } from "@/components/app-shell";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requireArea } from "@/lib/auth/session";

export const metadata = { title: "Audit log" };

const fmt = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

export default async function AuditLog() {
  await requireArea("admin");
  const rows = await db.query.auditLogs.findMany({
    orderBy: desc(auditLogs.createdAt),
    limit: 200,
    with: { actor: { columns: { email: true } } },
  });
  return (
    <>
      <PageTitle title="Audit log" subtitle="The latest 200 actions, newest first." />
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">Action</th><th className="p-3">Target</th><th className="p-3">Details</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap p-3">{fmt(r.createdAt)}</td>
                <td className="p-3">{r.actor?.email ?? "system"}</td>
                <td className="p-3 font-mono text-xs">{r.action}</td>
                <td className="p-3 font-mono text-xs">{r.targetType}:{r.targetId.slice(0, 10)}</td>
                <td className="max-w-xs break-words p-3 font-mono text-xs text-muted">{r.data ? JSON.stringify(r.data) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-muted">No activity yet.</p>}
      </div>
    </>
  );
}
