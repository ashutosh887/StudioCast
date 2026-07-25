"use client";

/**
 * The share page player. Wavesurfer paints on a canvas, which cannot resolve `var()`, so the
 * `--panel-*` tokens are read off a throwaway probe element and passed through as literal channel
 * values, keeping one source of truth in `globals.css`. Crimson and violet are reserved for QC
 * meaning and never appear here.
 *
 * Zoom, speed, skip and monitoring level act on local playback only. The render is fixed and the
 * backend exposes no mixing parameters, so nothing on this surface pretends to change the mix.
 */

import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Button } from "@/components/ui/button";

const WAVE_ALPHA = 0.55;
const ZOOM_MIN = 12;
const ZOOM_MAX = 400;
const ZOOM_STEP = 4;
const RATES = [0.75, 1, 1.25, 1.5];
const SKIP_S = 5;

const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-panel-dim";
const READOUT = "font-mono text-[10px] leading-relaxed tracking-[0.04em]";
const RANGE =
  "h-1 cursor-pointer appearance-none rounded-full bg-panel-rule accent-panel-ink";

function tint(host: HTMLElement, token: string, alpha: number): string {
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

export default function ScenePlayer({ audioUrl }: { audioUrl: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [zoom, setZoom] = useState(ZOOM_MIN);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    setFailed(false);
    const ws = WaveSurfer.create({
      container: host,
      height: 88,
      waveColor: tint(host, "--panel-dim", WAVE_ALPHA),
      progressColor: tint(host, "--panel-ink", 1),
      cursorColor: tint(host, "--panel-ink", 1),
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      url: audioUrl,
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
    });
    ws.on("timeupdate", (t) => setNow(t));
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    ws.on("error", () => setFailed(true));
    return () => {
      wsRef.current = null;
      ws.destroy();
    };
  }, [audioUrl]);

  useEffect(() => {
    if (ready) wsRef.current?.setPlaybackRate(rate, true);
  }, [rate, ready]);

  useEffect(() => {
    if (ready) wsRef.current?.setVolume(volume);
  }, [volume, ready]);

  useEffect(() => {
    if (ready) wsRef.current?.zoom(zoom);
  }, [zoom, ready]);

  const disabled = !ready || failed;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-4">
        <Button
          onClick={() => wsRef.current?.playPause()}
          disabled={disabled}
          size="icon-lg"
          className="size-13 shrink-0 rounded-full"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <Pause aria-hidden="true" className="size-5" />
          ) : (
            <Play aria-hidden="true" className="size-5" />
          )}
        </Button>
        <div ref={containerRef} className="w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="flex items-center gap-1.5">
          <Button
            onClick={() => wsRef.current?.skip(-SKIP_S)}
            disabled={disabled || now <= 0}
            variant="ghost"
            size="icon-sm"
            className="rounded-full text-panel-dim hover:bg-panel-raised hover:text-panel-ink dark:hover:bg-panel-raised"
            aria-label={`Back ${SKIP_S} seconds`}
          >
            <SkipBack aria-hidden="true" />
          </Button>
          <Button
            onClick={() => wsRef.current?.skip(SKIP_S)}
            disabled={disabled || (duration > 0 && now >= duration)}
            variant="ghost"
            size="icon-sm"
            className="rounded-full text-panel-dim hover:bg-panel-raised hover:text-panel-ink dark:hover:bg-panel-raised"
            aria-label={`Forward ${SKIP_S} seconds`}
          >
            <SkipForward aria-hidden="true" />
          </Button>
          <span className={`${READOUT} tabular-nums text-panel-ink`}>
            {fmt(now)} / {fmt(duration)}
          </span>
        </span>

        <label className="flex items-center gap-2.5">
          <span className={EYEBROW}>zoom</span>
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={ZOOM_STEP}
            value={zoom}
            disabled={disabled}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Waveform zoom in pixels per second"
            className={`${RANGE} w-24`}
          />
        </label>

        <span role="group" aria-label="Playback speed" className="flex items-center gap-2">
          <span className={EYEBROW}>speed</span>
          {RATES.map((r) => (
            <Button
              key={r}
              onClick={() => setRate(r)}
              disabled={disabled}
              variant="ghost"
              size="xs"
              aria-pressed={rate === r}
              aria-label={`Play at ${r} times speed`}
              className={`h-6 rounded-full border px-2 ${READOUT} ${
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
          <span className={EYEBROW}>monitor</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            disabled={disabled}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Monitoring level for local playback only, it does not change the render"
            className={`${RANGE} w-20`}
          />
        </label>
      </div>

      {failed && (
        <p className="font-mono text-[11px] tracking-[0.03em] text-panel-held-ink">
          This render couldn&apos;t be loaded.
        </p>
      )}
    </div>
  );
}
