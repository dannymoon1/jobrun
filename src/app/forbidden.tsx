import Link from "next/link";

export default function Forbidden() {
  return (
    <main id="main" className="mx-auto max-w-md flex-1 px-4 py-20 text-center">
      <h1 className="text-2xl font-bold">You don’t have access to this page</h1>
      <p className="mt-2 text-muted">If you think this is a mistake, contact support.</p>
      <Link href="/" className="btn-primary mt-6">Go home</Link>
    </main>
  );
}
