import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata = { title: "Check your email" };

export default function CheckEmail() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center"><Logo /></div>
      <div className="card text-center">
        <h1 className="text-xl font-bold">Check your email</h1>
        <p className="mt-2 text-sm text-muted">
          We sent you a sign-in link. It works once and expires in 24 hours. Check your spam folder if it isn’t there in a minute.
        </p>
        <Link href="/signin" className="btn-ghost mt-4">Use a different email</Link>
      </div>
    </main>
  );
}
