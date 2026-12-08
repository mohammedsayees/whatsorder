"use client";

import { RouteErrorState } from "@/components/shared/RouteErrorState";

export default function SuperAdminError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorState
      description="Portfolio data could not be loaded. No restaurant settings were changed."
      error={error}
      reset={reset}
      title="Super Admin data unavailable"
    />
  );
}
