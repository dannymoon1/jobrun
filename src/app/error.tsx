"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Friendly fallback for unexpected errors. Details go to the server logs, never the page. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = (error as { digest?: string } | null)?.digest;
  return (
    <main id="main" className="mx-auto max-w-md flex-1 px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-muted">It&rsquo;s not you. Please try again. If you were on a slow connection, your work is saved as you go.</p>
      <div className="mt-6 flex justify-center gap-2">
        <button onClick={() => retry()} className="btn-primary">Try again</button>
        <Link href="/" className="btn-secondary">Go home</Link>
      </div>
      {digest && <p className="mt-6 text-xs text-muted">Reference: {digest}</p>}
    </main>
  );
}
