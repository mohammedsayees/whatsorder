// Pure helpers for error monitoring: scrubbing, path sanitising and
// fingerprinting. No Node or Next imports, so they run in the Node and Edge
// runtimes (instrumentation onRequestError fires in both) and in tests.
//
// Error text can carry customer PII (a phone number in a failed lookup, an
// email in a Supabase message) and secrets (tokens in rider/staff links).
// Everything stored or alerted goes through these first.

export type ErrorSource = "server" | "client";

export type AppErrorInput = {
  source: ErrorSource;
  kind: string;
  message: string;
  stack?: string | null;
  path?: string | null;
  /** Route pattern, e.g. /r/[restaurantSlug]/checkout (never the real path). */
  route?: string | null;
  digest?: string | null;
};

export type ScrubbedAppError = {
  source: ErrorSource;
  kind: string;
  message: string;
  stack: string | null;
  path: string | null;
  route: string | null;
  digest: string | null;
};

export const MAX_MESSAGE_LENGTH = 500;
export const MAX_STACK_LENGTH = 4000;
export const MAX_PATH_LENGTH = 300;

/** Routes whose next segment is a private-link token (src/app/.../[token]). */
const PRIVATE_LINK_PREFIXES: string[][] = [
  ["rider"],
  ["staff"],
  ["feedback"],
  ["auth", "wa"],
  ["api", "group-orders"]
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Spans that look like phone numbers or tokens but are safe and useful:
// UUIDs (row ids) and ISO dates/times. Set aside before scrubbing.
const PROTECTED =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/gi;

/** Redact emails, phone numbers, bearer/JWT tokens and long opaque tokens. */
export function scrubText(input: string): string {
  const kept: string[] = [];
  const masked = input.replace(PROTECTED, (match) => {
    kept.push(match);
    return `\u0000${kept.length - 1}\u0000`;
  });
  const scrubbed = masked
    // JWTs (three base64url parts) before anything else eats their pieces.
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, "[jwt]")
    .replace(/\b(bearer|token|secret|password|apikey|api_key|key)([=:\s]+)("?)[^\s"'&,;]{6,}\3/gi, "$1$2[redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    // Phone-like: optional +, 7+ digits allowing spaces, dashes, dots, parens.
    .replace(/(?<![\w-])\+?\(?\d[\d\s().-]{5,}\d(?!\w)/g, (match) =>
      match.replace(/\D/g, "").length >= 7 ? "[phone]" : match
    )
    // Long opaque tokens (link tokens, keys).
    .replace(/[A-Za-z0-9_-]{24,}/g, "[token]");
  return scrubbed.replace(/\u0000(\d+)\u0000/g, (_, index: string) => kept[Number(index)] ?? "");
}

/**
 * Pathname only (no query or hash: they can carry tokens and phone numbers),
 * with opaque segments replaced. Restaurant slugs are kept: they say which
 * store broke.
 */
export function sanitizePath(input: string | null | undefined): string | null {
  if (!input) {
    return null;
  }
  let pathname = input;
  try {
    pathname = new URL(input, "https://placeholder.invalid").pathname;
  } catch {
    pathname = input.split(/[?#]/)[0] ?? "";
  }
  const parts = pathname.split("/");
  // Private link routes: this segment index holds a bearer token.
  const tokenIndex = PRIVATE_LINK_PREFIXES.find((prefix) =>
    prefix.every((name, index) => parts[index + 1] === name)
  )?.length;
  const segments = parts.map((segment, index) => {
    if (!segment) {
      return segment;
    }
    if (tokenIndex !== undefined && index === tokenIndex + 1) {
      return "[token]";
    }
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // keep raw
    }
    if (UUID.test(decoded)) {
      return segment;
    }
    if (decoded.length >= 20 || /\d{7,}/.test(decoded) || decoded.includes("@")) {
      return "[token]";
    }
    return segment;
  });
  return segments.join("/").slice(0, MAX_PATH_LENGTH) || "/";
}

/** Bound and scrub every field. */
export function scrubAppError(input: AppErrorInput): ScrubbedAppError {
  const message = scrubText(String(input.message ?? "").trim() || "Unknown error").slice(
    0,
    MAX_MESSAGE_LENGTH
  );
  const stack = input.stack ? scrubText(String(input.stack)).slice(0, MAX_STACK_LENGTH) : null;
  return {
    source: input.source,
    kind: String(input.kind || "unknown").replace(/[^a-z0-9_.-]/gi, "").slice(0, 40) || "unknown",
    message,
    stack,
    path: sanitizePath(input.path),
    route: input.route ? String(input.route).replace(/[^A-Za-z0-9_\-/[\].()@]/g, "").slice(0, 200) || null : null,
    digest: input.digest ? String(input.digest).replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || null : null
  };
}

/** Message with volatile parts (numbers, ids, quoted values) normalised. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>")
    .replace(/(["'`]).*?\1/g, "<str>")
    .replace(/\d+/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/**
 * The first stack frame from app code, without line/column numbers (which
 * move on every deploy) and without chunk hashes.
 */
export function topFrame(stack: string | null | undefined): string {
  if (!stack) {
    return "";
  }
  const frames = stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at ") || line.includes("@"));
  const frame = frames.find((line) => !line.includes("node_modules") && !line.includes("node:")) ?? frames[0] ?? "";
  return frame
    .replace(/:\d+(:\d+)?\)?$/, "")
    .replace(/\([^)]*\/([^/)]+)$/, "($1")
    .replace(/[-.][0-9a-f]{8,}(?=\.js)/gi, "")
    .replace(/\?[^)\s]*/, "")
    .slice(0, 200);
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Stable id for "the same error": source + kind + normalised message + top frame. */
export async function fingerprintFor(error: ScrubbedAppError): Promise<string> {
  const basis = [error.source, error.kind, normalizeMessage(error.message), topFrame(error.stack)].join("|");
  return (await sha256Hex(basis)).slice(0, 32);
}

/** Text for a chat webhook alert. */
export function alertText(
  error: ScrubbedAppError,
  details: { isNew: boolean; environment: string | null; appUrl: string | null }
): string {
  const heading = details.isNew ? "New error" : "Error is back (was resolved)";
  const where = [error.source, error.kind, error.path].filter(Boolean).join(" · ");
  const link = details.appUrl ? `\n${details.appUrl.replace(/\/$/, "")}/super-admin/errors` : "";
  const env = details.environment ? ` [${details.environment}]` : "";
  return `WhatsOrder ${heading}${env}\n${where}\n${error.message.slice(0, 300)}${link}`;
}
