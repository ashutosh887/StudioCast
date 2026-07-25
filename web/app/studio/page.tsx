"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ABMoment from "./ABMoment";
import ArcViz from "./ArcViz";
import EvalPanel from "./EvalPanel";
import MetricsPanel from "./MetricsPanel";
import QCPlayer from "./QCPlayer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  publishScene,
  rewriteBeat,
  startStage,
  streamJob,
  type StageName,
} from "@/lib/api";
import type {
  ForeshadowPair,
  PerformanceScript,
  ProducerVerdict,
  QCReport,
  RewriteResult,
  StoryHealthReport,
} from "@/lib/types";

type Status = "idle" | "running" | "done" | "error";

interface StageState<T> {
  status: Status;
  feed: string[];
  result: T | null;
  error: string | null;
}

const initial = <T,>(): StageState<T> => ({
  status: "idle",
  feed: [],
  result: null,
  error: null,
});

const EYEBROW =
  "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground";
const READOUT = "font-mono text-[11px] leading-relaxed tracking-[0.03em]";
const NOTE = "text-[0.8125rem] leading-relaxed text-muted-foreground";
const CHIP =
  "font-mono text-[10px] font-normal tracking-[0.03em] text-muted-foreground";

function formatEvent(type: string, p: Record<string, unknown>): string | null {
  if (type === "progress") {
    const tag =
      p.source === "cache"
        ? "  · cached"
        : p.source === "live"
          ? "  · live model"
          : p.source === "offline"
            ? "  · offline draft"
            : "";
    return `${String(p.message)}${tag}`;
  }
  if (type === "reaction") return `💭  "${String(p.text)}"`;
  if (type === "line")
    return `🎭  ${String(p.character)} (${String(p.emotion)}): "${String(p.text)}"`;
  if (type === "check") {
    const ok = p.emotion_agreement ? "✓" : "⚠";
    return `${ok}  ${String(p.line_id)} · directed ${String(p.directed_emotion)} / heard ${String(p.detected_emotion)} · ${String(p.wpm)} wpm`;
  }
  return null;
}

const MAX_FEED = 200;

function useStage<T>(stage: StageName) {
  const [state, setState] = useState<StageState<T>>(initial<T>());
  const [jobId, setJobId] = useState<string | null>(null);
  const closer = useRef<(() => void) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      closer.current?.();
    };
  }, []);

  const run = useCallback(
    async (body: Record<string, unknown>) => {
      closer.current?.();
      setState({ status: "running", feed: [], result: null, error: null });
      try {
        const id = await startStage(stage, body);
        if (!mounted.current) return; // unmounted during the POST — don't open a leaked stream
        setJobId(id);
        closer.current = streamJob<T>(id, {
          onEvent: (type, payload) => {
            const line = formatEvent(type, payload);
            if (line)
              setState((s) => ({
                ...s,
                feed: [...s.feed, line].slice(-MAX_FEED),
              }));
          },
          onResult: (result) =>
            setState((s) => ({ ...s, status: "done", result })),
          onError: (message) =>
            setState((s) => ({ ...s, status: "error", error: message })),
        });
      } catch (e) {
        if (!mounted.current) return;
        setState((s) => ({
          ...s,
          status: "error",
          error: e instanceof Error ? e.message : "request failed",
        }));
      }
    },
    [stage],
  );

  return { ...state, jobId, run };
}

const SCENES = [
  {
    label: "The Speckled Band",
    note: "the flagged line is the cliffhanger, so the Producer upholds the hold",
    text: "Holmes, I am at my wit's end. My sister died in the night, and her last words were of a speckled band. I dare not stay in that house another evening.",
  },
  {
    label: "The Red-Headed League",
    note: "the same defect on a transitional beat, so the Producer overrules the hold",
    text: "It is a little off the beaten track, is it not? Mr. Merryweather was waiting for us at the corner, and we went down together into the cellar beneath the shop. Holmes tapped the flagstones and listened, and said nothing at all for a long minute. Then the lantern died, and somewhere below us a stone shifted.",
  },
];

