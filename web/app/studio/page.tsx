"use client";

import { Show } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../AppShell";
import { Button } from "@/components/ui/button";
import { demoScenes, type DemoScene } from "@/lib/api";
import {
  CHAPTER_ACCEPT,
  CHAPTER_ACCEPT_LABEL,
  ChapterFileError,
  readChapterFile,
} from "@/lib/chapterfile";
import { writeSource } from "@/lib/source";

const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground";

export default function StudioLauncher() {
  const router = useRouter();
  const [scenes, setScenes] = useState<DemoScene[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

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

  const take = async (file: File | null) => {
    setError(null);
    if (!file) return;
    try {
      const chapter = await readChapterFile(file);
      open(chapter.text, chapter.title);
    } catch (err) {
      setError(
        err instanceof ChapterFileError
          ? err.message
          : `${file.name} could not be read as a chapter.`,
      );
    }
  };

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

      <Show when="signed-in">
        <section className="flex flex-col gap-3">
          <span className={EYEBROW}>your own chapter</span>
          <div className="flex flex-col overflow-hidden rounded-xl border border-border">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              aria-label="Your chapter text"
              placeholder="Paste a chapter here."
              maxLength={50000}
              className="min-h-[10rem] w-full resize-y bg-transparent p-4 text-[0.875rem] leading-relaxed outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-3 py-2">
              <span className="font-mono text-[10px] tabular-nums tracking-[0.06em] text-muted-foreground">
                {error ? (
                  <span className="text-destructive">{error}</span>
                ) : (
                  `${text.trim() ? text.trim().split(/\s+/).length : 0} words`
                )}
              </span>
              <span className="flex items-center gap-2">
                <input
                  ref={input}
                  type="file"
                  accept={CHAPTER_ACCEPT}
                  onChange={(e) => take(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <Button
                  onClick={() => input.current?.click()}
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full px-3"
                >
                  Upload {CHAPTER_ACCEPT_LABEL}
                </Button>
                <Button
                  onClick={() => open(text, "Your script")}
                  disabled={!text.trim()}
                  size="sm"
                  className="h-8 rounded-full px-3.5"
                >
                  Open in the console
                </Button>
              </span>
            </div>
          </div>
        </section>
      </Show>

      <Show when="signed-out">
        <p className="rounded-xl border border-dashed border-border p-4 text-[0.8125rem] leading-relaxed text-muted-foreground">
          These are the chapters this build ships with, and they run end to end without an account.
          Sign in to bring your own chapter, keep a series and publish.
        </p>
      </Show>
    </AppShell>
  );
}
