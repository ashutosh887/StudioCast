"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { saveChapter } from "@/lib/api";
import {
  CHAPTER_ACCEPT,
  CHAPTER_ACCEPT_LABEL,
  ChapterFileError,
  MAX_CHAPTER_CHARS,
  readChapterFile,
} from "@/lib/chapterfile";
import { writeSource } from "@/lib/source";
import type { Chapter, SeriesDetail } from "@/lib/types";

const AUTOSAVE_MS = 900;
const MAX_FILES = 10;

const STATUS_TONE: Record<Chapter["status"], string> = {
  draft: "text-muted-foreground",
  analyzed: "text-muted-foreground",
  rendered: "text-muted-foreground",
  published: "text-agreed",
};

export default function SeriesWorkspace({ detail }: { detail: SeriesDetail }) {
  const [chapters, setChapters] = useState<Chapter[]>(detail.chapters);
  const [selectedId, setSelectedId] = useState<string | null>(detail.chapters[0]?.id ?? null);
  const [draft, setDraft] = useState<string>(detail.chapters[0]?.source_text ?? "");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();
  const seriesId = detail.series.id;

  const selected = chapters.find((c) => c.id === selectedId) ?? null;

  const persist = useCallback(
    async (patch: Parameters<typeof saveChapter>[1]) => {
      setSaving("saving");
      try {
        const row = await saveChapter(seriesId, patch);
        setChapters((list) => {
          const next = list.some((c) => c.id === row.id)
            ? list.map((c) => (c.id === row.id ? row : c))
            : [...list, row];
          return next.sort((a, b) => a.chapter_index - b.chapter_index);
        });
        setSaving("saved");
        return row;
      } catch {
        setSaving("error");
        return null;
      }
    },
    [seriesId],
  );

  useEffect(() => {
    if (!selected) return;
    if (draft === selected.source_text) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void persist({ id: selected.id, source_text: draft });
    }, AUTOSAVE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, selected, persist]);

  const select = (chapter: Chapter) => {
    setSelectedId(chapter.id);
    setDraft(chapter.source_text);
    setSaving("idle");
  };

  const addChapter = async () => {
    const row = await persist({ title: `Chapter ${chapters.length + 1}` });
    if (row) select(row);
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setNotice(null);
    const picked = Array.from(files);
    if (picked.length > MAX_FILES) {
      setNotice(`That is ${picked.length} files. Up to ${MAX_FILES} at a time.`);
      return;
    }
    const rejected: string[] = [];
    for (const file of picked) {
      try {
        const chapter = await readChapterFile(file);
        await persist({ title: chapter.title, source_text: chapter.text });
      } catch (err) {
        rejected.push(
          err instanceof ChapterFileError ? err.message : `${file.name} could not be read`,
        );
      }
    }
    if (rejected.length) setNotice(rejected.join(" · "));
  };

  return (
    <div className="page-shell grid gap-8 pt-8 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            chapters
          </span>
          <Button onClick={addChapter} variant="outline" size="sm" className="h-7 rounded-lg px-2.5 text-[0.75rem]">
            Add
          </Button>
        </div>

        {chapters.length === 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            No chapters yet. Add one, or upload chapter files below.
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border">
            {chapters.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => select(c)}
                  aria-current={c.id === selectedId}
                  className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/[0.03] ${
                    c.id === selectedId ? "bg-foreground/[0.05]" : ""
                  }`}
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                    {c.chapter_index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem]">{c.title}</span>
                  <span
                    className={`shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] ${STATUS_TONE[c.status]}`}
                  >
                    {c.status}
                  </span>
                  {c.qc_verdict && (
                    <Badge
                      variant="outline"
                      className={`shrink-0 font-mono text-[9px] font-normal uppercase tracking-[0.12em] ${
                        c.qc_verdict === "publish" ? "border-agreed/40 text-agreed" : "border-held/45 text-held"
                      }`}
                    >
                      {c.qc_verdict}
                    </Badge>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}

        <label className="flex cursor-pointer flex-col gap-1.5 rounded-xl border border-dashed border-border px-3.5 py-3 transition-colors hover:border-foreground/25">
          <span className="text-[0.8125rem] font-medium">Upload chapters</span>
          <span className="text-[0.75rem] leading-relaxed text-muted-foreground">
            {CHAPTER_ACCEPT_LABEL}, up to {MAX_FILES} files. Each becomes one chapter, in order.
          </span>
          <input
            type="file"
            accept={CHAPTER_ACCEPT}
            multiple
            className="sr-only"
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = "";
            }}
          />
        </label>

        {notice && <p className="font-mono text-[11px] leading-relaxed text-destructive">{notice}</p>}

        <p className="text-[0.75rem] leading-relaxed text-muted-foreground">
          Per-character continuity across chapters needs voice embedding weights, which this build
          does not carry. The column stays empty rather than showing a number nobody measured.
        </p>
      </section>

      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            {selected ? selected.title : "no chapter selected"}
          </span>
          <span className="flex items-center gap-3">
            <span className="font-mono text-[10px] tracking-[0.03em] text-muted-foreground">
              {saving === "saving"
                ? "saving…"
                : saving === "saved"
                  ? "saved"
                  : saving === "error"
                    ? "could not save"
                    : ""}
            </span>
            {selected && draft.trim() && (
              <Button
                onClick={() => {
                  writeSource(draft, selected.title);
                  router.push("/studio/run");
                }}
                variant="outline"
                size="sm"
                className="h-7 rounded-full px-3 text-[0.75rem]"
              >
                Open in the console
              </Button>
            )}
          </span>
        </div>

        {selected ? (
          <>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, MAX_CHAPTER_CHARS))}
              placeholder="Paste this chapter's text."
              aria-label="Chapter text"
              className="min-h-[24rem] w-full resize-y rounded-xl border border-border bg-background p-4 font-mono text-[12px] leading-[1.7] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="text-[0.75rem] text-muted-foreground">
              {draft.length.toLocaleString()} of {MAX_CHAPTER_CHARS.toLocaleString()} characters. Edits save
              on their own, so leaving and coming back loses nothing.
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">Add a chapter to start writing.</p>
        )}
      </section>
    </div>
  );
}
