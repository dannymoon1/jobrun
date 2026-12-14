import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { TierBadge } from "@/components/tier-badge";
import { requireArea } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { loadUserForAdmin } from "@/server/admin-users";
import { adminDeleteAction, suspendAction } from "../actions";

export const metadata = { title: "User" };

export default async function AdminUser({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireArea("admin");
  const { id } = await params;
  const { user, tier, activeSessions } = await loadUserForAdmin(admin, id).catch((e) => { if (e instanceof UserError) notFound(); throw e; });
  const self = user.id === admin.id;
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/admin/users" className="text-sm text-brand">← Users</Link>
      <section className="card space-y-1 text-sm">
        <h1 className="text-xl font-bold">{user.name ?? user.email}</h1>
        <p>{user.email}</p>
        <p className="text-muted">{user.role.toLowerCase()} · {user.status.toLowerCase()} · joined {formatDate(user.createdAt)} · {activeSessions} active session{activeSessions === 1 ? "" : "s"}</p>
        {tier && <p className="flex items-center gap-2 text-muted">Plan: <TierBadge tier={tier} /></p>}
        {user.studentProfile && <p className="text-muted">{[user.studentProfile.school, user.studentProfile.state].filter(Boolean).join(" · ")} · recruiter visibility {user.studentProfile.recruiterOptIn ? "on" : "off"}</p>}
        {user.memberships.map((m) => <p key={m.companyId} className="text-muted">{m.role.toLowerCase()} at {m.company.name} ({m.company.verificationStatus.toLowerCase()})</p>)}
      </section>

      {!self && user.role !== "ADMIN" && (
        user.status === "SUSPENDED" ? (
          <ActionForm action={suspendAction.bind(null, user.id, false)} className="card">
            <SubmitButton pendingText="Restoring…">Restore account</SubmitButton>
          </ActionForm>
        ) : (
          <ActionForm action={suspendAction.bind(null, user.id, true)} className="card flex flex-wrap items-end gap-2" confirm="Suspend this account? They'll be signed out immediately.">
            <div className="flex-1"><label htmlFor="reason" className="label">Suspend: reason (audit log)</label><input id="reason" name="reason" required minLength={5} maxLength={500} className="input" /></div>
            <SubmitButton variant="danger" pendingText="Suspending…">Suspend</SubmitButton>
          </ActionForm>
        )
      )}

      {!self && (
        <ActionForm action={adminDeleteAction.bind(null, user.id)} className="card space-y-2 border-danger/30" confirm="Permanently delete this account and its personal data?">
          <p className="font-semibold text-danger">Delete account (data deletion request)</p>
          <p className="text-sm text-muted">Use this when someone asks by email. Same effect as deleting from their privacy page: personal data erased, payments kept anonymised, certificates removed.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1"><label htmlFor="confirm" className="label">Type DELETE to confirm</label><input id="confirm" name="confirm" required autoComplete="off" className="input" /></div>
            <SubmitButton variant="danger" pendingText="Deleting…">Delete</SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
