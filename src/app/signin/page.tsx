import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";
import { asc, like } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { devLoginEnabled, hasGoogle } from "@/lib/env";
import { googleSignIn } from "./actions";
import { EmailForm } from "./email-form";

export const metadata = { title: "Sign in" };

const errors: Record<string, string> = {
  Verification: "That sign-in link has expired or was already used. Request a new one.",
  OAuthAccountNotLinked: "That email is already linked to another sign-in method.",
  AccessDenied: "This account can't sign in right now. Contact support if you think this is a mistake.",
};

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; as?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(user.onboardedAt || user.role === "ADMIN" ? homeFor(user.role) : "/onboarding");

  const next = sp.next?.startsWith("/") && !sp.next.startsWith("//")
    ? sp.next
    : sp.as === "company" ? "/onboarding?as=company" : "/onboarding";

  const testUsers = devLoginEnabled()
    ? await db
        .select({ email: users.email, name: users.name, role: users.role })
        .from(users)
        .where(like(users.email, "%@test.jobrun.dev"))
        .orderBy(asc(users.email))
    : [];

  return (
    <main id="main" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center"><Logo /></div>
      <div className="card space-y-5">
        <div>
          <h1 className="text-xl font-bold">{sp.as === "company" ? "Create your company account" : "Sign in or create an account"}</h1>
          <p className="mt-1 text-sm text-muted">No password needed. We’ll email you a link.</p>
        </div>
        {sp.error && <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger">{errors[sp.error] ?? "Sign-in failed. Please try again."}</p>}
        <EmailForm next={next} />
        {hasGoogle() && (
          <>
            <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
            <form action={googleSignIn}>
              <input type="hidden" name="next" value={next} />
              <button className="btn-secondary w-full">Continue with Google</button>
            </form>
          </>
        )}
      </div>

      {testUsers.length > 0 && (
        <div className="card mt-6 border-dashed">
          <p className="text-sm font-semibold">Dev login (test accounts)</p>
          <p className="mb-3 text-xs text-muted">Only shown when ENABLE_DEV_LOGIN=true outside production.</p>
          <form action="/api/dev-login" method="post" className="grid gap-1.5">
            {testUsers.map((u) => (
              <button key={u.email} name="email" value={u.email} className="btn-secondary justify-between py-1.5 text-left text-xs">
                <span className="truncate">{u.name}</span>
                <span className="text-muted">{u.role.toLowerCase()}</span>
              </button>
            ))}
          </form>
        </div>
      )}
    </main>
  );
}
