"use client";

import { useMode } from "@/lib/useMode";

const MODES = ["demo", "live"] as const;

export default function ModeToggle() {
  const { mode, reason, busy, liveAvailable, error, setMode } = useMode();
  if (!mode) return null;

  return (
    <div
      role="group"
      aria-label="Run mode"
      title={error ?? reason}
      className={`relative flex shrink-0 items-center rounded-full bg-secondary p-[3px] ring-1 ${
        error ? "ring-destructive" : "ring-border"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-full bg-background shadow-sm ring-1 ring-border transition-transform duration-300 ease-out ${
          mode === "live" ? "translate-x-full" : "translate-x-0"
        } ${busy ? "opacity-60" : ""}`}
      />
      {MODES.map((m) => {
        const active = mode === m;
        const blocked = m === "live" && !liveAvailable;
        return (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            disabled={busy || blocked}
            aria-pressed={active}
            title={blocked ? "Live needs an API key that is not configured." : undefined}
            className={`relative z-10 flex w-[3.4rem] items-center justify-center gap-1.5 rounded-full py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
              active ? "text-foreground" : "text-muted-foreground"
            } ${blocked ? "cursor-not-allowed opacity-40" : "hover:text-foreground"}`}
          >
            {m === "live" && (
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full transition-colors ${
                  active ? "animate-pulse bg-foreground" : "bg-muted-foreground/40"
                }`}
              />
            )}
            {m}
          </button>
        );
      })}
    </div>
  );
}
