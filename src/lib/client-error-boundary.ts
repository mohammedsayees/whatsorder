// Error boundaries hand browser errors to window.__woReportError, defined by
// the inline script in the root layout (src/lib/client-error-script.ts).
// Kept apart from that file so the script text never lands in a client chunk.

type ReportableError = Error & { digest?: string };

/**
 * For error boundaries. Errors with a digest came from the server and were
 * already recorded by instrumentation.ts, so only browser errors are sent.
 */
export function reportBoundaryError(error: ReportableError, kind: "boundary" | "global-boundary") {
  if (error.digest || typeof window === "undefined") {
    return;
  }
  (window as Window & { __woReportError?: (e: unknown, k: string) => void }).__woReportError?.(error, kind);
}
