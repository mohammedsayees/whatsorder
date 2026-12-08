"use client";

import { useEffect } from "react";
import { reportBoundaryError } from "@/lib/client-error-boundary";

// Last-resort boundary for errors in the root layout itself. Renders its own
// <html>, so it stays plain: no app CSS is guaranteed to be loaded.
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportBoundaryError(error, "global-boundary");
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <main style={{ display: "grid", minHeight: "100vh", placeItems: "center", padding: 24 }}>
          <section style={{ maxWidth: 420, textAlign: "center" }}>
            <h1 style={{ fontSize: 24, fontWeight: 900 }}>Something went wrong</h1>
            <p style={{ color: "#57534e", lineHeight: 1.6 }}>
              The page could not be loaded. Please try again.
            </p>
            <button
              onClick={reset}
              style={{
                background: "#1c1917",
                border: 0,
                borderRadius: 999,
                color: "#fff",
                cursor: "pointer",
                fontWeight: 900,
                marginTop: 12,
                padding: "12px 20px"
              }}
              type="button"
            >
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
