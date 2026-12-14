import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Minimal Paystack REST client (https://paystack.com/docs/api/).
 * All amounts are in kobo. Use TEST keys (sk_test_…) until launch.
 */

const BASE = () => process.env.PAYSTACK_BASE_URL || "https://api.paystack.co";

export class PaystackError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PaystackError";
  }
}

export const paystackConfigured = () => Boolean(process.env.PAYSTACK_SECRET_KEY);

async function call<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new PaystackError("Paystack isn't configured (PAYSTACK_SECRET_KEY is missing).");
  const res = await fetch(BASE() + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || json.status === false) throw new PaystackError(json.message || `Paystack error ${res.status}`, res.status);
  return json.data as T;
}

export type PaystackTransaction = {
  id: number;
  reference: string;
  status: "success" | "failed" | "abandoned" | "ongoing" | "pending" | "processing" | "queued" | "reversed";
  amount: number;
  currency: string;
  channel: string;
  paid_at: string | null;
  customer: { email: string; customer_code: string };
  authorization?: { authorization_code: string; reusable: boolean; channel: string };
  plan?: string | { plan_code: string } | null;
  metadata?: Record<string, unknown> | string | null;
};

export type PaystackSubscription = {
  subscription_code: string;
  email_token: string;
  status: string;
  next_payment_date: string | null;
  plan: { plan_code: string };
  customer: { email: string; customer_code: string };
};

export const paystack = {
  initialize(input: {
    email: string;
    amount: number;
    reference: string;
    callback_url: string;
    plan?: string;
    channels?: string[];
    metadata?: Record<string, unknown>;
  }) {
    return call<{ authorization_url: string; access_code: string; reference: string }>("POST", "/transaction/initialize", input);
  },
  verify(reference: string) {
    return call<PaystackTransaction>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
  },
  createPlan(input: { name: string; amount: number; interval: "monthly"; currency: "NGN"; description?: string }) {
    return call<{ plan_code: string }>("POST", "/plan", input);
  },
  createSubscription(input: { customer: string; plan: string; authorization?: string; start_date?: string }) {
    return call<PaystackSubscription>("POST", "/subscription", input);
  },
  disableSubscription(code: string, token: string) {
    return call<unknown>("POST", "/subscription/disable", { code, token });
  },
  enableSubscription(code: string, token: string) {
    return call<unknown>("POST", "/subscription/enable", { code, token });
  },
  manageLink(code: string) {
    return call<{ link: string }>("GET", `/subscription/${encodeURIComponent(code)}/manage/link`);
  },
};

// ───────────────────────────── webhook signatures ─────────────────────────────

const safeEqualHex = (a: string, b: string) => {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Accepts either signature Paystack sends:
 *  - `Paystack-Signature: t=<unix>,v1=<keyid>:<hex>`: HMAC-SHA512 of "<t>.<raw body>"
 *    with the webhook signing secret (whsec_…); rejected if t is >5 minutes off.
 *  - legacy `x-paystack-signature`: HMAC-SHA512 of the raw body with the secret key.
 */
export function verifyWebhookSignature(
  rawBody: string,
  headers: { modern?: string | null; legacy?: string | null },
  now = Date.now(),
): boolean {
  const whsec = process.env.PAYSTACK_WEBHOOK_SECRET;
  if (whsec && headers.modern) {
    const parts = Object.fromEntries(
      headers.modern.split(",").map((p) => {
        const i = p.indexOf("=");
        return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
      }),
    );
    const t = Number(parts.t);
    const v1 = parts.v1 ?? "";
    const sig = v1.includes(":") ? v1.split(":").pop()! : v1;
    if (Number.isFinite(t) && Math.abs(now / 1000 - t) <= 300 && /^[0-9a-f]{128}$/i.test(sig)) {
      const want = createHmac("sha512", whsec).update(`${t}.${rawBody}`).digest("hex");
      if (safeEqualHex(want, sig.toLowerCase())) return true;
    }
  }
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (secret && headers.legacy && /^[0-9a-f]{128}$/i.test(headers.legacy)) {
    const want = createHmac("sha512", secret).update(rawBody).digest("hex");
    if (safeEqualHex(want, headers.legacy.toLowerCase())) return true;
  }
  return false;
}
