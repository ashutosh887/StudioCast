"use client";

import { useEffect, useState } from "react";

import { health } from "./api";

export function useDemoMode(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    health()
      .then((h) => live && setOn(Boolean(h.demo_mode)))
      .catch(() => live && setOn(false));
    return () => {
      live = false;
    };
  }, []);
  return on;
}
