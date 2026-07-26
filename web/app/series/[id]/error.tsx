"use client";

import RouteError from "@/components/RouteError";

export default function SeriesDetailError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="This series did not load"
      body="We could not reach the studio just now. Try again."
      reset={reset}
    />
  );
}
