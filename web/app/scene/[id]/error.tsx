"use client";

import { Button } from "@/components/ui/button";

export default function SceneError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="font-display text-[1.375rem] font-semibold tracking-[-0.02em]">
        This scene is taking a moment
      </h1>
      <p className="leading-relaxed text-muted-foreground">
        We couldn&apos;t reach the studio just now. The link is fine, so try again.
      </p>
      <Button onClick={reset} size="lg" className="h-9 rounded-full px-4">
        Retry
      </Button>
    </main>
  );
}
