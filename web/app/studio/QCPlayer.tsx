"use client";

/**
 * The QC readout is a piece of studio hardware: a fixed ink surface in both colour schemes, matching
 * the panel on the landing page. Wavesurfer and the region fills therefore take the literal
 * `--panel-*` values, because a canvas cannot resolve `var()`. Crimson marks a flagged line, on a
 * ladder from mispronunciation down to pacing, and violet marks a line that agreed with its
 * direction.
 */

import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin from "wavesurfer.js/plugins/regions";
import { Button } from "@/components/ui/button";
import { API_BASE, regenerateLine } from "@/lib/api";
import type { LineCheck, LineTiming, QCFlag, QCReport } from "@/lib/types";

type FlagKind = "mispronunciation" | "emotion" | "pacing" | "clean";

const REGION: Record<FlagKind, { fill: string; dot: string; label: string }> = {
  mispronunciation: {
    fill: "rgba(250,41,55,0.32)",
    dot: "bg-panel-held",
    label: "Mispronunciation",
  },
  emotion: {
    fill: "rgba(250,41,55,0.22)",
    dot: "bg-panel-held/70",
    label: "Emotion mismatch",
  },
  pacing: {
    fill: "rgba(250,41,55,0.13)",
    dot: "bg-panel-held/40",
    label: "Pacing",
  },
  clean: {
    fill: "rgba(197,138,255,0.14)",
    dot: "bg-panel-agreed/60",
    label: "Clean",
  },
};

const WAVE_COLOR = "#4f4f4f";
const WAVE_PROGRESS = "#e8e8e8";
const WAVE_CURSOR = "#ffffff";

const BASIS_LABEL: Record<string, string> = {
  model: "SER model",
  prosody: "prosody proxy",
  text: "text proxy",
  audio_llm: "gpt-audio",
};

const PANEL_EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-panel-dim";
const PANEL_READOUT = "font-mono text-[10px] leading-relaxed tracking-[0.04em]";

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
      height: 80,
      waveColor: WAVE_COLOR,
      progressColor: WAVE_PROGRESS,
      cursorColor: WAVE_CURSOR,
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
    <figure className="overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-panel-rule bg-panel-raised px-5 py-3.5">
        <span className="flex items-center gap-3">
          <Button
            onClick={() => wsRef.current?.playPause()}
            disabled={!ready}
            size="icon-lg"
            className="rounded-full bg-panel-ink text-panel hover:bg-white"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </Button>
          <span className={`${PANEL_READOUT} text-panel-ink`}>
            {fmt(now)} / {fmt(report.duration_s ?? 0)}
          </span>
        </span>
        <span className={PANEL_EYEBROW}>
          {!ready && !failed
            ? "decoding render…"
            : failed
              ? "render unavailable"
              : "listen back"}
        </span>
      </figcaption>

      {failed && (
        <p className={`${PANEL_READOUT} border-b border-panel-rule px-5 py-2.5 text-panel-held-ink`}>
          could not load render. Check the API is serving /renders.
        </p>
      )}

      <div ref={containerRef} className="w-full px-5 pb-1 pt-4" />

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-5 pb-4 pt-2">
        {(["mispronunciation", "emotion", "pacing", "clean"] as FlagKind[]).map((k) => (
          <span
            key={k}
            className={`flex items-center gap-1.5 ${PANEL_READOUT} text-panel-dim`}
          >
            <span aria-hidden="true" className={`size-2 rounded-[2px] ${REGION[k].dot}`} />
            {REGION[k].label}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-panel-rule/70 px-5 py-4">
        {report.timeline.map((t) => {
          const k = kindOf(t);
          const on = t.line_id === active;
          return (
            <Button
              key={t.line_id}
              onClick={() => jumpTo(t.line_id)}
              variant="ghost"
              size="sm"
              aria-pressed={on}
              className={`h-7 gap-2 rounded-full border px-3 ${PANEL_READOUT} ${
                on
                  ? "border-panel-ink bg-panel-ink text-panel hover:bg-white dark:hover:bg-white"
                  : "border-panel-rule text-panel-dim hover:bg-panel-raised hover:text-panel-ink dark:hover:bg-panel-raised"
              }`}
            >
              <span aria-hidden="true" className={`size-1.5 rounded-full ${REGION[k].dot}`} />
              {t.character} · {fmt(t.start_s)}
            </Button>
          );
        })}
      </div>

      {activeTiming && (
        <div className="flex flex-col gap-3 border-t border-panel-rule bg-panel-raised px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className={PANEL_EYEBROW}>{activeTiming.character}</span>
            <span className={`${PANEL_READOUT} text-panel-dim/80`}>
              {activeTiming.line_id} · {fmt(activeTiming.start_s)} to {fmt(activeTiming.end_s)}
            </span>
          </div>

          <p className="font-display text-[1.0625rem] leading-snug text-panel-ink">
            &ldquo;{activeTiming.text}&rdquo;
          </p>

          {activeCheck && (
            <div
              className={`flex flex-wrap gap-x-5 gap-y-1 ${PANEL_READOUT} text-panel-dim`}
            >
              <span>
                directed {activeCheck.directed_emotion} / heard{" "}
                <span
                  className={
                    activeCheck.emotion_agreement ? "text-panel-agreed" : "text-panel-held-ink"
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
            <p className={`${PANEL_READOUT} text-panel-dim/75`}>
              dual path: SER {activeCheck.ser_emotion}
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
            <div className="flex flex-col gap-1.5 border-l-2 border-panel-held bg-panel-held/[0.08] px-3.5 py-2.5">
              <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-panel-held-ink">
                {activeFlag.severity} · {activeFlag.type}
              </span>
              <p className="text-[0.8125rem] leading-relaxed text-panel-ink/85">
                {activeFlag.detail}
              </p>
            </div>
          )}

          {activeFlag && (
            <Button
              onClick={() => regen(activeFlag.line_id)}
              disabled={regenBusy}
              size="sm"
              className="h-8 w-fit rounded-full bg-panel-held px-3.5 text-panel hover:bg-panel-held/85"
            >
              {regenBusy ? "Regenerating…" : "Regenerate this line"}
            </Button>
          )}

          {regenErr && (
            <p className={`${PANEL_READOUT} text-panel-held-ink`}>{regenErr}</p>
          )}

          {active &&
            !activeFlag &&
            (report.regenerated_line_ids ?? []).includes(active) && (
              <p className={`${PANEL_READOUT} text-panel-agreed`}>
                Re-rendered ✓ · delivery now matches the direction, verdict cleared to publish.
              </p>
            )}
        </div>
      )}
    </figure>
  );
}
