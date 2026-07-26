import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        404
      </span>
      <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
        Nothing published here.
      </h1>
      <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
        That share link has expired or never existed. Published scenes live in the feed.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link href="/explore" className="rounded-full bg-foreground px-4 py-2 text-[0.8125rem] font-medium text-background">
          Hear a published scene
        </Link>
        <Link href="/studio" className="rounded-full px-4 py-2 text-[0.8125rem] font-medium ring-1 ring-border">
          Open the studio
        </Link>
      </div>
    </main>
  );
}
