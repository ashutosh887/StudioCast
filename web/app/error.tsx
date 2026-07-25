"use client";

import RouteError from "@/components/RouteError";

export default function HomeError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="This page is taking a moment"
      body="We could not reach the studio just now. Try again."
      reset={reset}
    />
  );
}
