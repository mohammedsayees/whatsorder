// Validation for browser error reports (POST /api/client-errors). Pure, so it
// can be unit tested; scrubbing happens later in recordAppError.

export type ClientErrorReport = {
  kind: "boundary" | "global-boundary" | "window" | "unhandledrejection";
  message: string;
  stack: string | null;
  path: string | null;
  digest: string | null;
};

const KINDS = new Set<ClientErrorReport["kind"]>([
  "boundary",
  "global-boundary",
  "window",
  "unhandledrejection"
]);

function optionalString(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim() ? value.slice(0, max) : null;
}

export function parseClientErrorReport(body: string): ClientErrorReport | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const kind = record.kind;
  const message = optionalString(record.message, 1000);
  if (typeof kind !== "string" || !KINDS.has(kind as ClientErrorReport["kind"]) || !message) {
    return null;
  }
  return {
    kind: kind as ClientErrorReport["kind"],
    message,
    stack: optionalString(record.stack, 4000),
    path: optionalString(record.path, 500),
    digest: optionalString(record.digest, 80)
  };
}
