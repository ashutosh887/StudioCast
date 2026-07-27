"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import AppShell from "../AppShell";
import { demoScenes, type DemoScene } from "@/lib/api";
import { writeSource } from "@/lib/source";

const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground";

export default function StudioLauncher() {
  const router = useRouter();
  const [scenes, setScenes] = useState<DemoScene[] | null>(null);

  useEffect(() => {
    let alive = true;
    demoScenes()
      .then((list) => alive && setScenes(list))
      .catch(() => alive && setScenes([]));
    return () => {
      alive = false;
    };
  }, []);

  const open = useCallback(
    (body: string, label: string) => {
      if (!body.trim()) return;
      writeSource(body, label);
      router.push("/studio/run");
    },
    [router],
  );

  return (
    <AppShell>
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em]">
          Pick a chapter and watch it run.
        </h1>
        <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
          The console reads it, casts it, renders it, and listens back before anything ships.
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <span className={EYEBROW}>ready to run</span>
        <ul className="grid gap-3 sm:grid-cols-2">
          {(scenes ?? []).map((s) => (
            <li key={s.label}>
              <button
                type="button"
                onClick={() => open(s.text, s.label)}
                className="flex h-full w-full cursor-pointer flex-col gap-2 rounded-xl border border-border p-4 text-left transition-colors hover:border-foreground/30 hover:bg-muted/40"
              >
                <span className="font-display text-[1.0625rem] font-semibold leading-tight tracking-[-0.02em]">
                  {s.label}
                </span>
                <span className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                  {s.note}
                </span>
                <span className={`mt-auto pt-1 ${EYEBROW}`}>
                  {s.text.trim().split(/\s+/).length} words
                </span>
              </button>
            </li>
          ))}
          {scenes === null &&
            [0, 1].map((i) => (
              <li
                key={i}
                aria-hidden="true"
                className="h-[7.5rem] animate-pulse rounded-xl bg-foreground/5"
              />
            ))}
          {scenes?.length === 0 && (
            <li className="rounded-xl border border-dashed border-border p-4 text-[0.8125rem] text-muted-foreground">
              No ready-made chapters are reachable. Check the API is running.
            </li>
          )}
        </ul>
      </section>

      <p className="rounded-xl border border-dashed border-border p-4 text-[0.8125rem] leading-relaxed text-muted-foreground">
        These are the chapters this build ships with, and they run end to end in the browser.
      </p>
    </AppShell>
  );
}
