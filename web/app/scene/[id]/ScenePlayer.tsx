"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Button } from "@/components/ui/button";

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
      waveColor: "#4f4f4f",
      progressColor: "#e8e8e8",
      cursorColor: "#ffffff",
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
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-4">
        <Button
          onClick={() => wsRef.current?.playPause()}
          disabled={!ready || failed}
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
      {failed && (
        <p className="font-mono text-[11px] tracking-[0.03em] text-panel-held-ink">
          This render couldn&apos;t be loaded.
        </p>
      )}
    </div>
  );
}
