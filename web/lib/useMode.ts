"use client";

import { useCallback, useEffect, useState } from "react";

import { getMode, setRunMode, type Mode } from "./api";
import { MODE_EVENT } from "./source";

const PREF_KEY = "studiocast:mode";

export interface ModeState {
  mode: Mode | null;
  reason: string;
  busy: boolean;
  liveAvailable: boolean;
  error: string | null;
  setMode: (next: Mode) => void;
}

function remembered(): Mode | null {
  try {
    const stored = localStorage.getItem(PREF_KEY);
    return stored === "demo" || stored === "live" ? stored : null;
  } catch {
    return null;
  }
}

function remember(next: Mode): void {
  try {
    localStorage.setItem(PREF_KEY, next);
  } catch {
    return;
  }
}

export function useMode(): ModeState {
  const [mode, setLocal] = useState<Mode | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [liveAvailable, setLiveAvailable] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      let current;
      try {
        current = await getMode();
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "the run mode could not be read");
        return;
      }
      if (!alive) return;
      setLocal(current.mode);
      setReason(current.reason);
      setLiveAvailable(current.live_available);

      const wanted = remembered();
      if (!wanted || wanted === current.mode) return;
      if (wanted === "live" && !current.live_available) return;
      try {
        const restored = await setRunMode(wanted);
        if (!alive) return;
        setLocal(restored.mode);
        setReason(restored.reason);
        setLiveAvailable(restored.live_available);
        window.dispatchEvent(new CustomEvent(MODE_EVENT, { detail: restored.mode }));
      } catch {
        return;
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const setMode = useCallback(
    (next: Mode) => {
      if (busy || next === mode) return;
      setBusy(true);
      setError(null);
      setRunMode(next)
        .then((d) => {
          setLocal(d.mode);
          setReason(d.reason);
          setLiveAvailable(d.live_available);
          remember(d.mode);
          window.dispatchEvent(new CustomEvent(MODE_EVENT, { detail: d.mode }));
        })
        .catch((err: unknown) =>
          setError(err instanceof Error ? err.message : "the run mode could not be changed"),
        )
        .finally(() => setBusy(false));
    },
    [busy, mode],
  );

  return { mode, reason, busy, liveAvailable, error, setMode };
}
