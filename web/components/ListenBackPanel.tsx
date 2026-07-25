import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";

/**
 * The hero artifact: the QC record of the cached demo scene, rendered as the console readout a
 * reviewer actually acts on. Every value here is copied from `api/cache/manifest.json`, so the panel
 * is a view of a real measurement rather than an illustration. That fixture deliberately carries no
 * acoustic basis and no arousal value, so neither is shown, and the source is labelled `cache`.
 *
 * The timeline is one continuous track over the whole clip, so line regions sit at their true
 * offsets and the silences between them are the gaps you see. Crimson is only ever the held line and
 * violet only ever a reading that agreed with its direction; the grid lines mark one second each.
 */
const SCENE = {
  title: "The Speckled Band",
  section: "confrontation",
  lufs: "-16.2",
  durationS: 11.5,
};

const LINES = [
  {
    id: "l1",
    character: "Helen",
    text: "Holmes, I am at my wit's end.",
    startS: 0.5,
    endS: 3.3,
    directed: "fear",
    heard: "fear",
    wpm: 132,
    held: false,
  },
  {
    id: "l2",
    character: "Holmes",
    text: "You have come in by train this morning, I see.",
    startS: 4.7,
    endS: 8.3,
    directed: "neutral",
    heard: "neutral",
    wpm: 145,
    held: false,
  },
  {
    id: "l3",
    character: "Helen",
    text: "You know me, then?",
    startS: 9.0,
    endS: 10.8,
    directed: "surprise",
    heard: "neutral",
    wpm: 150,
    held: true,
  },
];

const STATS = [
  { label: "lines", value: `${LINES.length}` },
  { label: "length", value: `${SCENE.durationS} s` },
  { label: "loudness", value: `${SCENE.lufs} LUFS` },
];

const RULER = [0, 3, 6, 9];

const HELD_COUNT = LINES.filter((line) => line.held).length;

const pct = (seconds: number) => `${(seconds / SCENE.durationS) * 100}%`;

const CELL_LABEL = "font-mono text-[9px] uppercase leading-none tracking-[0.16em] text-panel-dim";
const TICK_TEXT = "font-mono text-[9px] leading-none tabular-nums text-panel-dim/70";

