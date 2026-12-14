import { and, eq } from "drizzle-orm";
import type { Adapter, AdapterAccount, AdapterUser } from "next-auth/adapters";
import type { DB } from "@/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";

/**
 * Auth.js adapter on our own Drizzle schema. Kept in-house (rather than
 * @auth/drizzle-adapter) so we control table shapes and can refuse sessions
 * for suspended users.
 */
const userCols = {
  id: users.id,
  email: users.email,
  emailVerified: users.emailVerified,
  name: users.name,
  image: users.image,
};

const one = <T>(rows: T[]) => rows[0] ?? null;

export function DrizzleAdapter(db: DB): Adapter {
  return {
    async createUser({ email, emailVerified, name, image }) {
      const [u] = await db
        .insert(users)
        .values({ email: email.toLowerCase(), emailVerified, name, image })
        .returning(userCols);
      return u as AdapterUser;
    },
    async getUser(id) {
      return one(await db.select(userCols).from(users).where(eq(users.id, id))) as AdapterUser | null;
    },
    async getUserByEmail(email) {
      return one(await db.select(userCols).from(users).where(eq(users.email, email.toLowerCase()))) as AdapterUser | null;
    },
    async getUserByAccount({ provider, providerAccountId }) {
      return one(
        await db
          .select(userCols)
          .from(accounts)
          .innerJoin(users, eq(users.id, accounts.userId))
          .where(and(eq(accounts.provider, provider), eq(accounts.providerAccountId, providerAccountId))),
      ) as AdapterUser | null;
    },
    async updateUser({ id, name, image, emailVerified, email }) {
      const [u] = await db
        .update(users)
        .set({ name, image, emailVerified, email: email?.toLowerCase() })
        .where(eq(users.id, id))
        .returning(userCols);
      return u as AdapterUser;
    },
    async deleteUser(id) {
      await db.delete(users).where(eq(users.id, id));
    },
    async linkAccount(a: AdapterAccount) {
      await db.insert(accounts).values({
        userId: a.userId,
        type: a.type,
        provider: a.provider,
        providerAccountId: a.providerAccountId,
        refreshToken: a.refresh_token ?? null,
        accessToken: a.access_token ?? null,
        expiresAt: a.expires_at ?? null,
        tokenType: a.token_type ?? null,
        scope: a.scope ?? null,
        idToken: a.id_token ?? null,
        sessionState: typeof a.session_state === "string" ? a.session_state : null,
      });
    },
    async unlinkAccount({ provider, providerAccountId }) {
      await db
        .delete(accounts)
        .where(and(eq(accounts.provider, provider), eq(accounts.providerAccountId, providerAccountId)));
    },
    async createSession(s) {
      const [row] = await db.insert(sessions).values(s).returning();
      return row;
    },
    async getSessionAndUser(sessionToken) {
      const row = one(
        await db
          .select({ session: sessions, user: { ...userCols, status: users.status } })
          .from(sessions)
          .innerJoin(users, eq(users.id, sessions.userId))
          .where(eq(sessions.sessionToken, sessionToken)),
      );
      // Suspended or deleting users lose their sessions immediately.
      if (!row || row.user.status !== "ACTIVE") return null;
      const { id, email, emailVerified, name, image } = row.user;
      return { session: row.session, user: { id, email, emailVerified, name, image } };
    },
    async updateSession({ sessionToken, expires, userId }) {
      return one(
        await db.update(sessions).set({ expires, userId }).where(eq(sessions.sessionToken, sessionToken)).returning(),
      );
    },
    async deleteSession(sessionToken) {
      await db.delete(sessions).where(eq(sessions.sessionToken, sessionToken));
    },
    async createVerificationToken(t) {
      await db.insert(verificationTokens).values(t);
      return t;
    },
    async useVerificationToken({ identifier, token }) {
      // DELETE … RETURNING makes "use once" atomic.
      return one(
        await db
          .delete(verificationTokens)
          .where(and(eq(verificationTokens.identifier, identifier), eq(verificationTokens.token, token)))
          .returning(),
      );
    },
  };
}
