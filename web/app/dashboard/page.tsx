"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { roles } from "@/content/copy";
import type { Role } from "@/lib/types";
import { useStudio } from "./DashboardView";
import { Empty, Panel, READOUT, Stat, VerdictBadge } from "./panels";

const ROLES: Role[] = ["creator", "reviewer", "listener"];

const RECENT = 5;

export default function OverviewPage() {
  const { data, setRole, roleError } = useStudio();
  const { user, scenes, total_scenes, total_views } = data;
  const cleared = scenes.filter((s) => s.verdict === "publish").length;
  const held = scenes.filter((s) => s.verdict === "hold").length;
  const recent = scenes.slice(0, RECENT);

  return (
    <>
      <Card className="gap-0 py-0">
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          <div className="bg-card px-5 py-5">
            <Stat label="scenes published" value={total_scenes} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="total listens" value={total_views} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="cleared to publish" value={cleared} tone={cleared ? "agreed" : undefined} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="held by QC" value={held} tone={held ? "held" : undefined} />
          </div>
        </div>
        <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>
          counted from GET /dashboard. Cleared and held are the stored Audio QC verdicts on your own
          scenes.
        </p>
      </Card>

      <Panel
        title="Your role"
        hint={roles[user.role]}
        source="read from GET /dashboard, changed with PATCH /profile"
      >
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          {ROLES.map((r) => (
            <Button
              key={r}
              onClick={() => setRole(r)}
              variant={user.role === r ? "default" : "outline"}
              size="sm"
              aria-pressed={user.role === r}
              className="h-8 rounded-full px-3.5 capitalize"
            >
              {r}
            </Button>
          ))}
          {roleError && (
            <span className="font-mono text-[10px] tracking-[0.02em] text-destructive">
              {roleError}
            </span>
          )}
        </div>
      </Panel>

      <Panel
        title="Latest scenes"
        hint="Newest first. Open one to hear it with the QC that cleared it."
        action={
          scenes.length > RECENT ? (
            <Link
              href="/dashboard/scenes"
              className="rounded-sm font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              All {total_scenes} scenes
            </Link>
          ) : undefined
        }
        source="read from GET /dashboard"
      >
        {recent.length === 0 ? (
          <Empty>
            Nothing published yet.{" "}
            <Link href="/studio" className="rounded-sm underline underline-offset-4">
              Direct a scene &rarr;
            </Link>
          </Empty>
        ) : (
          <ul className="divide-y divide-border">
            {recent.map((s) => (
              <li
                key={s.short_id}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <Link
                    href={`/scene/${s.short_id}`}
                    className="truncate rounded-sm text-[0.9375rem] font-medium underline-offset-4 hover:underline"
                  >
                    {s.title}
                  </Link>
                  <span className={`truncate ${READOUT}`}>
                    {s.characters.join(", ")}
                    {s.duration_s ? ` · ${s.duration_s}s` : ""}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className={READOUT}>{s.view_count} listens</span>
                  <VerdictBadge verdict={s.verdict} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
