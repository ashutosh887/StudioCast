"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { pricing } from "@/content/copy";
import { useStudio } from "../DashboardView";
import { EYEBROW, Panel, READOUT, Stat } from "../panels";

/**
 * The two halves of this page have different standing and are labelled that way: the counts come
 * from GET /dashboard and are real, the allowances come from published pricing copy and are not a
 * measurement of anything. Quota enforcement does not exist in the API, so nothing here may read as
 * usage against a cap.
 */
const PLANS = [
  { tier: "free", name: pricing.freeName, price: pricing.freePrice, terms: pricing.freeTerms },
  {
    tier: "creator",
    name: pricing.creatorName,
    price: pricing.creatorPrice,
    terms: pricing.creatorTerms,
  },
] as const;

export default function LimitsPage() {
  const { data } = useStudio();
  const { user, scenes, total_scenes, total_views } = data;

  const tier = user.plan_tier.toLowerCase();
  const current = PLANS.find((p) => p.tier === tier);
  const measured = scenes.filter((s) => s.duration_s !== null);
  const unmeasured = scenes.length - measured.length;
  const seconds = measured.reduce((sum, s) => sum + (s.duration_s ?? 0), 0);

  return (
    <>
      <Card className="gap-0 py-0">
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          <div className="bg-card px-5 py-5">
            <Stat label="your plan" value={current ? current.name : user.plan_tier} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="scenes published" value={total_scenes} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat
              label="audio published"
              value={measured.length === 0 ? "not measured" : length(seconds)}
            />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="total listens" value={total_views} />
          </div>
        </div>
        <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>
          plan tier and counts read from GET /dashboard. Audio published sums the measured length of
          your published scenes
          {unmeasured > 0
            ? `; ${unmeasured} of ${scenes.length} carry no measured length and are left out`
            : ""}
          .
        </p>
      </Card>

      <Panel
        title="Published plan allowances"
        hint={pricing.allowanceNote}
        source="read from the published pricing, not from an API"
      >
        <ul className="divide-y divide-border">
          {PLANS.map((p) => (
            <li key={p.tier} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                <span className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
                  {p.name}
                </span>
                <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                  {p.price}
                </span>
                {p.tier === tier && (
                  <Badge
                    variant="secondary"
                    className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                  >
                    your plan
                  </Badge>
                )}
              </div>
              <p className="max-w-2xl text-[0.8125rem] leading-relaxed text-muted-foreground">
                {p.terms}
              </p>
            </li>
          ))}
        </ul>
        {!current && (
          <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>
            your record says {user.plan_tier}, which is not one of the published plans above
          </p>
        )}
      </Panel>

      <Panel
        title="What is not metered"
        hint="Where the plan story stops and this build begins. The allowances are a price list; the enforcement behind them is not written yet."
      >
        <ul className="divide-y divide-border">
          {pricing.notMetered.map((line) => (
            <li key={line} className="flex items-start gap-3 px-5 py-3">
              <span
                aria-hidden="true"
                className="mt-[0.6rem] h-px w-3 shrink-0 bg-muted-foreground/50"
              />
              <span className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                {line}
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-border px-5 py-3.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
          The one number on this page that is measured per scene is length, and you can see it scene
          by scene under{" "}
          <Link href="/dashboard/scenes" className="rounded-sm underline underline-offset-4">
            Scenes
          </Link>
          , where an unmeasured render says so instead of guessing.
        </p>
      </Panel>

      <Panel
        title="Role, not a limit"
        hint="Your role changes what the studio puts in front of you. It is not a quota and it gates nothing in the API today."
        source="read from GET /dashboard, changed under Profile"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4">
          <span className={EYEBROW}>current role</span>
          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
            >
              {user.role}
            </Badge>
            <Link
              href="/dashboard/profile"
              className="rounded-sm font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Change it
            </Link>
          </div>
        </div>
      </Panel>
    </>
  );
}

function length(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return minutes === 0 ? `${whole}s` : `${minutes}m ${whole % 60}s`;
}
