"use client";

import type { Beat, ConsistencyBand } from "@/lib/types";

const CONTROL: Record<string, number[]> = {
  "Rags to Riches": [-1, 1],
  Tragedy: [1, -1],
  "Man in a Hole": [0.6, -1, 0.8],
  Icarus: [-0.6, 1, -0.8],
  Cinderella: [-0.5, 0.8, -0.4, 1],
  Oedipus: [0.5, -0.8, 0.4, -1],
};

const N = 24;

function interp(points: number[], n: number): number[] {
  if (points.length === 1) return Array(n).fill(points[0]);
  const last = points.length - 1;
  return Array.from({ length: n }, (_, i) => {
    const pos = (i / (n - 1)) * last;
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, last);
    const f = pos - lo;
    return points[lo] * (1 - f) + points[hi] * f;
  });
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  if (da === 0 || db === 0) return 0;
  return num / Math.sqrt(da * db);
}

const W = 320;
const H = 96;
const PAD = 8;

function xy(v: number, i: number, n: number): [number, number] {
  const x = PAD + (i / Math.max(n - 1, 1)) * (W - 2 * PAD);
  const y = PAD + ((1 - v) / 2) * (H - 2 * PAD);
  return [x, y];
}

function toPath(values: number[]): string {
  const n = values.length;
  return values
    .map((v, i) => {
      const [x, y] = xy(v, i, n);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function bandPath(values: number[], band: number): string {
  const n = values.length;
  const top = values.map((v, i) => xy(Math.min(1, v + band), i, n));
  const bot = values.map((v, i) => xy(Math.max(-1, v - band), i, n));
  const up = top.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  const down = bot
    .slice()
    .reverse()
    .map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`);
  return `${up.join(" ")} ${down.join(" ")} Z`;
}

export default function ArcViz({
  beats,
  arcName,
  consistency,
}: {
  beats: Beat[];
  arcName: string;
  consistency?: ConsistencyBand | null;
}) {
  const valences = beats.map((b) => b.valence);
  const ref = CONTROL[arcName];
  const fit =
    ref && valences.length >= 3
      ? Math.round(Math.max(pearson(interp(valences, N), interp(ref, N)), 0) * 100)
      : null;
  const showBand = consistency && valences.length >= 2 && consistency.samples > 0;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          emotional arc · {arcName}
        </span>
        <span className="flex items-baseline gap-3 font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          {consistency && consistency.samples > 0 && (
            <span title={`Arc label holds in ${Math.round(consistency.stability * 100)}% of ${consistency.samples} perturbed resamples`}>
              {Math.round(consistency.stability * 100)}% stable
            </span>
          )}
          {fit !== null && <span>{fit}% fit</span>}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Emotional arc: ${arcName}`}
      >
        <line
          x1={PAD}
          y1={H / 2}
          x2={W - PAD}
          y2={H / 2}
          className="stroke-border"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {showBand && (
          <path
            d={bandPath(valences, consistency!.band)}
            className="fill-foreground/10"
            stroke="none"
          />
        )}
        {ref && (
          <path
            d={toPath(interp(ref, N))}
            fill="none"
            className="stroke-muted-foreground/45"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        )}
        <path
          d={toPath(valences.length === 1 ? [valences[0], valences[0]] : valences)}
          fill="none"
          className="stroke-foreground"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {valences.map((v, i) => {
          const x = PAD + (i / Math.max(valences.length - 1, 1)) * (W - 2 * PAD);
          const y = PAD + ((1 - v) / 2) * (H - 2 * PAD);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={2.5}
              className="fill-foreground"
            />
          );
        })}
      </svg>
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
        Per-beat valence against the closest of six story shapes (Reagan 2016)
        {showBand ? "; the shaded band is how far valence can drift before the label changes" : ""}.
        A relative reading, not a prediction.
      </p>
    </div>
  );
}
