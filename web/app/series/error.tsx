"use client";

import RouteError from "@/components/RouteError";

export default function SeriesError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="The library did not load"
      body="We could not reach the studio just now. Try again."
      reset={reset}
    />
  );
}
