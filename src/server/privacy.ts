import "server-only";
import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  certificates,
  companyMembers,
  consentRecords,
  cvDocuments,
  enrollments,
  passes,
  payments,
  portfolioItems,
  sessions,
  shortlistEntries,
  studentProfiles,
  submissions,
  subscriptions,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import { audit } from "@/lib/audit";
import { layout, sendMail } from "@/lib/email";
import { UserError } from "@/lib/errors";
import { paystack } from "@/lib/paystack";
import { rateLimit } from "@/lib/rate-limit";
import { storage } from "@/lib/storage";
import { brand } from "@/config/brand";

/**
 * Nigeria Data Protection Act 2023: right of access (export) and right to
 * erasure (deletion).
 *
 * Deletion removes the person and everything that identifies them. Payment
 * records are kept for tax law but stripped of anything identifying. Their
 * certificates are deleted, so verification links stop working.
 */

// ───────────────────────────── export ─────────────────────────────

export async function exportUserData(actor: Actor) {
  const rl = await rateLimit(`export:${actor.id}`, 5, 24 * 3600);
  if (!rl.ok) throw new UserError("You've downloaded your data several times today. Please try again tomorrow.");
  const id = actor.id;
  const [
    user, profile, consents, myEnrollments, mySubmissions, myCerts, mySubs, myPasses, myPayments, myApps,
    myPortfolio, myCvs, membership,
  ] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, id), columns: { id: true, name: true, email: true, role: true, createdAt: true, onboardedAt: true, ageConfirmed: true } }),
    db.query.studentProfiles.findFirst({ where: eq(studentProfiles.userId, id) }),
    db.query.consentRecords.findMany({ where: eq(consentRecords.userId, id) }),
    db.query.enrollments.findMany({
      where: eq(enrollments.userId, id),
      with: { simulation: { columns: { title: true, slug: true } }, progress: { columns: { moduleId: true, startedAt: true, completedAt: true, draft: true } } },
    }),
    db.query.submissions.findMany({
      where: eq(submissions.userId, id),
      columns: { id: true, taskId: true, attempt: true, status: true, answers: true, textAnswer: true, linkUrl: true, fileName: true, scorePct: true, createdAt: true },
      with: { review: { columns: { feedback: true, totalScore: true, maxScore: true, createdAt: true }, with: { scores: { columns: { criterionId: true, score: true } } } } },
    }),
    db.query.certificates.findMany({ where: eq(certificates.userId, id), with: { simulation: { columns: { title: true } } } }),
    db.query.subscriptions.findMany({
      where: eq(subscriptions.userId, id),
      columns: { id: true, status: true, currentPeriodStart: true, currentPeriodEnd: true, cancelAtPeriodEnd: true, createdAt: true },
      with: { plan: { columns: { tier: true, name: true } } },
    }),
    db.query.passes.findMany({ where: eq(passes.userId, id), with: { plan: { columns: { tier: true } } } }),
    db.query.payments.findMany({
      where: eq(payments.userId, id),
      columns: { reference: true, purpose: true, planTier: true, amountKobo: true, currency: true, channel: true, status: true, receiptNumber: true, paidAt: true, createdAt: true },
    }),
    db.query.applications.findMany({ where: eq(applications.userId, id), with: { job: { columns: { title: true }, with: { company: { columns: { name: true } } } } } }),
    db.query.portfolioItems.findMany({ where: eq(portfolioItems.userId, id) }),
    db.query.cvDocuments.findMany({ where: eq(cvDocuments.userId, id) }),
    db.query.companyMembers.findMany({ where: eq(companyMembers.userId, id), with: { company: true } }),
  ]);
  await audit(db, { actorId: id, action: "privacy.data_exported", targetType: "User", targetId: id });
  return {
    exportedAt: new Date().toISOString(),
    service: brand.name,
    note: "Everything we hold about you. Uploaded files are listed by name; download them from the app before deleting your account.",
    account: user,
    profile,
    consents,
    simulations: myEnrollments,
    submissions: mySubmissions,
    certificates: myCerts.map((c) => ({ code: c.code, simulation: c.simulation.title, issuedAt: c.issuedAt, revokedAt: c.revokedAt })),
    subscriptions: mySubs,
    passes: myPasses,
    payments: myPayments,
    applications: myApps.map((a) => ({ job: a.job.title, company: a.job.company.name, status: a.status, coverNote: a.coverNote, history: a.history, createdAt: a.createdAt })),
    portfolio: myPortfolio,
    cvs: myCvs,
    companies: membership.map((m) => ({ role: m.role, company: m.company })),
  };
}

// ───────────────────────────── deletion ─────────────────────────────