export default function Studio() {
  const [text, setText] = useState(SCENES[0].text);
  const analyze = useStage<StoryHealthReport>("analyze");
  const direct = useStage<PerformanceScript>("direct");
  const qc = useStage<QCReport>("qc");
  const loaded = SCENES.find((s) => s.text === text);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
      <header className="flex flex-col items-start gap-5">
        <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
          <span aria-hidden="true" className="h-px w-6 bg-held" />
          the console
        </p>
        <h1 className="font-display text-[2.125rem] font-semibold leading-[1] tracking-[-0.035em] sm:text-[2.75rem]">
          Read it, direct it, then listen back<span className="text-held">.</span>
        </h1>
        <p className="max-w-xl leading-relaxed text-muted-foreground">
          Paste a chapter. Each stage hands the next something it can check, and every reading
          records how it was measured.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <span className={EYEBROW}>load a scene</span>
        <div className="flex flex-wrap gap-2">
          {SCENES.map((s) => (
            <Button
              key={s.label}
              type="button"
              variant={text === s.text ? "default" : "outline"}
              size="sm"
              title={s.note}
              onClick={() => setText(s.text)}
              aria-pressed={text === s.text}
              className="h-8 rounded-full px-3.5"
            >
              {s.label}
            </Button>
          ))}
        </div>
        {loaded && (
          <p className={`${READOUT} text-muted-foreground`}>{loaded.note}</p>
        )}

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          aria-label="Chapter text to analyze, direct, and quality-check"
          placeholder="Paste a chapter…"
          maxLength={50000}
          className="mt-1 w-full resize-y rounded-xl border border-border bg-card p-4 text-[0.9375rem] leading-relaxed transition-colors hover:border-foreground/25"
        />
      </div>

      <StageCard
        step="01"
        title="Story Analysis"
        state={analyze}
        onRun={() => analyze.run({ text })}
        runLabel="Read the story"
      >
        {analyze.result && <AnalyzeResult r={analyze.result} text={text} />}
      </StageCard>

      <StageCard
        step="02"
        title="The Director"
        state={direct}
        onRun={() => direct.run({ text })}
        runLabel="Direct it"
      >
        {direct.result && <DirectResult r={direct.result} />}
      </StageCard>

      <StageCard
        step="03"
        title="Audio QC"
        state={qc}
        onRun={() =>
          qc.run({
            text,
            script_job_id: direct.jobId,
            analysis_job_id: analyze.jobId,
          })
        }
        runLabel="Quality-check"
      >
        {qc.result && <QCResult r={qc.result} text={text} />}
      </StageCard>

      <MetricsPanel />
      <EvalPanel />
    </main>
  );
}

function StageCard<T>({
  step,
  title,
  state,
  onRun,
  runLabel,
  children,
}: {
  step: string;
  title: string;
  state: StageState<T>;
  onRun: () => void;
  runLabel: string;
  children: React.ReactNode;
}) {
  const running = state.status === "running";
  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4">
        <div className="flex items-baseline gap-3.5">
          <span className="font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground">
            {step}
          </span>
          <h2 className="font-display text-[1.125rem] font-semibold tracking-[-0.02em]">
            {title}
          </h2>
        </div>
        <Button
          onClick={onRun}
          disabled={running}
          size="lg"
          className="h-9 rounded-full px-4"
        >
          {running ? "Running…" : runLabel}
        </Button>
      </div>

      {state.feed.length > 0 && (
        <ul className="border-t border-panel-rule/60 bg-panel px-5 py-3.5">
          {state.feed.map((line, i) => (
            <li
              key={i}
              className={`cue-in whitespace-pre-wrap break-words font-mono text-[10.5px] leading-[1.7] tracking-[0.02em] ${
                i === state.feed.length - 1 ? "text-panel-ink" : "text-panel-dim"
              }`}
            >
              {line}
            </li>
          ))}
        </ul>
      )}

      {state.error && (
        <p className="border-t border-border bg-destructive/5 px-5 py-3 font-mono text-[11px] tracking-[0.02em] text-destructive">
          Error: {state.error}
        </p>
      )}

      {children && (
        <div className="border-t border-border px-5 py-5 text-sm">{children}</div>
      )}
    </Card>
  );
}

