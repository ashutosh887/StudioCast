"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getDashboard } from "@/lib/auth";
import type { DashboardData, User } from "@/lib/types";
import AppShell from "../AppShell";
import { PanelSkeleton, Status } from "./panels";

interface Studio {
  data: DashboardData;
  mergeUser: (user: User) => void;
}

const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const studio = useContext(StudioContext);
  if (!studio) throw new Error("useStudio requires the dashboard shell");
  return studio;
}

export default function DashboardView({
  children,
  onSignOut,
}: {
  children?: React.ReactNode;
  onSignOut?: () => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const d = await getDashboard();
        if (!cancelled) setData(d);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && /40[13]/.test(err.message)) {
          onSignOut?.();
          return;
        }
        setError("Could not load your studio. Try again in a moment.");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [onSignOut]);

  const mergeUser = useCallback((user: User) => {
    setData((prev) => (prev ? { ...prev, user } : prev));
  }, []);

  if (!data)
    return (
      <AppShell pending onSignOut={onSignOut}>
        {error ? <Status tone="error">{error}</Status> : <PanelSkeleton />}
      </AppShell>
    );

  return (
    <StudioContext.Provider value={{ data, mergeUser }}>
      <AppShell user={data.user} onSignOut={onSignOut}>
        {children}
      </AppShell>
    </StudioContext.Provider>
  );
}

