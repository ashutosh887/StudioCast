import { Badge } from "@/components/ui/badge";

/**
 * The hero artifact: the QC record of the cached demo scene, rendered as the readout a reviewer
 * actually acts on. Every value here is copied from `api/cache/manifest.json`, so the panel is a
 * view of a real measurement rather than an illustration. That fixture deliberately carries no
 * acoustic basis and no arousal value, so neither is shown, and the source is labelled `cache`.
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

const TICKS = Array.from({ length: 12 }, (_, i) => i);

const pct = (seconds: number) => `${(seconds / SCENE.durationS) * 100}%`;

export default function ListenBackPanel() {
  return (
    <figure className="overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-panel-rule bg-panel-raised px-5 py-3.5">
        <span className="flex items-center gap-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-panel-ink">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-panel-held" />
          {SCENE.title} / {SCENE.section}
        </span>
        <span className="flex items-center gap-2.5">
          <Badge
            variant="outline"
            className="border-panel-rule font-mono text-[9px] uppercase tracking-[0.14em] text-panel-dim"
          >
            cache
          </Badge>
          <span className="font-mono text-[10px] tracking-[0.06em] text-panel-dim">
            {SCENE.lufs} LUFS
          </span>
        </span>
      </figcaption>

      <div aria-hidden="true" className="flex h-5 items-end gap-0 px-5 pt-2">
        {TICKS.map((tick) => (
          <span
            key={tick}
            className={`flex-1 border-l border-panel-rule ${tick % 4 === 0 ? "h-2.5" : "h-1"}`}
          />
        ))}
        <span className="h-2.5 border-l border-panel-rule" />
      </div>
      <div
        aria-hidden="true"
        className="flex justify-between px-5 pb-1 font-mono text-[9px] tracking-[0.08em] text-panel-dim/70"
      >
        <span>0s</span>
        <span>{SCENE.durationS}s</span>
      </div>

      <ol className="divide-y divide-panel-rule/70 border-t border-panel-rule/70">
        {LINES.map((line, i) => (
          <li
            key={line.id}
            style={{ animationDelay: `${120 + i * 110}ms` }}
            className={`cue-in relative flex flex-col gap-2.5 px-5 py-4 ${
              line.held ? "bg-panel-held/[0.07]" : ""
            }`}
          >
            {line.held && (
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px] bg-panel-held"
              />
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-panel-dim">
                {line.character}
              </span>
              {line.held ? (
                <Badge
                  style={{ animationDelay: "560ms" }}
                  className="cue-in bg-panel-held font-mono text-[9px] uppercase tracking-[0.16em] text-white"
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
            </div>

            <p
              className={`font-display text-[1.0625rem] leading-snug ${
                line.held ? "text-panel-ink" : "text-panel-ink/80"
              }`}
            >
              {line.text}
            </p>

            <div aria-hidden="true" className="relative h-[3px] rounded-full bg-panel-rule/70">
              <span
                style={{ left: pct(line.startS), width: pct(line.endS - line.startS) }}
                className={`absolute inset-y-0 rounded-full ${
                  line.held ? "bg-panel-held" : "bg-panel-agreed/70"
                }`}
              />
            </div>

            <p className="font-mono text-[10px] leading-relaxed tracking-[0.04em] text-panel-dim">
              directed{" "}
              <span className={line.held ? "text-panel-held" : "text-panel-ink"}>
                {line.directed}
              </span>
              , heard{" "}
              <span className={line.held ? "text-panel-held" : "text-panel-ink"}>{line.heard}</span>
              <span className="text-panel-dim/60"> · </span>
              {line.wpm} wpm
              <span className="text-panel-dim/60"> · </span>
              {line.startS.toFixed(1)}s
            </p>
          </li>
        ))}
      </ol>

      <div className="border-t border-panel-rule bg-panel-raised px-5 py-4">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-panel-held">
          l3 held
        </p>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-panel-dim">
          Both paths heard flat neutral. The acoustic proxy and gpt-audio agreed with each other and
          disagreed with the direction, so the line does not ship. One agreeing path would have
          cleared it.
        </p>
      </div>
    </figure>
  );
}
