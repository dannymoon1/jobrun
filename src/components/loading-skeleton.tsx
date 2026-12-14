/** Lightweight placeholder shown while a signed-in page loads on a slow connection. */
export function LoadingSkeleton() {
  return (
    <div className="animate-pulse space-y-4 motion-reduce:animate-none" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="h-7 w-1/2 rounded bg-line" />
      <div className="h-4 w-2/3 rounded bg-line" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-lg bg-line" />)}
      </div>
      <div className="h-24 rounded-lg bg-line" />
      <div className="h-24 rounded-lg bg-line" />
    </div>
  );
}
