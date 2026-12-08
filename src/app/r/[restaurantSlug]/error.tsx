"use client";

import { RouteErrorState } from "@/components/shared/RouteErrorState";

export default function RestaurantError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorState
      description="The restaurant menu could not be loaded. Check your connection and try again."
      error={error}
      reset={reset}
      title="Menu temporarily unavailable"
    />
  );
}
