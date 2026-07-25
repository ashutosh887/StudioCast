"use client";

import RouteError from "@/components/RouteError";

export default function StudioError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      title="The console did not open"
      body="Something broke on the way in. Your work is not lost, so try again."
      reset={reset}
    />
  );
}