function AnalyzeResult({ r, text }: { r: StoryHealthReport; text: string }) {
  const [rewrite, setRewrite] = useState<RewriteResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const applyFix = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRewrite(await rewriteBeat(text));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "rewrite failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className={EYEBROW}>cliffhanger</span>
        <p className="font-display text-[1.375rem] font-semibold leading-none tracking-[-0.025em]">
          {r.cliffhanger.band}
        </p>
        <p className="leading-relaxed text-muted-foreground">{r.cliffhanger.rationale}</p>
      </div>

      <ArcViz beats={r.beats} arcName={r.arc_name} consistency={r.consistency} />
      <HookMeter score={r.hook_score_0_100} />
      {r.foreshadowing.length > 0 && <Foreshadowing pairs={r.foreshadowing} />}

      {r.fix_suggestions.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {r.fix_suggestions.map((f, i) => (
            <li key={i} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-[0.55rem] h-px w-3 shrink-0 bg-muted-foreground/50"
              />
              <p className={NOTE}>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-foreground">
                  {f.target}
                </span>{" "}
                {f.suggestion}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={applyFix}
          disabled={busy}
          variant="outline"
          size="sm"
          className="h-8 rounded-full px-3.5"
        >
          {busy ? "Rewriting…" : "One-click fix the weakest beat"}
        </Button>
        {err && (
          <span className="font-mono text-[11px] text-destructive">Error: {err}</span>
        )}
      </div>

      {rewrite && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-4">
          <span className={EYEBROW}>{rewrite.target}</span>
          <p className="font-display text-[1.0625rem] leading-snug">
            &ldquo;{rewrite.rewrite}&rdquo;
          </p>
          <p className={NOTE}>{rewrite.rationale}</p>
        </div>
      )}
    </div>
  );
}

function Foreshadowing({ pairs }: { pairs: ForeshadowPair[] }) {
  return (
    <div className="flex flex-col gap-3">
      <span className={EYEBROW}>foreshadowing</span>
      <ul className="flex flex-col gap-2.5">
        {pairs.map((p, i) => (
          <li
            key={i}
            className="flex flex-col gap-2 rounded-xl border border-border p-3.5"
          >
            <Badge
              variant="outline"
              className={
                p.status === "paid_off"
                  ? "border-agreed/40 font-mono text-[9px] uppercase tracking-[0.14em] text-agreed"
                  : `border-border ${CHIP} uppercase tracking-[0.14em]`
              }
            >
              {p.status === "paid_off" ? "paid off" : "open thread"}
            </Badge>
            <div className="flex flex-col gap-1">
              <span className={EYEBROW}>setup</span>
              <p className="text-[0.8125rem] leading-relaxed">
                &ldquo;{p.setup}&rdquo;
              </p>
            </div>
            {p.payoff ? (
              <div className="flex flex-col gap-1">
                <span className={EYEBROW}>payoff</span>
                <p className="text-[0.8125rem] leading-relaxed">
                  &ldquo;{p.payoff}&rdquo;
                </p>
              </div>
            ) : (
              <p className={NOTE}>
                Never resolved. A thread left open for the next episode.
              </p>
            )}
          </li>
        ))}
      </ul>
      <p className={NOTE}>
        Setups planted early that pay off later, or threads left open. A lexical read offline; the
        Director grounds it live.
      </p>
    </div>
  );
}

function HookMeter({ score }: { score: number }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className={EYEBROW}>second-episode hook</span>
        <span className={`${READOUT} text-foreground`}>{score}/100</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-foreground"
          style={{ width: `${score}%` }}
        />
      </div>
      <p className={NOTE}>
        How hard the first 30 seconds pull a listener into the next episode.
      </p>
    </div>
  );
}

function DirectResult({ r }: { r: PerformanceScript }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <span className={EYEBROW}>casting</span>
        <ul className="flex flex-col divide-y divide-border">
          {r.characters.map((c) => (
            <li key={c.name} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-medium">{c.name}</span>
                <span aria-hidden="true" className="text-muted-foreground">
                  &rarr;
                </span>
                <span className={`${READOUT} text-muted-foreground`}>{c.voice_id}</span>
              </div>
              {c.casting_rationale && <p className={NOTE}>{c.casting_rationale}</p>}
            </li>
          ))}
        </ul>
      </div>
      <p className={`${READOUT} text-muted-foreground`}>
        {r.lines.length} lines · {r.sfx_cues.length} SFX · {r.music_cues.length} music cue(s)
      </p>
    </div>
  );
}

