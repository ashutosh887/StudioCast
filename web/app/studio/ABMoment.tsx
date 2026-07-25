"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";
import type { QCReport } from "@/lib/types";

type Side = "flat" | "directed";

export default function ABMoment({ report }: { report: QCReport }) {
  const ab = report.ab_demo;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<Side | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const stop = () => setPlaying(null);
    const onError = () => {
      setPlaying(null);
      setErr("couldn't load that clip");
    };
    a.addEventListener("ended", stop);
    a.addEventListener("pause", stop);
    a.addEventListener("error", onError);
    return () => {
      a.removeEventListener("ended", stop);
      a.removeEventListener("pause", stop);
      a.removeEventListener("error", onError);
    };
  }, []);

  if (!ab) return null;

  const line = report.timeline.find((t) => t.line_id === ab.line_id);
  const check = report.line_checks.find((c) => c.line_id === ab.line_id);

  const play = (side: Side) => {
    const a = audioRef.current;
    if (!a) return;
    if (playing === side) {
      a.pause();
      return;
    }
    const file = side === "flat" ? ab.flat_render : ab.directed_render;
    a.src = `${API_BASE}/renders/${file}`;
    a.currentTime = 0;
    setErr(null);
    a.play().then(
      () => setPlaying(side),
      () => {
        setPlaying(null);
        setErr("playback was blocked. Tap again.");
      },
    );
  };

  return (
    <div className="flex flex-col gap-3.5 rounded-xl border border-border bg-muted/30 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          hear the flag
        </span>
        <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          {ab.line_id} · directed {ab.directed_emotion}
        </span>
      </div>
      {line && (
        <p className="font-display text-[1.0625rem] leading-snug">
          &ldquo;{line.text}&rdquo;
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <ABButton
          side="flat"
          active={playing === "flat"}
          onClick={() => play("flat")}
          title="Flagged take"
          caption={
            check
              ? `heard ${check.detected_emotion} · held`
              : "held for re-render"
          }
        />
        <ABButton
          side="directed"
          active={playing === "directed"}
          onClick={() => play("directed")}
          title="Re-rendered"
          caption={`directed ${ab.directed_emotion} · publish`}
        />
      </div>

      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
        Same line, same cast. QC held the flat take because delivery missed the direction. This is
        the take after regenerate. Both clips are pre-rendered and shipped with the cached scene, so
        this comparison plays with no network.
      </p>
      {err && (
        <p className="font-mono text-[11px] text-destructive">{err}</p>
      )}

      <audio ref={audioRef} preload="none" className="hidden" />
    </div>
  );
}

function ABButton({
  side,
  active,
  onClick,
  title,
  caption,
}: {
  side: Side;
  active: boolean;
  onClick: () => void;
  title: string;
  caption: string;
}) {
  const flagged = side === "flat";
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex cursor-pointer items-center gap-3 rounded-xl border border-l-2 bg-card px-3.5 py-3 text-left transition-colors hover:bg-muted/60 ${
        flagged ? "border-border border-l-held" : "border-border border-l-agreed"
      } ${active ? "bg-muted/60" : ""}`}
    >
      <span
        aria-hidden="true"
        className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
          flagged ? "bg-held text-background" : "bg-agreed text-background"
        }`}
      >
        {active ? <Pause className="size-3" /> : <Play className="size-3" />}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[0.8125rem] font-medium">{title}</span>
        <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          {caption}
        </span>
      </span>
    </button>
  );
}
