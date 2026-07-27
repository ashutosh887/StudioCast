"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import WorkspaceMark from "@/components/WorkspaceMark";

export default function AppShell({
  wide = false,
  children,
}: {
  wide?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex w-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="flex h-14 items-center justify-between gap-4 px-5 sm:px-7">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-sm">
            <WorkspaceMark />
            <span className="font-display text-[1.0625rem] font-semibold leading-none tracking-[-0.02em]">
              StudioCast
            </span>
          </Link>
          <Link
            href="/explore"
            className="shrink-0 rounded-sm font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-foreground"
          >
            Explore
          </Link>
        </div>
      </header>

      {wide ? (
        <main className="flex-1">{children}</main>
      ) : (
        <main className="flex-1 px-5 py-6 sm:px-7 sm:py-8">
          <div key={pathname} className="cue-in mx-auto flex w-full max-w-5xl flex-col gap-5">
            {children}
          </div>
        </main>
      )}
    </div>
  );
}
