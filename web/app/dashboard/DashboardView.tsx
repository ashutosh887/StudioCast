"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { clearToken, getDashboard, updateRole } from "@/lib/auth";
import type { DashboardData, Role } from "@/lib/types";

const ROLES: Role[] = ["creator", "reviewer", "listener"];

const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground";

export default function DashboardView({ onSignOut }: { onSignOut?: () => void }) {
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
        // An App restart re-keys dev tokens, so a stale session is expected, not an API outage.
        if (err instanceof Error && /40[13]/.test(err.message)) {
          clearToken();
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

  async function changeRole(role: Role) {
    try {
      const user = await updateRole(role);
      setData((prev) => (prev ? { ...prev, user } : prev));
    } catch {
      setError("Could not update role.");
    }
  }

  if (error)
    return (
      <main className="mx-auto max-w-3xl px-6 py-24 font-mono text-[11px] tracking-[0.02em] text-destructive">
        {error}
      </main>
    );
  if (!data)
    return (
      <main className="mx-auto max-w-3xl px-6 py-24 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
        Loading your studio…
      </main>
    );

  const { user, scenes, total_scenes, total_views } = data;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
            {user.name || user.email}
          </h1>
          <p className="font-mono text-[11px] tracking-[0.03em] text-muted-foreground">
            {user.email}
          </p>
        </div>
        {onSignOut && (
          <Button
            onClick={onSignOut}
            variant="ghost"
            size="sm"
            className="h-8 rounded-full px-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground"
          >
            Sign out
          </Button>
        )}
      </header>

      <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={EYEBROW}>role</span>
        {ROLES.map((r) => (
          <Button
            key={r}
            onClick={() => changeRole(r)}
            variant={user.role === r ? "default" : "outline"}
            size="sm"
            aria-pressed={user.role === r}
            className="h-8 rounded-full px-3.5 capitalize"
          >
            {r}
          </Button>
        ))}
        <Badge
          variant="secondary"
          className="ml-auto h-7 px-3 font-mono text-[10px] font-normal tracking-[0.04em] text-muted-foreground"
        >
          {user.plan_tier} plan
        </Badge>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4">
        <Card className="px-5 py-5">
          <div className="flex flex-col gap-1.5">
            <span className="font-display text-[2.25rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">
              {total_scenes}
            </span>
            <span className={EYEBROW}>scenes published</span>
          </div>
        </Card>
        <Card className="px-5 py-5">
          <div className="flex flex-col gap-1.5">
            <span className="font-display text-[2.25rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">
              {total_views}
            </span>
            <span className={EYEBROW}>total listens</span>
          </div>
        </Card>
      </div>

      <h2 className={`mt-12 ${EYEBROW}`}>your scenes</h2>
      {scenes.length === 0 ? (
        <p className="mt-4 text-muted-foreground">
          Nothing published yet.{" "}
          <Link href="/studio" className="rounded-sm underline underline-offset-4">
            Direct a scene &rarr;
          </Link>
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {scenes.map((s) => (
            <li key={s.short_id} className="flex items-center justify-between gap-4 py-3.5">
              <div className="flex min-w-0 flex-col gap-1">
                <Link
                  href={`/scene/${s.short_id}`}
                  className="truncate rounded-sm font-medium underline-offset-4 hover:underline"
                >
                  {s.title}
                </Link>
                <div className="truncate font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                  {s.characters.join(", ")} · {s.verdict}
                  {s.duration_s ? ` · ${s.duration_s}s` : ""}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                {s.view_count} listens
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
