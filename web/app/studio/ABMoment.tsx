"use client";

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
        setErr("playback was blocked — tap again");
      },
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">Hear the flag</span>
        <span className="font-mono text-xs text-zinc-400">
          {ab.line_id} · directed {ab.directed_emotion}
        </span>
      </div>
      {line && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          “{line.text}”
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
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

      <p className="text-xs text-zinc-500">
        Same line, same cast. QC held the flat take because delivery missed the
        direction — this is the take after regenerate.
      </p>
      {err && <p className="text-xs text-red-500">{err}</p>}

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
  const tint = flagged
    ? "border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30"
    : "border-emerald-300 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30";
  const dot = flagged ? "text-amber-600" : "text-emerald-600";
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition ${tint} ${
        active ? "ring-2 ring-zinc-400" : ""
      }`}
    >
      <span className={`text-base ${dot}`}>{active ? "❚❚" : "►"}</span>
      <span className="flex flex-col">
        <span className="text-sm font-medium">{title}</span>
        <span className="font-mono text-xs text-zinc-500">{caption}</span>
      </span>
    </button>
  );
}
