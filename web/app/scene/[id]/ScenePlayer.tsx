"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";

export default function ScenePlayer({ audioUrl }: { audioUrl: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    setFailed(false);
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 88,
      waveColor: "#71717a",
      progressColor: "#f4f4f5",
      cursorColor: "#f4f4f5",
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      url: audioUrl,
    });
    wsRef.current = ws;
    ws.on("ready", () => setReady(true));
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    ws.on("error", () => setFailed(true));
    return () => {
      wsRef.current = null;
      ws.destroy();
    };
  }, [audioUrl]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-4">
        <button
          onClick={() => wsRef.current?.playPause()}
          disabled={!ready || failed}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-lg text-black disabled:opacity-40"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? "❚❚" : "►"}
        </button>
        <div ref={containerRef} className="w-full" />
      </div>
      {failed && (
        <p className="text-xs text-red-400">This render couldn&apos;t be loaded.</p>
      )}
    </div>
  );
}