/** Why this account can't be deleted yet (or null). */
export async function deletionBlocker(userId: string): Promise<string | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { role: true } });
  if (!user) return "Account not found.";
  if (user.role === "ADMIN") return "Admin accounts are removed by another admin.";
  const owned = await db.query.companyMembers.findMany({ where: and(eq(companyMembers.userId, userId), eq(companyMembers.role, "OWNER")) });
  for (const m of owned) {
    const others = await db.$count(companyMembers, and(eq(companyMembers.companyId, m.companyId), ne(companyMembers.userId, userId)));
    if (others === 0) return "You're the only person on your company account. Email support to close the company account, or add a colleague first.";
  }
  return null;
}

async function eraseUser(userId: string, actorId: string, reason: "self" | "admin") {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw new UserError("Account not found.", "not_found");
  const blocker = await deletionBlocker(userId);
  if (blocker && reason === "self") throw new UserError(blocker, "conflict");
  if (user.role === "ADMIN" && actorId === userId) throw new UserError("Ask another admin to remove your account.", "conflict");

  // 1. Stop future charges at Paystack (best effort; logged if it fails).
  const live = await db.query.subscriptions.findMany({
    where: and(eq(subscriptions.userId, userId), inArray(subscriptions.status, ["ACTIVE", "NON_RENEWING", "ATTENTION"])),
  });
  for (const s of live) {
    for (const [code, token] of [[s.paystackSubCode, s.paystackEmailToken], [s.pendingSubCode, s.pendingSubToken]] as const) {
      if (code && token) await paystack.disableSubscription(code, token).catch((e) => console.error("[privacy] could not disable", code, e));
    }
  }

  // 2. Collect private files to remove after the database change.
  const files = [
    ...(await db.select({ k: submissions.fileKey }).from(submissions).where(and(eq(submissions.userId, userId), isNotNull(submissions.fileKey)))).map((r) => r.k!),
  ];

  // 3. Erase. Most rows cascade from the user; payments are kept, anonymised.
  await db.transaction(async (tx) => {
    await tx
      .update(payments)
      .set({ raw: null, userId: null })
      .where(eq(payments.userId, userId));
    await tx.update(subscriptions).set({ paystackCustomerCode: null, paystackAuthorizationCode: null, paystackEmailToken: null }).where(eq(subscriptions.userId, userId));
    // Reviews this person wrote as a company reviewer stay (they belong to the student); reviewer_id becomes null.
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(certificates).where(eq(certificates.userId, userId)); // verification stops
    await tx.delete(applications).where(eq(applications.userId, userId));
    await tx.delete(shortlistEntries).where(eq(shortlistEntries.userId, userId));
    await tx.delete(users).where(eq(users.id, userId)); // cascades: profile, consents, enrolments, progress, submissions, reviews, CVs, portfolio, memberships…
    await audit(tx, {
      actorId: reason === "admin" ? actorId : null,
      action: reason === "admin" ? "privacy.account_deleted_by_admin" : "privacy.account_deleted",
      targetType: "User",
      targetId: userId, // an opaque id; no personal data kept in the log
    });
  });

  await Promise.all(files.map((k) => storage().remove(k).catch(() => {})));

  // 4. Confirmation to the address they used (sent after erasure; not stored).
  await sendMail({
    to: user.email,
    subject: `Your ${brand.name} account has been deleted`,
    html: layout("Your account has been deleted", `<p>We've deleted your ${brand.name} account and your personal data. Payment records are kept without your details, as tax law requires.</p><p>If you didn't ask for this, reply to this email.</p>`),
    text: `We've deleted your ${brand.name} account and your personal data. Payment records are kept without your details, as tax law requires. If you didn't ask for this, reply to this email.`,
  }).catch((e) => console.error("[privacy] confirmation email failed", e));
}

export async function deleteOwnAccount(actor: Actor, confirmation: unknown) {
  if (String(confirmation ?? "").trim().toUpperCase() !== "DELETE") throw new UserError("Type DELETE to confirm.");
  await eraseUser(actor.id, actor.id, "self");
}

export async function adminDeleteAccount(admin: Actor, userId: string, confirmation: unknown) {
  if (admin.role !== "ADMIN") throw new UserError("Only admins can do this.", "forbidden");
  if (String(confirmation ?? "").trim().toUpperCase() !== "DELETE") throw new UserError("Type DELETE to confirm.");
  if (userId === admin.id) throw new UserError("Ask another admin to remove your account.", "conflict");
  const blocker = await deletionBlocker(userId);
  if (blocker && blocker.startsWith("You're the only person")) {
    throw new UserError("This person is the only member of a company. Remove or reassign the company first.", "conflict");
  }
  await eraseUser(userId, admin.id, "admin");
}


