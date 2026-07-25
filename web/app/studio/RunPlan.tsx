"use client";

import type { ProducerPlan } from "@/lib/types";

const DEPTH: Record<string, string> = {
  skip: "text-muted-foreground/60 line-through",
  light: "text-muted-foreground",
  full: "text-foreground",
};

export default function RunPlan({ plan }: { plan: ProducerPlan }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        the producer&apos;s plan
      </span>
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{plan.rationale}</p>
      <ol className="flex flex-col gap-1.5">
        {plan.steps.map((s, i) => (
          <li key={s.routine} className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={`text-[0.8125rem] font-medium ${DEPTH[s.depth]}`}>
                {s.routine.replace(/_/g, " ")}
                <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                  {s.depth}
                </span>
              </span>
              <span className="text-[0.75rem] leading-snug text-muted-foreground">{s.why}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-[0.75rem] leading-relaxed text-muted-foreground">
        The Producer chooses among fixed routines and cannot invent one. Execution stays deterministic.
      </p>
    </div>
  );
}
