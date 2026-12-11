import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import type { Provider } from "next-auth/providers";
import { db } from "@/lib/db";
import { PrismaAdapter } from "./adapter";
import { magicLinkEmail, sendMail } from "@/lib/email";
import { env } from "@/lib/env";

const providers: Provider[] = [
  Resend({
    // Key is optional in dev: sendMail falls back to the console.
    apiKey: process.env.RESEND_API_KEY ?? "dev",
    from: process.env.EMAIL_FROM,
    maxAge: 24 * 60 * 60,
    async sendVerificationRequest({ identifier, url }) {
      await sendMail({ to: identifier, ...magicLinkEmail(url) });
    },
  }),
];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  // allowDangerousEmailAccountLinking is safe here: Google verifies emails, and
  // it lets someone who first used a magic link later sign in with Google.
  providers.push(Google({ allowDangerousEmailAccountLinking: true }));
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  providers,
  session: { strategy: "database", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
  pages: { signIn: "/signin", verifyRequest: "/signin/check-email", error: "/signin" },
  callbacks: {
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
  logger: env().NODE_ENV === "test" ? { error() {}, warn() {}, debug() {} } : undefined,
});
