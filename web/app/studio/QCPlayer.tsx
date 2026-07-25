"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin from "wavesurfer.js/plugins/regions";
import { API_BASE, regenerateLine } from "@/lib/api";
import type { LineCheck, LineTiming, QCFlag, QCReport } from "@/lib/types";

type FlagKind = "mispronunciation" | "emotion" | "pacing" | "clean";

const REGION: Record<FlagKind, { fill: string; dot: string; label: string }> = {
  mispronunciation: { fill: "rgba(239,68,68,0.28)", dot: "bg-red-500", label: "Mispronunciation" },
  emotion: { fill: "rgba(245,158,11,0.32)", dot: "bg-amber-500", label: "Emotion mismatch" },
  pacing: { fill: "rgba(59,130,246,0.28)", dot: "bg-blue-500", label: "Pacing" },
  clean: { fill: "rgba(113,113,122,0.16)", dot: "bg-zinc-400", label: "Clean" },
};

const BASIS_LABEL: Record<string, string> = {
  model: "SER model",
  prosody: "prosody proxy",
  text: "text proxy",
  audio_llm: "gpt-audio",
};

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function QCPlayer({
  report,
  text,
  onRegenerated,
}: {
  report: QCReport;
  text: string;
  onRegenerated: (r: QCReport) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [failed, setFailed] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);

  const [regenErr, setRegenErr] = useState<string | null>(null);

  const regen = async (lineId: string) => {
    setRegenBusy(true);
    setRegenErr(null);
    try {
      onRegenerated(await regenerateLine<QCReport>(text, lineId));
    } catch (e) {
      setRegenErr(e instanceof Error ? e.message : "regenerate failed");
    } finally {
      setRegenBusy(false);
    }
  };
  const [active, setActive] = useState<string | null>(
    report.summary.flagged_line_ids[0] ?? report.timeline[0]?.line_id ?? null,
  );

  const flagByLine = useMemo(() => {
    const m = new Map<string, QCFlag>();
    for (const f of report.flags) m.set(f.line_id, f);
    return m;
  }, [report.flags]);

  const checkByLine = useMemo(() => {
    const m = new Map<string, LineCheck>();
    for (const c of report.line_checks) m.set(c.line_id, c);
    return m;
  }, [report.line_checks]);

  const kindOf = (t: LineTiming): FlagKind =>
    (flagByLine.get(t.line_id)?.type as FlagKind) ?? "clean";

  const url = report.render ? `${API_BASE}/renders/${report.render}` : null;
  // Rebuild the waveform when the render OR the region set changes, so regions
  // stay in sync even if two reports share a render filename.
  const regionSig = report.timeline
    .map((t) => `${t.line_id}:${t.start_s}:${t.end_s}:${kindOf(t)}`)
    .join("|");

  useEffect(() => {
    if (!url || !containerRef.current) return;
    setReady(false);
    setFailed(false);

    const regions = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 72,
      waveColor: "#a1a1aa",
      progressColor: "#3f3f46",
      cursorColor: "#71717a",
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      url,
      plugins: [regions],
    });
    wsRef.current = ws;

    ws.on("ready", () => {
      setReady(true);
      for (const t of report.timeline) {
        regions.addRegion({
          id: t.line_id,
          start: t.start_s,
          end: t.end_s,
          color: REGION[kindOf(t)].fill,
          drag: false,
          resize: false,
          content: t.character,
        });
      }
    });
    ws.on("timeupdate", (t) => setNow(t));
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    ws.on("error", () => setFailed(true));

    regions.on("region-clicked", (region, e) => {
      e.stopPropagation();
      setActive(region.id);
      ws.setTime(region.start);
    });

    return () => {
      wsRef.current = null;
      ws.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, regionSig]);

  const jumpTo = (line_id: string) => {
    setActive(line_id);
    const t = report.timeline.find((x) => x.line_id === line_id);
    if (t) wsRef.current?.setTime(t.start_s);
  };

  const activeTiming = report.timeline.find((t) => t.line_id === active) ?? null;
  const activeFlag = active ? flagByLine.get(active) : undefined;
  const activeCheck = active ? checkByLine.get(active) : undefined;

  if (!url) return null;

  return (
    <div className="flex flex-col gap-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
      <div className="flex items-center gap-3">
        <button
          onClick={() => wsRef.current?.playPause()}
          disabled={!ready}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white disabled:opacity-40 dark:bg-white dark:text-black"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? "❚❚" : "►"}
        </button>
        <span className="font-mono text-xs text-zinc-500">
          {fmt(now)} / {fmt(report.duration_s ?? 0)}
        </span>
        {!ready && !failed && (
          <span className="text-xs text-zinc-400">decoding render…</span>
        )}
        {failed && (
          <span className="text-xs text-red-500">
            could not load render — check the API is serving /renders
          </span>
        )}
      </div>

      <div ref={containerRef} className="w-full" />

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
        {(["mispronunciation", "emotion", "pacing", "clean"] as FlagKind[]).map(
          (k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-sm ${REGION[k].dot}`} />
              {REGION[k].label}
            </span>
          ),
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {report.timeline.map((t) => {
          const k = kindOf(t);
          const on = t.line_id === active;
          return (
            <button
              key={t.line_id}
              onClick={() => jumpTo(t.line_id)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                on
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-black"
                  : "border-zinc-200 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${REGION[k].dot}`} />
              {t.character} · {fmt(t.start_s)}
            </button>
          );
        })}
      </div>

      {activeTiming && (
        <div className="rounded-lg bg-zinc-50 p-4 text-sm dark:bg-zinc-900/60">
          <div className="mb-2 flex items-center gap-2">
            <span className="font-medium">{activeTiming.character}</span>
            <span className="font-mono text-xs text-zinc-400">
              {activeTiming.line_id} · {fmt(activeTiming.start_s)}–
              {fmt(activeTiming.end_s)}
            </span>
          </div>
          <p className="mb-3 text-zinc-600 dark:text-zinc-400">
            “{activeTiming.text}”
          </p>
          {activeCheck && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-zinc-500">
              <span>
                directed {activeCheck.directed_emotion} / heard{" "}
                <span
                  className={
                    activeCheck.emotion_agreement
                      ? "text-emerald-600"
                      : "text-amber-600"
                  }
                >
                  {activeCheck.detected_emotion}
                </span>
              </span>
              <span>{activeCheck.wpm} wpm</span>
              <span>
                {typeof activeCheck.wer === "number"
                  ? `wer ${activeCheck.wer.toFixed(2)}`
                  : "not transcribed"}
              </span>
            </div>
          )}
          {activeCheck && (
            <p className="mt-1 font-mono text-[11px] text-zinc-400">
              dual path — SER {activeCheck.ser_emotion}
              {activeCheck.ser_basis ? ` (${BASIS_LABEL[activeCheck.ser_basis]})` : ""} ·
              audio-LLM {activeCheck.audiollm_emotion}
              {activeCheck.audiollm_basis
                ? ` (${BASIS_LABEL[activeCheck.audiollm_basis]})`
                : ""}
              {typeof activeCheck.arousal === "number"
                ? ` · arousal ${activeCheck.arousal.toFixed(2)}`
                : ""}
              {"  "}(flag only when both disagree with the direction)
            </p>
          )}
          {activeFlag && (
            <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <span className="font-semibold uppercase tracking-wide">
                {activeFlag.severity} · {activeFlag.type}
              </span>{" "}
              — {activeFlag.detail}
            </p>
          )}
          {activeFlag && (
            <button
              onClick={() => regen(activeFlag.line_id)}
              disabled={regenBusy}
              className="mt-3 rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-black"
            >
              {regenBusy ? "Regenerating…" : "Regenerate this line"}
            </button>
          )}
          {regenErr && (
            <p className="mt-2 text-xs text-red-500">{regenErr}</p>
          )}
          {active &&
            !activeFlag &&
            (report.regenerated_line_ids ?? []).includes(active) && (
              <p className="mt-3 text-xs text-emerald-600">
                Re-rendered ✓ — delivery now matches the direction, verdict
                cleared to publish.
              </p>
            )}
        </div>
      )}
    </div>
  );
}
