"use client";

import { useEffect, useState } from "react";
import {
  evalsReport,
  metricsSummary,
  type EvalBlock,
  type EvalReport,
  type MetricsSummary,
} from "@/lib/api";
import { Empty, EYEBROW, Panel, READOUT, Stat } from "../panels";

/**
 * Both endpoints are admin-gated and answer for anyone while ADMIN_KEY is unset. When one refuses or
 * is missing, the panel says which call failed and with what status rather than showing a figure the
 * API never returned.
 */
function unavailable(err: unknown, path: string): string {
  const status = err instanceof Error ? /\b(\d{3})\b/.exec(err.message)?.[1] : null;
  return status
    ? `Not available. The API answered ${status} for ${path}.`
    : `Could not reach ${path}. The figure is not available.`;
}

export default function QualityPage() {
  const [evals, setEvals] = useState<EvalReport | null>(null);
  const [evalsGap, setEvalsGap] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
  const [metricsGap, setMetricsGap] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const report = await evalsReport();
        if (!cancelled) setEvals(report);
      } catch (err) {
        if (!cancelled) setEvalsGap(unavailable(err, "/evals/report"));
      }
      try {
        const summary = await metricsSummary();
        if (!cancelled) setMetrics(summary);
      } catch (err) {
        if (!cancelled) setMetricsGap(unavailable(err, "/metrics/summary"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const actions = metrics ? Object.entries(metrics.by_action) : [];

  return (
    <>
      <Panel
        title="Eval bench"
        hint="Shipped classifiers scored against a hand-labeled public-domain set. Reported as agreement, never as an absolute quality claim."
        source={evals ? "read from GET /evals/report" : undefined}
      >
        {evals === null ? (
          <Empty>{evalsGap ?? "Loading the eval bench…"}</Empty>
        ) : (
          <>
            <Block title="emotion classifier" block={evals.emotion} />
            <Block title="story-arc classifier" block={evals.arc} />
          </>
        )}
      </Panel>

      <Panel
        title="QC data flywheel"
        hint="Every verdict and every human accept or reject is an append-only training triple."
        source={metrics ? "read from GET /metrics/summary" : undefined}
      >
        {metrics === null ? (
          <Empty>{metricsGap ?? "Loading QC events…"}</Empty>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-10 gap-y-5 px-5 py-5">
              <Stat label="qc events" value={metrics.total_events} />
              <Stat
                label="emotion agreement"
                value={
                  metrics.emotion_agreement_rate === null
                    ? "not measured"
                    : `${Math.round(metrics.emotion_agreement_rate * 100)}%`
                }
              />
              <Stat label="lines regenerated" value={metrics.regenerated} />
            </div>
            {actions.length === 0 ? (
              <p className={`border-t border-border px-5 py-3.5 ${READOUT}`}>
                No QC actions recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {actions.map(([action, n]) => (
                  <li
                    key={action}
                    className="flex items-baseline justify-between gap-4 px-5 py-2.5"
                  >
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      {action.replace(/_/g, " ")}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

function Block({ title, block }: { title: string; block: EvalBlock }) {
  return (
    <div className="flex flex-col gap-4 border-b border-border px-5 py-5 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className={EYEBROW}>{title}</span>
        <span className={READOUT}>n = {block.n}</span>
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        <Stat label="accuracy" value={`${Math.round(block.accuracy * 100)}%`} />
        <Stat label="cohen kappa" value={block.cohen_kappa.toFixed(2)} />
        <Stat label="macro f1" value={block.macro_f1.toFixed(2)} />
        {block.valence_spearman !== undefined && (
          <Stat label="valence rho" value={block.valence_spearman.toFixed(2)} />
        )}
      </div>
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{block.caveat}</p>
    </div>
  );
}
