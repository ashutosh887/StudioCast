import { Badge } from "@/components/ui/badge";
import { heroPanel } from "@/content/heroPanel.generated";

const { scene: SCENE, lines: ALL, verdict: VERDICT } = heroPanel;
const HELD = ALL.find((line) => line.held) ?? ALL[ALL.length - 1];
const LINES = ALL;

const LABEL = "font-mono text-[9px] uppercase leading-none tracking-[0.16em] text-panel-dim";
const VALUE = "font-mono text-[11px] leading-none tabular-nums text-panel-ink";

export default function ListenBackPanel() {
  return (
    <figure className="overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
      <figcaption className="flex items-center justify-between gap-3 border-b border-panel-rule bg-panel-raised px-5 py-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-panel-held" />
          <span className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-panel-ink">
            {SCENE.title}
          </span>
        </span>
        <Badge
          variant="outline"
          className="shrink-0 border-panel-rule font-mono text-[9px] uppercase tracking-[0.14em] text-panel-dim"
        >
          cache
        </Badge>
      </figcaption>

      <div className="flex items-baseline justify-between gap-3 border-b border-panel-rule px-5 py-4">
        <span className="flex items-baseline gap-3">
          <span className={LABEL}>verdict</span>
          <span className="font-display text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-panel-held-ink">
            {VERDICT === "hold" ? "Hold" : "Publish"}
          </span>
        </span>
        <span className={`${VALUE} text-panel-dim`}>
          {LINES.filter((l) => l.held).length} of {LINES.length} lines held
        </span>
      </div>

      <div className="border-l-2 border-l-panel-held bg-panel-held/[0.07] px-5 py-4">
        <span className={LABEL}>
          {HELD.id.toUpperCase()} · {HELD.character}
        </span>
        <p className="mt-2.5 font-display text-[1.0625rem] leading-snug text-pretty text-panel-ink">
          {HELD.text}
        </p>
        <p className={`mt-2.5 ${VALUE} text-panel-dim`}>
          directed {HELD.directed}, heard{" "}
          <span className="text-panel-held-ink">{HELD.heard}</span>
        </p>
      </div>

      <p className="px-5 py-4 text-[0.8125rem] leading-relaxed text-panel-dim">
        Both paths heard it flat and agreed with each other, so the line does not ship. One path
        agreeing with the direction would have cleared it.
      </p>
    </figure>
  );
}
