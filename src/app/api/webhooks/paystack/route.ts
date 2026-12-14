import { NextResponse, type NextRequest } from "next/server";
import { handlePaystackWebhook } from "@/server/billing";

/**
 * Paystack webhook. Set this URL in the Paystack dashboard:
 *   {APP_URL}/api/webhooks/paystack
 * Signature is checked on the raw body before anything is parsed.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 1_000_000) return new NextResponse("Too large", { status: 413 });
  const out = await handlePaystackWebhook(raw, {
    modern: req.headers.get("paystack-signature"),
    legacy: req.headers.get("x-paystack-signature"),
  });
  return NextResponse.json({ result: out.result }, { status: out.status });
}
