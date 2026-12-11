import type { Adapter, AdapterAccount, AdapterUser } from "next-auth/adapters";
import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Minimal Auth.js adapter for our Prisma 7 client.
 * (The official @auth/prisma-adapter targets Prisma <= 6.)
 */
type U = {
  id: string;
  email: string;
  emailVerified: Date | null;
  name: string | null;
  image: string | null;
};

const toAdapterUser = (u: U): AdapterUser => ({
  id: u.id,
  email: u.email,
  emailVerified: u.emailVerified,
  name: u.name,
  image: u.image,
});

const userSelect = { id: true, email: true, emailVerified: true, name: true, image: true } as const;

export function PrismaAdapter(p: PrismaClient): Adapter {
  return {
    async createUser({ email, emailVerified, name, image }) {
      const u = await p.user.create({
        data: { email: email.toLowerCase(), emailVerified, name, image },
        select: userSelect,
      });
      return toAdapterUser(u);
    },
    async getUser(id) {
      const u = await p.user.findUnique({ where: { id }, select: userSelect });
      return u ? toAdapterUser(u) : null;
    },
    async getUserByEmail(email) {
      const u = await p.user.findUnique({ where: { email: email.toLowerCase() }, select: userSelect });
      return u ? toAdapterUser(u) : null;
    },
    async getUserByAccount({ provider, providerAccountId }) {
      const a = await p.account.findUnique({
        where: { provider_providerAccountId: { provider, providerAccountId } },
        select: { user: { select: userSelect } },
      });
      return a ? toAdapterUser(a.user) : null;
    },
    async updateUser({ id, name, image, emailVerified, email }) {
      const u = await p.user.update({
        where: { id },
        data: { name, image, emailVerified, email: email?.toLowerCase() },
        select: userSelect,
      });
      return toAdapterUser(u);
    },
    async deleteUser(id) {
      await p.user.delete({ where: { id } });
    },
    async linkAccount(account: AdapterAccount) {
      await p.account.create({
        data: {
          userId: account.userId,
          type: account.type,
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          refresh_token: account.refresh_token ?? null,
          access_token: account.access_token ?? null,
          expires_at: account.expires_at ?? null,
          token_type: account.token_type ?? null,
          scope: account.scope ?? null,
          id_token: account.id_token ?? null,
          session_state: typeof account.session_state === "string" ? account.session_state : null,
        },
      });
    },
    async unlinkAccount({ provider, providerAccountId }) {
      await p.account.delete({
        where: { provider_providerAccountId: { provider, providerAccountId } },
      });
    },
    async createSession(s) {
      return p.session.create({
        data: { sessionToken: s.sessionToken, userId: s.userId, expires: s.expires },
        select: { sessionToken: true, userId: true, expires: true },
      });
    },
    async getSessionAndUser(sessionToken) {
      const s = await p.session.findUnique({
        where: { sessionToken },
        select: {
          sessionToken: true,
          userId: true,
          expires: true,
          user: { select: { ...userSelect, status: true } },
        },
      });
      if (!s) return null;
      // Suspended or deleting users lose their sessions immediately.
      if (s.user.status !== "ACTIVE") return null;
      const { user, ...session } = s;
      return { session, user: toAdapterUser(user) };
    },
    async updateSession({ sessionToken, expires, userId }) {
      return p.session.update({
        where: { sessionToken },
        data: { expires, userId },
        select: { sessionToken: true, userId: true, expires: true },
      });
    },
    async deleteSession(sessionToken) {
      await p.session.deleteMany({ where: { sessionToken } });
    },
    async createVerificationToken(t) {
      await p.verificationToken.create({ data: t });
      return t;
    },
    async useVerificationToken({ identifier, token }) {
      try {
        return await p.verificationToken.delete({
          where: { identifier_token: { identifier, token } },
        });
      } catch {
        return null; // already used or never existed
      }
    },
  };
}
