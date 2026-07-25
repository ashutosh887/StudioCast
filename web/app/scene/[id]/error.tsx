"use client";

export default function SceneError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-semibold">This scene is taking a moment</h1>
      <p className="text-sm text-zinc-500">
        We couldn&apos;t reach the studio just now. The link is fine — try again.
      </p>
      <button
        onClick={reset}
        className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white dark:bg-white dark:text-black"
      >
        Retry
      </button>
    </main>
  );
}
