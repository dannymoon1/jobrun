import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { requireUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";
import { OnboardingForm } from "./form";

export const metadata = { title: "Set up your account" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const user = await requireUser();
  if (user.onboardedAt || user.role === "ADMIN") redirect(homeFor(user.role));
  const { as } = await searchParams;
  return (
    <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <div className="mb-6 text-center"><Logo /></div>
      <div className="card">
        <h1 className="mb-1 text-xl font-bold">Set up your account</h1>
        <p className="mb-5 text-sm text-muted">Signed in as {user.email}</p>
        <OnboardingForm initialKind={as === "company" ? "company" : "student"} defaultName={user.name ?? ""} />
      </div>
    </main>
  );
}
