"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { evalsReport, type EvalBlock, type EvalReport } from "@/lib/api";

export default function EvalPanel() {
  const [data, setData] = useState<EvalReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await evalsReport();
        if (alive) setData(d);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "the request failed");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (error)
    return (
      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-1.5 px-5 py-4">
          <h2 className="font-display text-[1.125rem] font-semibold tracking-[-0.02em]">
            Eval bench
          </h2>
          <p className="font-mono text-[10px] tracking-[0.02em] text-destructive">
            GET /evals/report did not answer: {error}
          </p>
        </div>
      </Card>
    );

  if (!data) return null;

  return (
    <Card className="gap-0 py-0">
      <div className="flex max-w-xl flex-col gap-1.5 px-5 py-4">
        <h2 className="font-display text-[1.125rem] font-semibold tracking-[-0.02em]">
          Eval bench
        </h2>
        <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
          Shipped classifiers scored against a hand-labeled public-domain set. Reported as
          agreement, never as an absolute quality claim.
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
    </Card>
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
    <div className="flex flex-col gap-4 border-t border-border px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          {title}
        </span>
        <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          n = {block.n}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        <Stat label="Accuracy" value={`${Math.round(block.accuracy * 100)}%`} />
        <Stat label="Cohen's κ" value={block.cohen_kappa.toFixed(2)} />
        <Stat label="Macro-F1" value={block.macro_f1.toFixed(2)} />
        {extra && <Stat label={extra.label} value={extra.value} />}
      </div>
      <Confusion classes={block.classes} matrix={block.confusion} />
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{block.caveat}</p>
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
      <table className="border-separate border-spacing-0.5 font-mono text-[10px]">
        <thead>
          <tr>
            <th className="p-1" />
            {classes.map((c) => (
              <th
                key={c}
                className="p-1 text-left font-normal tracking-[0.04em] text-muted-foreground"
              >
                {c.slice(0, 4)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={classes[i]}>
              <td className="pr-2 text-right tracking-[0.04em] text-muted-foreground">
                {classes[i].slice(0, 4)}
              </td>
              {row.map((n, j) => {
                const diag = i === j;
                const alpha = n === 0 ? 0 : 0.12 + 0.33 * (n / max);
                return (
                  <td
                    key={j}
                    className="h-6 w-6 rounded-sm text-center tabular-nums"
                    style={{
                      backgroundColor: n
                        ? `color-mix(in srgb, var(${diag ? "--agreed" : "--held"}) ${Math.round(alpha * 100)}%, transparent)`
                        : "transparent",
                    }}
                    title={`gold ${classes[i]}, predicted ${classes[j]}: ${n}`}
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
