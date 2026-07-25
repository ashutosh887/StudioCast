"use client";

import type { AudiencePanel } from "@/lib/types";

const BAR: Record<string, string> = {
  low: "w-1/3 bg-muted-foreground/40",
  medium: "w-2/3 bg-muted-foreground/70",
  high: "w-full bg-foreground",
};

export default function AudiencePanelView({ panel }: { panel: AudiencePanel }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          audience panel
        </span>
        <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
          {panel.reactions.length} listeners
        </span>
      </div>

      {panel.disagreement && (
        <p className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-[0.8125rem] leading-relaxed">
          {panel.disagreement}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {panel.reactions.map((r) => (
          <li key={r.persona} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[0.8125rem] font-medium">{r.persona}</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                {r.engagement}
              </span>
            </div>
            <span aria-hidden="true" className="h-1 w-full rounded-full bg-muted">
              <span className={`block h-1 rounded-full ${BAR[r.engagement]}`} />
            </span>
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">“{r.reaction}”</p>
            {r.confusion_points.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {r.confusion_points.map((c) => (
                  <li key={c} className="text-[0.75rem] leading-snug text-muted-foreground">
                    lost me: {c}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{panel.note}</p>
    </div>
  );
}
