"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { pricing } from "@/content/copy";
import { useStudio } from "../DashboardView";
import { Empty, EYEBROW, Panel, READOUT, Stat } from "../panels";

/**
 * Three kinds of number live here and are kept labelled apart. Account totals come from
 * GET /dashboard and cover every scene on the account. The month figures come from the usage
 * events the API records, so they begin when metering shipped and hold only signed-in work.
 * The allowances are published pricing: the figures on each row restate the plan terms printed
 * beside them, and the API enforces neither, so nothing on this page may read as a quota
 * counting down.
 */
const PLANS = [
  {
    tier: "free",
    name: pricing.freeName,
    price: pricing.freePrice,
    terms: pricing.freeTerms,
    allowance: "3 scenes a month",
  },
  {
    tier: "creator",
    name: pricing.creatorName,
    price: pricing.creatorPrice,
    terms: pricing.creatorTerms,
    allowance: "about 120 rendered minutes a month",
  },
] as const;

const KINDS: Record<string, string> = {
  publish: "scenes published",
  sign_in: "sign-ins",
};

const NOT_METERED = [
  "The allowance is published policy, not a quota. Nothing counts down and no request is refused for being over it.",
  "Only signed-in work is attributed. The three stage endpoints take no login by design, so a run you do without signing in is recorded against nobody.",
  "The meter records publishes and sign-ins. Quality checks, re-runs and exports are not counted anywhere.",
  "Rendered length is only counted where it was measured on the render. A publish with no measured length still counts as a scene and stays out of the minutes.",
  "Counting started when the usage table shipped, so a scene you published before that sits on your account without a month event behind it.",
  "There is no payment path yet, so no plan changes here and nothing on this page charges you.",
];

export default function LimitsPage() {
  const { data } = useStudio();
  const { user, scenes, total_scenes, total_views, usage } = data;

  const tier = user.plan_tier.toLowerCase();
  const current = PLANS.find((p) => p.tier === tier);
  const measured = scenes.filter((s) => s.duration_s !== null);
  const unmeasured = scenes.length - measured.length;
  const seconds = measured.reduce((sum, s) => sum + (s.duration_s ?? 0), 0);

  const publishes = usage.by_kind.publish ?? 0;
  const windowOpened = new Date(usage.since * 1000).toISOString().slice(0, 10);
  const renderedThisMonth =
    usage.measured_renders === 0 ? "not measured" : length(usage.rendered_seconds);
  const recorded = Object.entries(usage.by_kind);

  return (
    <>
      <Card className="gap-0 py-0">
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
          <div className="bg-card px-5 py-5">
            <Stat label="your plan" value={current ? current.name : user.plan_tier} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="scenes on your account" value={total_scenes} />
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
          plan tier and counts read from GET /dashboard and cover every scene on your account.
          Audio published sums the measured length of your published scenes
          {unmeasured > 0
            ? `; ${unmeasured} of ${scenes.length} carry no measured length and are left out`
            : ""}
          .
        </p>
      </Card>

      <Panel
        title="This month, as recorded"
        hint="The meter is an append-only usage log. It counts what a signed-in user did in the current calendar month, so it is a window and not your history."
        source={`read from the usage events in GET /dashboard, window opens ${windowOpened} UTC`}
      >
        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3">
          <div className="bg-card px-5 py-5">
            <Stat label="scenes published this month" value={publishes} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="audio rendered this month" value={renderedThisMonth} />
          </div>
          <div className="bg-card px-5 py-5">
            <Stat label="events recorded" value={usage.events} />
          </div>
        </div>
        {recorded.length === 0 ? (
          <Empty>
            Nothing is recorded for you this month yet. Publish a scene while signed in and it
            lands here.
          </Empty>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {recorded.map(([kind, count]) => (
              <li key={kind} className="flex items-baseline justify-between gap-4 px-5 py-3">
                <span className="text-[0.8125rem] text-muted-foreground">
                  {KINDS[kind] ?? kind}
                </span>
                <span className="font-mono text-[0.8125rem] tabular-nums">{count}</span>
              </li>
            ))}
          </ul>
        )}
        <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>
          audio rendered sums the length measured on the render at publish
          {usage.unmeasured_renders > 0
            ? `; ${usage.unmeasured_renders} of ${publishes} publishes this month carry no measured length, so their length is unknown and excluded`
            : ""}
          . A run you do without signing in is counted for nobody.
        </p>
      </Panel>

      <Panel
        title="Published plan allowances"
        hint="These are the published plan allowances. The month figures above are set beside your own plan so you can see where you stand, and neither number is enforced by the API."
        source="allowances read from the published pricing, month figures from GET /dashboard"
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
              {p.tier === tier && (
                <p className={READOUT}>
                  published allowance: {p.allowance}. recorded this month:{" "}
                  {publishes === 1 ? "1 scene" : `${publishes} scenes`} published,{" "}
                  {usage.measured_renders === 0
                    ? "no measured audio"
                    : `${length(usage.rendered_seconds)} of measured audio`}
                  . not enforced: nothing is refused for being over the allowance.
                </p>
              )}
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
        title="What the meter does not cover"
        hint="Where the plan story stops and this build begins. There is a usage log now; there is still no quota behind it."
      >
        <ul className="divide-y divide-border">
          {NOT_METERED.map((line) => (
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
          The one number measured per scene is length, and you can see it scene by scene under{" "}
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
