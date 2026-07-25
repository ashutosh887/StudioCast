"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await metricsSummary();
        if (alive) setData(d);
      } catch {
        // panel stays hidden if the API is down
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const doExport = async () => {
    setBusy(true);
    try {
      const result = await metricsExport();
      setExported(result); // record the successful export before the refresh, which is best-effort
      try {
        setData(await metricsSummary());
      } catch {
        // refresh failed; the export still succeeded
      }
    } catch {
      // export failed
    } finally {
      setBusy(false);
    }
  };

  if (!data) return null;

  const actions = Object.entries(data.by_action);
  const max = Math.max(1, ...actions.map(([, n]) => n));

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <div className="flex flex-col">
          <h2 className="text-lg font-medium">QC data flywheel</h2>
          <p className="text-xs text-zinc-500">
            Every verdict and human accept/reject is an append-only training
            triple — exported to parquet for the lakehouse.
          </p>
        </div>
        <button
          onClick={doExport}
          disabled={busy}
          className="rounded-full border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-500 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200"
        >
          {busy ? "Exporting…" : "Export to parquet"}
        </button>
      </div>

      <div className="flex flex-wrap gap-6 text-sm">
        <Stat label="QC events" value={data.total_events} />
        <Stat
          label="Emotion agreement"
          value={
            data.emotion_agreement_rate === null
              ? "—"
              : `${Math.round(data.emotion_agreement_rate * 100)}%`
          }
        />
        <Stat label="Lines regenerated" value={data.regenerated} />
      </div>

      <div className="flex flex-col gap-1.5">
        {actions.map(([action, n]) => (
          <div key={action} className="flex items-center gap-3">
            <span className="w-24 text-xs text-zinc-500">
              {ACTION_LABEL[action] ?? action}
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-zinc-900 dark:bg-white"
                style={{ width: `${(n / max) * 100}%` }}
              />
            </div>
            <span className="w-6 text-right font-mono text-xs text-zinc-400">
              {n}
            </span>
          </div>
        ))}
      </div>

      {exported && (
        <p className="font-mono text-xs text-zinc-500">
          wrote {exported.rows} rows → {exported.path.split("/").slice(-2).join("/")}
        </p>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-zinc-500">{label}</span>
    </div>
  );
}
