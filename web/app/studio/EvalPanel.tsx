"use client";

import { useEffect, useState } from "react";
import { evalsReport, type EvalBlock, type EvalReport } from "@/lib/api";

export default function EvalPanel() {
  const [data, setData] = useState<EvalReport | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await evalsReport();
        if (alive) setData(d);
      } catch {
        // panel stays hidden if the API is down or not authorized
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!data) return null;

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex flex-col">
        <h2 className="text-lg font-medium">Eval bench</h2>
        <p className="text-xs text-zinc-500">
          Shipped classifiers scored against a hand-labeled public-domain set.
          Reported as agreement, never as an absolute quality claim.
        </p>
      </div>

      <Block
        title="Emotion classifier"
        block={data.emotion}
        extra={
          data.emotion.valence_spearman !== undefined
            ? { label: "Valence ρ", value: data.emotion.valence_spearman.toFixed(2) }
            : undefined
        }
      />
      <Block title="Story-arc classifier" block={data.arc} />
    </section>
  );
}

function Block({
  title,
  block,
  extra,
}: {
  title: string;
  block: EvalBlock;
  extra?: { label: string; value: string };
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{title}</span>
        <span className="font-mono text-xs text-zinc-400">n = {block.n}</span>
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <Stat label="Accuracy" value={`${Math.round(block.accuracy * 100)}%`} />
        <Stat label="Cohen's κ" value={block.cohen_kappa.toFixed(2)} />
        <Stat label="Macro-F1" value={block.macro_f1.toFixed(2)} />
        {extra && <Stat label={extra.label} value={extra.value} />}
      </div>
      <Confusion classes={block.classes} matrix={block.confusion} />
      <p className="text-xs text-zinc-500">{block.caveat}</p>
    </div>
  );
}

function Confusion({
  classes,
  matrix,
}: {
  classes: string[];
  matrix: number[][];
}) {
  const max = Math.max(1, ...matrix.flat());
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[10px]">
        <thead>
          <tr>
            <th className="p-1" />
            {classes.map((c) => (
              <th
                key={c}
                className="p-1 text-left font-mono font-normal text-zinc-400"
              >
                {c.slice(0, 4)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={classes[i]}>
              <td className="pr-2 text-right font-mono text-zinc-400">
                {classes[i].slice(0, 4)}
              </td>
              {row.map((n, j) => {
                const diag = i === j;
                const alpha = n === 0 ? 0 : 0.15 + 0.85 * (n / max);
                return (
                  <td
                    key={j}
                    className="h-6 w-6 rounded text-center font-mono tabular-nums"
                    style={{
                      backgroundColor: n
                        ? `color-mix(in srgb, ${diag ? "#10b981" : "#f59e0b"} ${Math.round(alpha * 100)}%, transparent)`
                        : "transparent",
                    }}
                    title={`gold ${classes[i]} → predicted ${classes[j]}: ${n}`}
                  >
                    {n || ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-zinc-500">{label}</span>
    </div>
  );
}
