"use client";

import { useCallback, useEffect, useState } from "react";

import { getMode, setRunMode, type Mode } from "./api";
import { MODE_EVENT } from "./source";

export interface ModeState {
  mode: Mode | null;
  reason: string;
  busy: boolean;
  liveAvailable: boolean;
  setMode: (next: Mode) => void;
}

export function useMode(): ModeState {
  const [mode, setLocal] = useState<Mode | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [liveAvailable, setLiveAvailable] = useState(true);

  useEffect(() => {
    let alive = true;
    getMode()
      .then((d) => {
        if (!alive) return;
        setLocal(d.mode);
        setReason(d.reason);
        setLiveAvailable(d.live_available);
      })
      .catch(() => alive && setLocal(null));
    return () => {
      alive = false;
    };
  }, []);

  const setMode = useCallback(
    (next: Mode) => {
      if (busy || next === mode) return;
      setBusy(true);
      setRunMode(next)
        .then((d) => {
          setLocal(d.mode);
          setReason(d.reason);
          setLiveAvailable(d.live_available);
          window.dispatchEvent(new CustomEvent(MODE_EVENT, { detail: d.mode }));
        })
        .catch(() => undefined)
        .finally(() => setBusy(false));
    },
    [busy, mode],
  );

  return { mode, reason, busy, liveAvailable, setMode };
}
