"use client";

import { Button } from "@/components/ui/button";

export default function RouteError({
  title,
  body,
  reset,
}: {
  title: string;
  body: string;
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="font-display text-[1.375rem] font-semibold tracking-[-0.02em]">{title}</h1>
      <p className="leading-relaxed text-muted-foreground">{body}</p>
      <Button onClick={reset} size="lg" className="h-9 rounded-full px-4">
        Retry
      </Button>
    </main>
  );
}