function Readout({ label, value, held }: { label: string; value: string; held?: boolean }) {
  return (
    <div className="min-w-0 px-3 py-2">
      <dt className={CELL_LABEL}>{label}</dt>
      <dd
        className={`mt-1.5 truncate font-mono text-[11px] leading-none tabular-nums ${
          held ? "text-panel-held-ink" : "text-panel-ink"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

export default function ListenBackPanel() {
  return (
    <figure className="overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
      <figcaption className="bg-panel-raised">
        <div className="flex items-start justify-between gap-3 border-b border-panel-rule px-5 py-3">
          <span className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2.5">
            <span className="flex min-w-0 items-center gap-2.5">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-panel-held" />
              <span className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-panel-ink">
                {SCENE.title}
              </span>
            </span>
            <span aria-hidden="true" className="hidden h-3 w-px shrink-0 bg-panel-rule sm:block" />
            <span className="truncate pl-4 font-mono text-[10px] uppercase tracking-[0.14em] text-panel-dim sm:pl-0">
              {SCENE.section}
            </span>
          </span>
          <Badge
            variant="outline"
            className="shrink-0 border-panel-rule font-mono text-[9px] uppercase tracking-[0.14em] text-panel-dim"
          >
            cache
          </Badge>
        </div>

        <dl className="grid grid-cols-3">
          {STATS.map((stat) => (
            <div
              key={stat.label}
              className="border-l border-panel-rule px-4 py-2.5 text-right first:border-l-0 first:pl-5 last:pr-5"
            >
              <dt className={CELL_LABEL}>{stat.label}</dt>
              <dd className="mt-1.5 font-mono text-[11px] leading-none tabular-nums text-panel-ink">
                {stat.value}
              </dd>
            </div>
          ))}
        </dl>
      </figcaption>

      <div className="border-y border-panel-rule px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[9px] uppercase leading-none tracking-[0.18em] text-panel-dim">
            timeline
          </span>
          <span className="flex items-center gap-3 font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-panel-dim">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-1.5 w-3 rounded-[1px] bg-panel-agreed" />
              agreed
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-1.5 w-3 rounded-[1px] bg-panel-held" />
              held
            </span>
          </span>
        </div>

        <div
          style={{ "--timeline-step": pct(1) } as CSSProperties}
          className="timeline-grid relative mt-3 h-11 overflow-hidden rounded-md bg-panel ring-1 ring-inset ring-panel-rule/70"
        >
          {LINES.map((line, i) => (
            <span
              key={line.id}
              style={{
                left: pct(line.startS),
                width: pct(line.endS - line.startS),
                animationDelay: `${140 + i * 110}ms`,
              }}
              className={`cue-region region-grain absolute inset-y-1.5 flex items-center overflow-hidden rounded-sm px-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-panel ${
                line.held ? "bg-panel-held" : "bg-panel-agreed"
              }`}
            >
              {line.id}
            </span>
          ))}
        </div>

        <div aria-hidden="true" className="relative mt-2 h-4">
          <span className="absolute inset-x-0 top-0 h-px bg-panel-rule/70" />
          {RULER.map((second) => (
            <span key={second} style={{ left: pct(second) }} className="absolute top-0">
              <span className="block h-1 w-px bg-panel-rule" />
              <span className={`mt-1 block ${TICK_TEXT}`}>{second}</span>
            </span>
          ))}
          <span className={`absolute right-0 top-[0.3125rem] ${TICK_TEXT}`}>
            {SCENE.durationS}s
          </span>
        </div>
      </div>

      <ol className="divide-y divide-panel-rule/70">
        {LINES.map((line, i) => (
          <li
            key={line.id}
            style={{ animationDelay: `${180 + i * 110}ms` }}
            className={`cue-in border-l-2 px-5 py-4 ${
              line.held
                ? "border-l-panel-held bg-panel-held/[0.06]"
                : "border-l-transparent"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-panel-dim">
                  {line.id}
                </span>
                <span aria-hidden="true" className="h-3 w-px shrink-0 bg-panel-rule" />
                <span className="truncate font-mono text-[10px] font-medium uppercase leading-none tracking-[0.16em] text-panel-ink">
                  {line.character}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2.5">
                <span className="hidden font-mono text-[10px] leading-none tabular-nums text-panel-dim sm:block">
                  {line.startS.toFixed(1)}s to {line.endS.toFixed(1)}s
                </span>
                {line.held ? (
                  <Badge
                    style={{ animationDelay: "620ms" }}
                    className="cue-in bg-panel-held font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-panel"
                  >
                    hold
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-panel-agreed/35 font-mono text-[9px] uppercase tracking-[0.16em] text-panel-agreed"
                  >
                    pass
                  </Badge>
                )}
              </span>
            </div>

            <p
              className={`mt-2.5 font-display text-[1.0625rem] leading-snug text-pretty ${
                line.held ? "text-panel-ink" : "text-panel-ink/80"
              }`}
            >
              {line.text}
            </p>

            <dl className="mt-3 grid grid-cols-3 divide-x divide-panel-rule/70 overflow-hidden rounded-md bg-panel-raised/60 ring-1 ring-inset ring-panel-rule/60">
              <Readout label="directed" value={line.directed} />
              <Readout label="heard" value={line.heard} held={line.held} />
              <Readout label="pace" value={`${line.wpm} wpm`} />
            </dl>
          </li>
        ))}
      </ol>

      <div className="border-l-2 border-t border-l-panel-held border-t-panel-rule bg-panel-raised">
        <div className="flex items-baseline justify-between gap-3 px-5 py-3.5">
          <span className="flex items-baseline gap-3">
            <span className={CELL_LABEL}>verdict</span>
            <span className="font-display text-[1.25rem] font-semibold leading-none tracking-[-0.02em] text-panel-held-ink">
              Hold
            </span>
          </span>
          <span className="font-mono text-[10px] leading-none tabular-nums text-panel-dim">
            l3 held, {HELD_COUNT} of {LINES.length} lines
          </span>
        </div>
        <p className="border-t border-panel-rule/60 px-5 py-3.5 text-[0.8125rem] leading-relaxed text-panel-dim">
          Both paths heard flat neutral. The acoustic proxy and gpt-audio agreed with each other and
          disagreed with the direction, so the line does not ship. One agreeing path would have
          cleared it.
        </p>
      </div>
    </figure>
  );
}
