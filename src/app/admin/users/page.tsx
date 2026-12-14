import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { requireArea } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { searchUsers } from "@/server/admin-users";

export const metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string; deleted?: string }> }) {
  const admin = await requireArea("admin");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, hasMore } = await searchUsers(admin, { text: sp.q, role: sp.role, status: sp.status, page });
  const qs = (p: number) => `/admin/users?${new URLSearchParams({ ...(sp.q && { q: sp.q }), ...(sp.role && { role: sp.role }), ...(sp.status && { status: sp.status }), page: String(p) })}`;
  return (
    <>
      <PageTitle title="Users" />
      {sp.deleted && <p role="status" className="mb-4 rounded-md bg-brand-soft p-3 text-sm text-brand">Account deleted.</p>}
      <form className="card mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" action="/admin/users">
        <input name="q" defaultValue={sp.q} placeholder="Email or name" className="input" aria-label="Search" />
        <select name="role" defaultValue={sp.role ?? ""} className="input" aria-label="Role">
          <option value="">All roles</option><option value="STUDENT">Students</option><option value="COMPANY">Company</option><option value="ADMIN">Admins</option>
        </select>
        <select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Status">
          <option value="">Any status</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option>
        </select>
        <button className="btn-primary">Search</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="border-b border-line text-muted"><tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Joined</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((u) => (
              <tr key={u.id}>
                <td className="p-3"><Link href={`/admin/users/${u.id}`} className="font-medium text-brand underline">{u.name ?? u.email}</Link><p className="text-xs text-muted">{u.email}{u.company && ` · ${u.company}`}</p></td>
                <td className="p-3">{u.role.toLowerCase()}</td>
                <td className={`p-3 ${u.status === "SUSPENDED" ? "font-semibold text-danger" : ""}`}>{u.status.toLowerCase()}</td>
                <td className="whitespace-nowrap p-3">{formatDate(u.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-muted">No users match.</p>}
      </div>
      <nav className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={qs(page - 1)} className="btn-secondary">← Newer</Link> : <span />}
        {hasMore && <Link href={qs(page + 1)} className="btn-secondary">Older →</Link>}
      </nav>
    </>
  );
}
