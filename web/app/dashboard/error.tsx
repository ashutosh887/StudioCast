"use client";

import RouteError from "@/components/RouteError";

export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="Your studio did not load"
      body="We could not reach the studio just now. Try again."
      reset={reset}
    />
  );
}
