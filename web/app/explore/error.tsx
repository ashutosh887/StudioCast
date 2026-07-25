"use client";

import RouteError from "@/components/RouteError";

export default function ExploreError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="The feed did not load"
      body="We could not reach the studio just now. Try again."
      reset={reset}
    />
  );
}
