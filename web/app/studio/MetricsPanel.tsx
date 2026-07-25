"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { metricsExport, metricsSummary, type MetricsSummary } from "@/lib/api";

const ACTION_LABEL: Record<string, string> = {
  passed: "Passed",
  flagged: "Flagged",
  regenerated: "Regenerated",
  ignored: "Ignored",
};

export default function MetricsPanel() {
  const [data, setData] = useState<MetricsSummary | null>(null);
  const [exported, setExported] = useState<{ rows: number; path: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await metricsSummary();
        if (alive) setData(d);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "the request failed");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const doExport = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await metricsExport();
      setExported(result);
      try {
        setData(await metricsSummary());
      } catch {
        // the export landed; only the refresh of the summary failed
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "the export failed");
    } finally {
      setBusy(false);
    }
  };

  if (error && !data)
    return (
      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-1.5 px-5 py-4">
          <h2 className="font-display text-[1.125rem] font-semibold tracking-[-0.02em]">
            QC flywheel
          </h2>
          <p className="font-mono text-[10px] tracking-[0.02em] text-destructive">
            GET /metrics/summary did not answer: {error}
          </p>
        </div>
      </Card>
    );

  if (!data) return null;

  const actions = Object.entries(data.by_action);
  const max = Math.max(1, ...actions.map(([, n]) => n));

  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 py-4">
        <div className="flex max-w-md flex-col gap-1.5">
          <h2 className="font-display text-[1.125rem] font-semibold tracking-[-0.02em]">
            QC data flywheel
          </h2>
          <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
            Every verdict and human accept or reject is an append-only training triple, exported to
            parquet for the lakehouse.
          </p>
        </div>
        <Button
          onClick={doExport}
          disabled={busy}
          variant="outline"
          size="sm"
          className="h-8 rounded-full px-3.5"
        >
          {busy ? "Exporting…" : "Export to parquet"}
        </Button>
      </div>

      <div className="flex flex-wrap gap-x-10 gap-y-5 border-t border-border px-5 py-5">
        <Stat label="QC events" value={data.total_events} />
        <Stat
          label="Emotion agreement"
          value={
            data.emotion_agreement_rate === null
              ? "not measured"
              : `${Math.round(data.emotion_agreement_rate * 100)}%`
          }
        />
        <Stat label="Lines regenerated" value={data.regenerated} />
      </div>

      <div className="flex flex-col gap-2 border-t border-border px-5 py-5">
        {actions.map(([action, n]) => (
          <div key={action} className="flex items-center gap-3">
            <span className="w-24 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              {ACTION_LABEL[action] ?? action}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground"
                style={{ width: `${(n / max) * 100}%` }}
              />
            </div>
            <span className="w-7 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
              {n}
            </span>
          </div>
        ))}
      </div>

      {exported && (
        <p className="border-t border-border px-5 py-3.5 font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          wrote {exported.rows} rows &rarr;{" "}
          {exported.path.split("/").slice(-2).join("/")}
        </p>
      )}

      {error && (
        <p className="border-t border-border px-5 py-3.5 font-mono text-[10px] tracking-[0.02em] text-destructive">
          {error}
        </p>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-display text-[1.5rem] font-semibold leading-none tracking-[-0.03em] tabular-nums">
        {value}
      </span>
      <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}
