import { z } from "zod";

/**
 * Server-side environment, validated once at first use.
 * Optional integrations (Google, Resend, S3, Paystack) can be missing in
 * development; features that need them check `hasX` helpers before use.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  AUTH_SECRET: z.string().min(16).optional(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  ENABLE_DEV_LOGIN: z.enum(["true", "false"]).optional(),
});

let cached: z.infer<typeof schema> | undefined;

export function env() {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

export const hasGoogle = () => Boolean(env().AUTH_GOOGLE_ID && env().AUTH_GOOGLE_SECRET);
export const hasResend = () => Boolean(env().RESEND_API_KEY);

/** Dev login is never available in production, whatever the flag says. */
export const devLoginEnabled = () =>
  env().NODE_ENV !== "production" && env().ENABLE_DEV_LOGIN === "true";
