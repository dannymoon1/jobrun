import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-md flex-1 px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-muted">The link may be old, or the page may have moved.</p>
      <Link href="/" className="btn-primary mt-6">Go home</Link>
    </main>
  );
}
