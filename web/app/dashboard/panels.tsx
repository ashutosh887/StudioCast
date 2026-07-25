import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground";

export const READOUT = "font-mono text-[10px] tracking-[0.04em] text-muted-foreground";

export function Panel({
  title,
  eyebrow,
  hint,
  action,
  source,
  accent = false,
  children,
}: {
  title: string;
  eyebrow?: string;
  hint?: string;
  action?: ReactNode;
  source?: string;
  accent?: boolean;
  children: ReactNode;
}) {
  return (
    <Card className={`gap-0 py-0 ${accent ? "border-l-2 border-l-held" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 px-5 py-4">
        <div className="flex max-w-xl flex-col gap-1.5">
          {eyebrow && <span className={EYEBROW}>{eyebrow}</span>}
          <h2 className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
            {title}
          </h2>
          {hint && (
            <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{hint}</p>
          )}
        </div>
        {action}
      </div>
      <div className="border-t border-border">{children}</div>
      {source && <p className={`border-t border-border px-5 py-2.5 ${READOUT}`}>{source}</p>}
    </Card>
  );
}

export function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: "held" | "agreed";
}) {
  const toneClass = tone === "held" ? "text-held" : tone === "agreed" ? "text-agreed" : "";
  return (
    <div className="flex flex-col gap-1.5">
      <span
        className={`font-display text-[1.75rem] font-semibold leading-none tracking-[-0.035em] tabular-nums ${toneClass}`}
      >
        {value}
      </span>
      <span className={EYEBROW}>{label}</span>
    </div>
  );
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  return (
    <Badge
      variant="outline"
      className={`shrink-0 font-mono text-[9px] font-normal uppercase tracking-[0.14em] ${
        verdict === "publish" ? "border-agreed/40 text-agreed" : "border-held/45 text-held"
      }`}
    >
      {verdict}
    </Badge>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-5 py-7 text-[0.8125rem] leading-relaxed text-muted-foreground">
      {children}
    </div>
  );
}

export function Status({ children, tone }: { children: ReactNode; tone?: "error" }) {
  return (
    <main className="flex min-h-[60vh] flex-1 items-center justify-center px-6 py-16">
      <p
        className={`max-w-md text-center font-mono text-[11px] ${
          tone === "error"
            ? "tracking-[0.02em] text-destructive"
            : "uppercase tracking-[0.16em] text-muted-foreground"
        }`}
      >
        {children}
      </p>
    </main>
  );
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-5 py-4">
            <span className="block h-3 w-40 animate-pulse rounded bg-foreground/10" />
          </div>
          <div className="flex flex-col gap-3 px-5 py-5">
            <span className="block h-3 w-full animate-pulse rounded bg-foreground/10" />
            <span className="block h-3 w-4/5 animate-pulse rounded bg-foreground/10" />
          </div>
        </div>
      ))}
    </div>
  );
}
