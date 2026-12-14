import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companyMembers, users } from "@/db/schema";
import { brand } from "@/config/brand";
import { layout, sendMail } from "@/lib/email";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

/**
 * Plain notification emails. Failures are logged, never thrown: a decision
 * must not roll back because an email bounced.
 */
async function send(to: string[], subject: string, paragraphs: string[], cta?: { label: string; path: string }) {
  const body =
    paragraphs.map((p) => `<p>${esc(p)}</p>`).join("") +
    (cta
      ? `<p><a href="${esc(appUrl() + cta.path)}" style="display:inline-block;background:#1f5c45;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${esc(cta.label)}</a></p>`
      : "");
  const text = paragraphs.join("\n\n") + (cta ? `\n\n${cta.label}: ${appUrl()}${cta.path}` : "");
  await Promise.all(
    to.map((addr) =>
      sendMail({ to: addr, subject, html: layout(subject, body), text }).catch((e) =>
        console.error(`[notify] failed to email ${addr}:`, e),
      ),
    ),
  );
}

export async function companyEmails(companyId: string) {
  const rows = await db
    .select({ email: users.email })
    .from(companyMembers)
    .innerJoin(users, eq(users.id, companyMembers.userId))
    .where(eq(companyMembers.companyId, companyId));
  return rows.map((r) => r.email);
}

export async function adminEmails() {
  const rows = await db.select({ email: users.email }).from(users).where(eq(users.role, "ADMIN"));
  return rows.map((r) => r.email);
}

export const notify = {
  async companyVerified(companyId: string, name: string) {
    await send(await companyEmails(companyId), `${name} is verified on ${brand.name}`, [
      "Good news: your company is verified. You can now submit simulations for review and post roles.",
    ], { label: "Open your dashboard", path: "/company" });
  },
  async companyRejected(companyId: string, name: string, note: string) {
    await send(await companyEmails(companyId), `We couldn't verify ${name} yet`, [
      "We couldn't verify your company with the details provided.",
      `Reviewer's note: ${note}`,
      "You can upload a new document from Company settings.",
    ], { label: "Company settings", path: "/company/settings" });
  },
  async verificationRequested(name: string) {
    await send(await adminEmails(), `Verification request: ${name}`, [`${name} uploaded a verification document.`], {
      label: "Review companies",
      path: "/admin/companies",
    });
  },
  async simulationSubmitted(title: string, simId: string) {
    await send(await adminEmails(), `Simulation to review: ${title}`, [`"${title}" was submitted for approval.`], {
      label: "Review it",
      path: `/admin/simulations/${simId}`,
    });
  },
  async simulationPublished(companyId: string, title: string, tierLabel: string, overridden: boolean, reason?: string) {
    await send(await companyEmails(companyId), `"${title}" is live`, [
      `Your simulation "${title}" is approved and published at the ${tierLabel} tier.`,
      ...(overridden && reason ? [`We changed the tier you proposed. Reason: ${reason}`] : []),
    ], { label: "View your simulations", path: "/company/simulations" });
  },
  async changesRequested(companyId: string, title: string, simId: string, note: string) {
    await send(await companyEmails(companyId), `Changes requested: ${title}`, [
      `Our team reviewed "${title}" and asked for some changes before it can go live.`,
      `Reviewer's note: ${note}`,
    ], { label: "Edit the simulation", path: `/company/simulations/${simId}` });
  },
};
