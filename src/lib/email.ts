import "server-only";
import { Resend } from "resend";
import { brand } from "@/config/brand";
import { env, hasResend } from "@/lib/env";

export type Mail = { to: string; subject: string; html: string; text: string };

/**
 * Sends email through Resend. Without RESEND_API_KEY (local dev / tests) the
 * message is printed to the server console instead, so magic links still work.
 */
export async function sendMail(mail: Mail) {
  if (!hasResend()) {
    console.info(`\n[email:dev] To: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
    return;
  }
  const resend = new Resend(env().RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env().EMAIL_FROM ?? brand.fromEmail,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
  if (error) throw new Error(`Email failed: ${error.message}`);
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain, light email layout: loads fast on any phone. */
export function layout(title: string, bodyHtml: string) {
  return `<!doctype html><html><body style="margin:0;background:#f7f5f0;font-family:Arial,sans-serif;color:#1d2b24">
<div style="max-width:520px;margin:0 auto;padding:24px">
<p style="font-weight:bold;color:#1f5c45;font-size:18px;margin:0 0 16px">${esc(brand.name)}</p>
<div style="background:#fff;border-radius:8px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}</div>
<p style="font-size:12px;color:#5b6b63;margin-top:16px">${esc(brand.legalEntity)} · ${esc(brand.supportEmail)}</p>
</div></body></html>`;
}

export function magicLinkEmail(url: string) {
  const html = layout(
    "Sign in to " + brand.name,
    `<p>Tap the button to sign in. The link works once and expires in 24 hours.</p>
<p><a href="${esc(url)}" style="display:inline-block;background:#1f5c45;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">Sign in</a></p>
<p style="font-size:13px;color:#5b6b63">If you didn't ask for this, you can ignore this email.</p>`,
  );
  const text = `Sign in to ${brand.name}: ${url}\n\nThe link works once and expires in 24 hours. If you didn't ask for this, ignore this email.`;
  return { subject: `Sign in to ${brand.name}`, html, text };
}
