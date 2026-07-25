"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ABMoment from "./ABMoment";
import ArcViz from "./ArcViz";
import EvalPanel from "./EvalPanel";
import MetricsPanel from "./MetricsPanel";
import QCPlayer from "./QCPlayer";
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
    return `${ok}  ${String(p.line_id)} — directed ${String(p.directed_emotion)} / heard ${String(p.detected_emotion)} · ${String(p.wpm)} wpm`;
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
    note: "flagged line is the cliffhanger — the Producer upholds the hold",
    text: "Holmes, I am at my wit's end. My sister died in the night, and her last words were of a speckled band. I dare not stay in that house another evening.",
  },
  {
    label: "The Red-Headed League",
    note: "same defect on a transitional beat — the Producer overrules the hold",
    text: "It is a little off the beaten track, is it not? Mr. Merryweather was waiting for us at the corner, and we went down together into the cellar beneath the shop. Holmes tapped the flagstones and listened, and said nothing at all for a long minute. Then the lantern died, and somewhere below us a stone shifted.",
  },
];

export default function Studio() {
  const [text, setText] = useState(SCENES[0].text);
  const analyze = useStage<StoryHealthReport>("analyze");
  const direct = useStage<PerformanceScript>("direct");
  const qc = useStage<QCReport>("qc");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-10 px-6 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">StudioCast</h1>
        <p className="text-sm text-zinc-500">
          Paste a chapter. Read it, direct it, then quality-check the render.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {SCENES.map((s) => (
            <button
              key={s.label}
              type="button"
              title={s.note}
              onClick={() => setText(s.text)}
              aria-pressed={text === s.text}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                text === s.text
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-500 hover:border-zinc-500 dark:border-zinc-700"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          aria-label="Chapter text to analyze, direct, and quality-check"
          placeholder="Paste a chapter…"
          maxLength={50000}
          className="w-full resize-y rounded-lg border border-zinc-300 bg-transparent p-4 text-sm leading-6 outline-none focus:border-zinc-500 dark:border-zinc-700"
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
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-xs text-zinc-400">{step}</span>
          <h2 className="text-lg font-medium">{title}</h2>
        </div>
        <button
          onClick={onRun}
          disabled={state.status === "running"}
          className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-black"
        >
          {state.status === "running" ? "Running…" : runLabel}
        </button>
      </div>

      {state.feed.length > 0 && (
        <ul className="flex flex-col gap-1 font-mono text-xs text-zinc-500">
          {state.feed.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}

      {state.error && (
        <p className="text-sm text-red-500">Error: {state.error}</p>
      )}

      {children}
    </section>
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
    <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
      <div className="flex flex-wrap gap-2">
        <Pill label={`Cliffhanger: ${r.cliffhanger.band}`} tone="accent" />
      </div>
      <p className="text-zinc-600 dark:text-zinc-400">
        {r.cliffhanger.rationale}
      </p>
      <ArcViz beats={r.beats} arcName={r.arc_name} consistency={r.consistency} />
      <HookMeter score={r.hook_score_0_100} />
      {r.foreshadowing.length > 0 && <Foreshadowing pairs={r.foreshadowing} />}
      {r.fix_suggestions.map((f, i) => (
        <p key={i} className="text-zinc-500">
          <span className="font-medium">{f.target}:</span> {f.suggestion}
        </p>
      ))}

      <div>
        <button
          onClick={applyFix}
          disabled={busy}
          className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 hover:border-zinc-500 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-200"
        >
          {busy ? "Rewriting…" : "One-click fix the weakest beat"}
        </button>
      </div>
      {err && <p className="text-xs text-red-500">Error: {err}</p>}
      {rewrite && (
        <div className="flex flex-col gap-1 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900/60">
          <span className="font-mono text-xs text-zinc-400">
            {rewrite.target}
          </span>
          <p className="text-zinc-700 dark:text-zinc-200">
            “{rewrite.rewrite}”
          </p>
          <p className="text-xs text-zinc-500">{rewrite.rationale}</p>
        </div>
      )}
    </div>
  );
}

function Foreshadowing({ pairs }: { pairs: ForeshadowPair[] }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Foreshadowing</span>
      <ul className="flex flex-col gap-2">
        {pairs.map((p, i) => (
          <li
            key={i}
            className="flex flex-col gap-1 rounded-lg border border-zinc-100 p-2.5 text-xs dark:border-zinc-800"
          >
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  p.status === "paid_off"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                {p.status === "paid_off" ? "paid off" : "open thread"}
              </span>
              <span className="text-zinc-400">setup</span>
            </div>
            <p className="text-zinc-600 dark:text-zinc-300">“{p.setup}”</p>
            {p.payoff ? (
              <>
                <span className="text-zinc-400">payoff</span>
                <p className="text-zinc-600 dark:text-zinc-300">“{p.payoff}”</p>
              </>
            ) : (
              <p className="text-zinc-400">
                Never resolved — a thread left open for the next episode.
              </p>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500">
        Setups planted early that pay off later, or threads left open. A lexical
        read offline; the Director grounds it live.
      </p>
    </div>
  );
}

function HookMeter({ score }: { score: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">Second-episode hook</span>
        <span className="font-mono text-xs text-zinc-400">{score}/100</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-zinc-900 dark:bg-white"
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="text-xs text-zinc-500">
        How hard the first 30 seconds pull a listener into the next episode.
      </p>
    </div>
  );
}

function DirectResult({ r }: { r: PerformanceScript }) {
  return (
    <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
      <div className="flex flex-col gap-2">
        {r.characters.map((c) => (
          <div key={c.name} className="flex flex-col gap-0.5">
            <Pill label={`${c.name} → ${c.voice_id}`} />
            {c.casting_rationale && (
              <p className="pl-1 text-xs text-zinc-500">{c.casting_rationale}</p>
            )}
          </div>
        ))}
      </div>
      <p className="text-zinc-500">
        {r.lines.length} lines · {r.sfx_cues.length} SFX · {r.music_cues.length}{" "}
        music cue(s)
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
    <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
            hold
              ? "bg-amber-100 text-amber-800"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {report.summary.verdict}
        </span>
        <span
          className={`rounded-full px-3 py-1 text-xs ${
            broadcastReady
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
          }`}
        >
          {measuredLufs === null
            ? "loudness not measured"
            : `${measuredLufs} LUFS${broadcastReady ? " · broadcast-ready ✓" : ""}`}
        </span>
      </div>
      {report.summary.reasons.map((reason, i) => (
        <p key={i} className="text-zinc-600 dark:text-zinc-400">
          {reason}
        </p>
      ))}
      {report.producer && <ProducerCard verdict={report.producer} ruleVerdict={report.summary.verdict} />}
      {report.voice_distinctiveness.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {report.voice_distinctiveness.map((v) => (
            <Pill
              key={v.pair}
              label={`${v.pair} · ${v.cosine} cosine · ${
                v.distinct ? "distinct ✓" : "too similar"
              }`}
            />
          ))}
        </div>
      )}
      {report.render && report.timeline.length > 0 && (
        <QCPlayer report={report} text={text} onRegenerated={setReport} />
      )}
      {report.ab_demo && <ABMoment report={report} />}
      <Stage3Signals report={report} />

      {!hold && (
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <button
            onClick={publish}
            disabled={pubBusy}
            className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {pubBusy ? "Publishing…" : "Publish & get share link"}
          </button>
          {shareId && (
            <a
              href={`/scene/${shareId}`}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              /scene/{shareId} →
            </a>
          )}
          {pubErr && <span className="text-xs text-red-500">{pubErr}</span>}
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
  const tone =
    verdict.decision === "publish"
      ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30"
      : verdict.decision === "regenerate"
        ? "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30"
        : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40";

  return (
    <div className={`rounded-lg border px-3 py-3 ${tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
          Producer
        </span>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-zinc-800 dark:bg-black/30 dark:text-zinc-100">
          {verdict.decision}
        </span>
        {verdict.overruled_rule && (
          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
            overruled the rule ({ruleVerdict})
          </span>
        )}
        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
          {verdict.confidence} confidence (self-reported, not calibrated) ·{" "}
          {verdict.source === "live" ? "live model" : "policy"} · reads measurements, not audio
        </span>
      </div>
      <p className="mt-2 text-zinc-700 dark:text-zinc-300">{verdict.reasoning}</p>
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
    <div className="flex flex-col gap-4 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
      {sfx_matches.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-zinc-500">
            SFX cue → asset match
          </span>
          {sfx_matches.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-zinc-600 dark:text-zinc-300">
                “{s.description}”
              </span>
              <span className="text-zinc-400">→</span>
              {s.matched_asset ? (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono dark:bg-zinc-800">
                  {s.matched_asset}
                </span>
              ) : (
                <span className="text-amber-600">no bank match</span>
              )}
              <span className="font-mono text-zinc-400">
                {s.score.toFixed(2)} · {s.method}
              </span>
            </div>
          ))}
          <p className="text-[11px] text-zinc-400">
            Lexical overlap offline; CLAP text↔audio cosine on event-day audio.
          </p>
        </div>
      )}

      {music_matches.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-zinc-500">
            Mood → music bed match
          </span>
          {music_matches.map((mm, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-zinc-600 dark:text-zinc-300">
                {mm.mood}
              </span>
              <span className="text-zinc-400">→</span>
              {mm.matched_bed ? (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono dark:bg-zinc-800">
                  {mm.matched_bed}
                </span>
              ) : (
                <span className="text-amber-600">no bed match</span>
              )}
              <span className="font-mono text-zinc-400">
                {mm.score.toFixed(2)} · {mm.method}
              </span>
            </div>
          ))}
          <p className="text-[11px] text-zinc-400">
            Lexical mood overlap over a 4-bed CC0 library offline; embedding
            similarity over the full catalogue live.
          </p>
        </div>
      )}

      {voice_consistency.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-zinc-500">
            Voice consistency
          </span>
          <div className="flex flex-wrap gap-2">
            {voice_consistency.map((v) => (
              <span
                key={v.character}
                className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              >
                {v.character} · {v.lines} line{v.lines === 1 ? "" : "s"} ·{" "}
                {v.cosine !== null
                  ? `${v.cosine} cosine`
                  : v.single_voice
                    ? "single voice ✓"
                    : "multi-cast ⚠"}
              </span>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400">
            Casting presence is what&apos;s verified here — every speaking character
            cast to one voice. The Resemblyzer cosine stays null until its weights
            are installed, rather than being estimated.
          </p>
        </div>
      )}

      {pronunciation.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-zinc-500">
            Pronunciation guide
          </span>
          <div className="flex flex-wrap gap-2">
            {pronunciation.map((p, i) => (
              <span
                key={i}
                className="flex items-baseline gap-1.5 rounded-full border border-zinc-200 px-3 py-1 text-xs dark:border-zinc-700"
              >
                <span className="font-medium">{p.term}</span>
                <span className="font-mono text-zinc-500">/{p.ipa}/</span>
                <span className="text-zinc-400">{p.respelling}</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400">
            Seeded from a proper-noun lexicon. Corrections feed back from the
            transcript diff wherever WhisperX weights are present.
          </p>
        </div>
      )}
    </div>
  );
}

function Pill({ label, tone }: { label: string; tone?: "accent" }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs ${
        tone === "accent"
          ? "bg-zinc-900 text-white dark:bg-white dark:text-black"
          : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
      }`}
    >
      {label}
    </span>
  );
}
