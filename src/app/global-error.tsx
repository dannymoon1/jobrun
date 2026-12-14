"use client";

/** Last-resort error page (the root layout itself failed). Kept dependency-free. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-NG">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f7f5f0", color: "#1d2b24", textAlign: "center", padding: "80px 16px" }}>
        <h1 style={{ fontSize: 24 }}>Something went wrong</h1>
        <p>Please try again in a moment.</p>
        <button onClick={() => retry()} style={{ marginTop: 16, padding: "10px 18px", background: "#1f5c45", color: "#fff", border: 0, borderRadius: 6 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
