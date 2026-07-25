"use client";

import { useCallback, useEffect, useState } from "react";

import { getDemoMode, setDemoMode, type Mode } from "./api";

export interface ModeState {
  mode: Mode | null;
  reason: string;
  busy: boolean;
  setMode: (next: Mode) => void;
}

export function useMode(): ModeState {
  const [mode, setLocal] = useState<Mode | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getDemoMode()
      .then((d) => {
        if (!alive) return;
        setLocal(d.demo_mode ? "demo" : "live");
        setReason(d.reason);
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
      setDemoMode(next === "demo")
        .then((d) => {
          setLocal(d.demo_mode ? "demo" : "live");
          setReason(d.reason);
        })
        .catch(() => undefined)
        .finally(() => setBusy(false));
    },
    [busy, mode],
  );

  return { mode, reason, busy, setMode };
}