function QCResult({ r, text }: { r: QCReport; text: string }) {
  const [report, setReport] = useState(r);
  const [prev, setPrev] = useState(r);
  if (r !== prev) {
    setPrev(r);
    setReport(r);
  }

  const [shareId, setShareId] = useState<string | null>(null);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubErr, setPubErr] = useState<string | null>(null);

  const hold = report.summary.verdict === "hold";
  const measuredLufs = typeof report.lufs === "number" ? report.lufs : null;
  const broadcastReady = measuredLufs !== null && Math.abs(measuredLufs - -16) <= 1;

  const publish = async () => {
    setPubBusy(true);
    setPubErr(null);
    try {
      const { short_id } = await publishScene(text);
      setShareId(short_id);
    } catch (e) {
      setPubErr(e instanceof Error ? e.message : "could not publish");
    } finally {
      setPubBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1.5">
          <span className={EYEBROW}>rule verdict</span>
          <p
            className={`font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] ${
              hold ? "text-held" : "text-agreed"
            }`}
          >
            {report.summary.verdict}
          </p>
        </div>
        <Badge
          variant="outline"
          className={`h-6 px-2.5 ${CHIP} ${
            broadcastReady ? "border-agreed/40 text-agreed" : ""
          }`}
        >
          {measuredLufs === null
            ? "loudness not measured"
            : `${measuredLufs} LUFS${broadcastReady ? " · broadcast-ready ✓" : ""}`}
        </Badge>
      </div>

      {report.summary.reasons.length > 0 && (
        <div className="flex flex-col gap-2">
          {report.summary.reasons.map((reason, i) => (
            <p key={i} className="leading-relaxed text-muted-foreground">
              {reason}
            </p>
          ))}
        </div>
      )}

      {report.producer && (
        <ProducerCard verdict={report.producer} ruleVerdict={report.summary.verdict} />
      )}

      {report.voice_distinctiveness.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span className={EYEBROW}>voice distinctiveness</span>
          <div className="flex flex-wrap gap-2">
            {report.voice_distinctiveness.map((v) => (
              <Badge
                key={v.pair}
                variant="outline"
                className={`h-6 px-2.5 ${CHIP} ${
                  v.distinct ? "border-agreed/40 text-agreed" : "border-held/45 text-held"
                }`}
              >
                {v.pair} · {v.cosine} cosine · {v.distinct ? "distinct ✓" : "too similar"}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {report.render && report.timeline.length > 0 && (
        <QCPlayer report={report} text={text} onRegenerated={setReport} />
      )}
      {report.ab_demo && <ABMoment report={report} />}
      <Stage3Signals report={report} />

      {!hold && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-5">
          <Button
            onClick={publish}
            disabled={pubBusy}
            size="lg"
            className="h-9 rounded-full px-4"
          >
            {pubBusy ? "Publishing…" : "Publish and get a share link"}
          </Button>
          {shareId && (
            <a
              href={`/scene/${shareId}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-sm font-mono text-[11px] tracking-[0.03em] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
            >
              /scene/{shareId} &rarr;
            </a>
          )}
          {pubErr && (
            <span className="font-mono text-[11px] text-destructive">{pubErr}</span>
          )}
        </div>
      )}
    </div>
  );
}

function ProducerCard({
  verdict,
  ruleVerdict,
}: {
  verdict: ProducerVerdict;
  ruleVerdict: string;
}) {
  const published = verdict.decision === "publish";
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border border-l-2 border-border bg-muted/30 px-4 py-4 ${
        published ? "border-l-agreed" : "border-l-held"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={EYEBROW}>the producer</span>
        <span
          className={`font-mono text-[11px] font-medium uppercase tracking-[0.12em] ${
            published ? "text-agreed" : "text-held"
          }`}
        >
          {verdict.decision}
        </span>
        {verdict.overruled_rule && (
          <Badge variant="secondary" className={`h-6 px-2.5 ${CHIP} text-foreground`}>
            overruled the rule ({ruleVerdict})
          </Badge>
        )}
      </div>

      <p className="leading-relaxed">{verdict.reasoning}</p>

      <p className="font-mono text-[10px] leading-relaxed tracking-[0.03em] text-muted-foreground">
        {verdict.confidence} confidence (self-reported, not calibrated) ·{" "}
        {verdict.source === "live" ? "live model" : "policy"} · reads measurements, not audio
      </p>
    </div>
  );
}

function Stage3Signals({ report }: { report: QCReport }) {
  const { sfx_matches, music_matches, voice_consistency, pronunciation } =
    report;
  if (
    !sfx_matches.length &&
    !music_matches.length &&
    !voice_consistency.length &&
    !pronunciation.length
  )
    return null;
  return (
    <div className="flex flex-col gap-6 border-t border-border pt-5">
      {sfx_matches.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className={EYEBROW}>sfx cue to asset match</span>
          {sfx_matches.map((s, i) => (
            <div key={i} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <span className="text-[0.8125rem]">&ldquo;{s.description}&rdquo;</span>
              <span aria-hidden="true" className="text-muted-foreground">
                &rarr;
              </span>
              {s.matched_asset ? (
                <span className={`${READOUT} text-foreground`}>{s.matched_asset}</span>
              ) : (
                <span className={`${READOUT} text-muted-foreground`}>no bank match</span>
              )}
              <span className={`${READOUT} text-muted-foreground`}>
                {s.score.toFixed(2)} · {s.method}
              </span>
            </div>
          ))}
          <p className={NOTE}>
            Lexical overlap offline; CLAP text to audio cosine on event-day audio.
          </p>
        </div>
      )}

      {music_matches.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className={EYEBROW}>mood to music bed match</span>
          {music_matches.map((mm, i) => (
            <div key={i} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <span className="text-[0.8125rem]">{mm.mood}</span>
              <span aria-hidden="true" className="text-muted-foreground">
                &rarr;
              </span>
              {mm.matched_bed ? (
                <span className={`${READOUT} text-foreground`}>{mm.matched_bed}</span>
              ) : (
                <span className={`${READOUT} text-muted-foreground`}>no bed match</span>
              )}
              <span className={`${READOUT} text-muted-foreground`}>
                {mm.score.toFixed(2)} · {mm.method}
              </span>
            </div>
          ))}
          <p className={NOTE}>
            Lexical mood overlap over a 4-bed CC0 library offline; embedding similarity over the
            full catalogue live.
          </p>
        </div>
      )}

      {voice_consistency.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span className={EYEBROW}>voice consistency</span>
          <div className="flex flex-wrap gap-2">
            {voice_consistency.map((v) => (
              <Badge
                key={v.character}
                variant="outline"
                className={`h-6 px-2.5 ${CHIP}`}
              >
                {v.character} · {v.lines} line{v.lines === 1 ? "" : "s"} ·{" "}
                {v.cosine !== null
                  ? `${v.cosine} cosine`
                  : v.single_voice
                    ? "single voice ✓"
                    : "multi-cast ⚠"}
              </Badge>
            ))}
          </div>
          <p className={NOTE}>
            Casting presence is what&apos;s verified here: every speaking character cast to one
            voice. The Resemblyzer cosine stays null until its weights are installed, rather than
            being estimated.
          </p>
        </div>
      )}

      {pronunciation.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span className={EYEBROW}>pronunciation guide</span>
          <div className="flex flex-wrap gap-2">
            {pronunciation.map((p, i) => (
              <span
                key={i}
                className="flex items-baseline gap-2 rounded-4xl border border-border px-2.5 py-1"
              >
                <span className="text-[0.8125rem] font-medium">{p.term}</span>
                <span className={`${READOUT} text-muted-foreground`}>/{p.ipa}/</span>
                <span className={`${READOUT} text-muted-foreground`}>{p.respelling}</span>
              </span>
            ))}
          </div>
          <p className={NOTE}>
            Seeded from a proper-noun lexicon. Corrections feed back from the transcript diff
            wherever WhisperX weights are present.
          </p>
        </div>
      )}
    </div>
  );
}
