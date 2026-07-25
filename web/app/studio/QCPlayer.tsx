"use client";

import { Pause, Play, Repeat, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin from "wavesurfer.js/plugins/regions";
import { Button } from "@/components/ui/button";
import { API_BASE, recordFlagFeedback, regenerateLine } from "@/lib/api";
import type { LineCheck, LineTiming, QCFlag, QCReport } from "@/lib/types";

type FlagKind = "mispronunciation" | "emotion" | "pacing" | "clean";

const REGION: Record<
  FlagKind,
  { token: string; alpha: number; dot: string; label: string }
> = {
  mispronunciation: {
    token: "--panel-held",
    alpha: 0.32,
    dot: "bg-panel-held",
    label: "Mispronunciation",
  },
  emotion: {
    token: "--panel-held",
    alpha: 0.22,
    dot: "bg-panel-held/70",
    label: "Emotion mismatch",
  },
  pacing: {
    token: "--panel-held",
    alpha: 0.13,
    dot: "bg-panel-held/40",
    label: "Pacing",
  },
  clean: {
    token: "--panel-agreed",
    alpha: 0.14,
    dot: "bg-panel-agreed/60",
    label: "Clean",
  },
};

const WAVE_ALPHA = 0.55;
const ZOOM_MIN = 12;
const ZOOM_MAX = 400;
const ZOOM_STEP = 4;
const RATES = [0.75, 1, 1.25, 1.5];
const PREV_RESTART_S = 0.75;
const NEXT_EPSILON_S = 0.15;

const BASIS_LABEL: Record<string, string> = {
  model: "SER model",
  prosody: "prosody proxy",
  text: "text proxy",
  audio_llm: "gpt-audio",
};

const PANEL_EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-panel-dim";
const PANEL_READOUT = "font-mono text-[10px] leading-relaxed tracking-[0.04em]";
const RANGE =
  "h-1 cursor-pointer appearance-none rounded-full bg-panel-rule accent-panel-ink";

function tint(host: HTMLElement, token: string, alpha: number): string {
  // Wavesurfer paints on a canvas, which cannot resolve var(); the probe resolves it to channels.
  const probe = document.createElement("span");
  probe.style.color = `var(${token})`;
  probe.style.display = "none";
  host.appendChild(probe);
  const channels = getComputedStyle(probe).color.match(/[\d.]+/g);
  probe.remove();
  const [r, g, b] = channels ?? ["240", "240", "240"];
  return `rgba(${r},${g},${b},${alpha})`;
}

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
  const loopRef = useRef<{ start: number; end: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const [loop, setLoop] = useState(false);

  const [regenErr, setRegenErr] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<Record<string, string>>({});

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

  const judge = async (lineId: string, action: "accepted_flag" | "rejected_flag") => {
    setRegenErr(null);
    try {
      await recordFlagFeedback(text, lineId, action);
      setFeedback((f) => ({ ...f, [lineId]: action }));
    } catch (e) {
      setRegenErr(e instanceof Error ? e.message : "could not record that");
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
  const regionSig = report.timeline
    .map((t) => `${t.line_id}:${t.start_s}:${t.end_s}:${kindOf(t)}`)
    .join("|");

  useEffect(() => {
    const host = containerRef.current;
    if (!url || !host) return;
    setReady(false);
    setFailed(false);

    const fills = Object.fromEntries(
      Object.entries(REGION).map(([k, v]) => [k, tint(host, v.token, v.alpha)]),
    ) as Record<FlagKind, string>;

    const regions = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: host,
      height: 80,
      waveColor: tint(host, "--panel-dim", WAVE_ALPHA),
      progressColor: tint(host, "--panel-ink", 1),
      cursorColor: tint(host, "--panel-ink", 1),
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
      setDuration(ws.getDuration());
      setZoom((z) =>
        z > ZOOM_MIN
          ? z
          : Math.min(
              ZOOM_MAX,
              Math.max(
                ZOOM_MIN,
                Math.round(host.clientWidth / Math.max(ws.getDuration(), 1)),
              ),
            ),
      );
      for (const t of report.timeline) {
        regions.addRegion({
          id: t.line_id,
          start: t.start_s,
          end: t.end_s,
          color: fills[kindOf(t)],
          drag: false,
          resize: false,
          content: t.character,
        });
      }
    });
    ws.on("timeupdate", (t) => {
      setNow(t);
      const range = loopRef.current;
      if (range && t >= range.end) ws.setTime(range.start);
    });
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

  useEffect(() => {
    if (ready) wsRef.current?.setPlaybackRate(rate, true);
  }, [rate, ready]);

  useEffect(() => {
    if (ready) wsRef.current?.setVolume(volume);
  }, [volume, ready]);

  useEffect(() => {
    if (ready) wsRef.current?.zoom(zoom);
  }, [zoom, ready]);

  const jumpTo = (line_id: string) => {
    setActive(line_id);
    const t = report.timeline.find((x) => x.line_id === line_id);
    if (t) wsRef.current?.setTime(t.start_s);
  };

  const activeTiming = report.timeline.find((t) => t.line_id === active) ?? null;
  const activeFlag = active ? flagByLine.get(active) : undefined;
  const activeCheck = active ? checkByLine.get(active) : undefined;

  useEffect(() => {
    loopRef.current =
      loop && activeTiming
        ? { start: activeTiming.start_s, end: activeTiming.end_s }
        : null;
  }, [loop, activeTiming]);

  const ordered = useMemo(
    () => [...report.timeline].sort((a, b) => a.start_s - b.start_s),
    [report.timeline],
  );
  const prevLine =
    [...ordered].reverse().find((t) => t.start_s < now - PREV_RESTART_S) ?? null;
  const nextLine = ordered.find((t) => t.start_s > now + NEXT_EPSILON_S) ?? null;

  const stepTo = (t: LineTiming | null) => {
    if (!t) return;
    setActive(t.line_id);
    wsRef.current?.setTime(t.start_s);
  };

  const toggleLoop = () => {
    setLoop((on) => {
      if (!on && activeTiming) wsRef.current?.setTime(activeTiming.start_s);
      return !on;
    });
  };

  if (!url) return null;

  return (
    <figure className="overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-panel-rule bg-panel-raised px-5 py-3.5">
        <span className="flex items-center gap-2.5">
          <Button
            onClick={() => stepTo(prevLine)}
            disabled={!ready || !prevLine}
            variant="ghost"
            size="icon-sm"
            className="rounded-full text-panel-dim hover:bg-panel hover:text-panel-ink dark:hover:bg-panel"
            aria-label="Previous line"
          >
            <SkipBack aria-hidden="true" />
          </Button>
          <Button
            onClick={() => wsRef.current?.playPause()}
            disabled={!ready}
            size="icon-lg"
            className="rounded-full bg-panel-ink text-panel hover:bg-white"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </Button>
          <Button
            onClick={() => stepTo(nextLine)}
            disabled={!ready || !nextLine}
            variant="ghost"
            size="icon-sm"
            className="rounded-full text-panel-dim hover:bg-panel hover:text-panel-ink dark:hover:bg-panel"
            aria-label="Next line"
          >
            <SkipForward aria-hidden="true" />
          </Button>
          <span
            aria-live="off"
            className={`${PANEL_READOUT} tabular-nums text-panel-ink`}
          >
            {fmt(now)} / {fmt(duration || report.duration_s || 0)}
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

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-panel-rule/70 px-5 py-3.5">
        <label className="flex items-center gap-2.5">
          <span className={PANEL_EYEBROW}>zoom</span>
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={ZOOM_STEP}
            value={zoom}
            disabled={!ready}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Waveform zoom in pixels per second"
            className={`${RANGE} w-28`}
          />
          <span className={`${PANEL_READOUT} tabular-nums text-panel-dim`}>
            {zoom} px/s
          </span>
        </label>

        <span
          role="group"
          aria-label="Playback speed"
          className="flex items-center gap-2"
        >
          <span className={PANEL_EYEBROW}>speed</span>
          {RATES.map((r) => (
            <Button
              key={r}
              onClick={() => setRate(r)}
              disabled={!ready}
              variant="ghost"
              size="xs"
              aria-pressed={rate === r}
              aria-label={`Play at ${r} times speed`}
              className={`h-6 rounded-full border px-2 ${PANEL_READOUT} ${
                rate === r
                  ? "border-panel-ink bg-panel-ink text-panel hover:bg-white dark:hover:bg-white"
                  : "border-panel-rule text-panel-dim hover:bg-panel-raised hover:text-panel-ink dark:hover:bg-panel-raised"
              }`}
            >
              {r}x
            </Button>
          ))}
        </span>

        <label className="flex items-center gap-2.5">
          <span className={PANEL_EYEBROW}>monitor</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            disabled={!ready}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Monitoring level for local playback only, it does not change the render"
            className={`${RANGE} w-24`}
          />
          <span className={`${PANEL_READOUT} tabular-nums text-panel-dim`}>
            {Math.round(volume * 100)}%
          </span>
        </label>

        <Button
          onClick={toggleLoop}
          disabled={!ready || !activeTiming}
          variant="ghost"
          size="xs"
          aria-pressed={loop}
          aria-label={
            activeTiming
              ? `Loop line ${activeTiming.line_id}`
              : "Loop the selected line"
          }
          className={`h-6 gap-1.5 rounded-full border px-2.5 ${PANEL_READOUT} ${
            loop
              ? "border-panel-ink bg-panel-ink text-panel hover:bg-white dark:hover:bg-white"
              : "border-panel-rule text-panel-dim hover:bg-panel-raised hover:text-panel-ink dark:hover:bg-panel-raised"
          }`}
        >
          <Repeat aria-hidden="true" />
          loop line
        </Button>
      </div>

      <p className={`${PANEL_READOUT} px-5 pb-3.5 text-panel-dim/70`}>
        These are monitoring controls. They change how you listen, not the render
        or any measurement.
      </p>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-panel-rule/70 px-5 pb-4 pt-3">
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
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => regen(activeFlag.line_id)}
                disabled={regenBusy}
                size="sm"
                className="h-8 w-fit rounded-full bg-panel-held px-3.5 text-panel hover:bg-panel-held/85"
              >
                {regenBusy ? "Regenerating…" : "Regenerate this line"}
              </Button>
              {feedback[activeFlag.line_id] ? (
                <span className={`${PANEL_READOUT} text-panel-agreed`}>
                  {feedback[activeFlag.line_id] === "accepted_flag"
                    ? "Recorded: you agreed with this flag."
                    : "Recorded: you disagreed with this flag."}
                </span>
              ) : (
                <>
                  <Button
                    onClick={() => judge(activeFlag.line_id, "accepted_flag")}
                    variant="outline"
                    size="sm"
                    className="h-8 w-fit rounded-full border-panel-rule px-3.5 text-panel-ink hover:bg-panel-ink/10"
                  >
                    Flag is right
                  </Button>
                  <Button
                    onClick={() => judge(activeFlag.line_id, "rejected_flag")}
                    variant="outline"
                    size="sm"
                    className="h-8 w-fit rounded-full border-panel-rule px-3.5 text-panel-ink hover:bg-panel-ink/10"
                  >
                    Flag is wrong
                  </Button>
                </>
              )}
            </div>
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
