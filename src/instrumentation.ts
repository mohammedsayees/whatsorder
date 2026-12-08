import type { Instrumentation } from "next";

// Next.js calls this for every uncaught server error: rendering, route
// handlers, server actions and middleware, in both the Node and Edge
// runtimes. Errors are scrubbed, grouped and stored (super admin → Errors),
// with a webhook alert for new ones. See src/lib/error-monitoring.ts.

// Control-flow "errors" Next throws on purpose (redirect(), notFound(),
// dynamic-rendering bailouts). Not bugs.
const CONTROL_FLOW_DIGESTS = [
  "NEXT_REDIRECT",
  "NEXT_NOT_FOUND",
  "NEXT_HTTP_ERROR_FALLBACK",
  "DYNAMIC_SERVER_USAGE",
  "BAILOUT_TO_CLIENT_SIDE_RENDERING"
];

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest ?? "")
      : "";
  if (CONTROL_FLOW_DIGESTS.some((prefix) => digest.startsWith(prefix))) {
    return;
  }

  const { recordAppError } = await import("@/lib/error-monitoring");
  await recordAppError({
    source: "server",
    kind: context.routeType,
    message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    stack: error instanceof Error ? error.stack : null,
    path: request.path,
    route: context.routePath,
    digest
  });
};
