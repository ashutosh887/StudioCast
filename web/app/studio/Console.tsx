"use client";

import dynamic from "next/dynamic";

import { getToken } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../AppShell";
import ABMoment from "./ABMoment";
import ArcViz from "./ArcViz";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cliffhangerBands, consoleStages } from "@/content/copy";
import {
  API_BASE,
  lockedVoices,
  publishScene,
  rewriteBeat,
  startStage,
  getJob,
  streamJob,
  type StageName,
} from "@/lib/api";
import {
  CHAPTER_ACCEPT,
  CHAPTER_ACCEPT_LABEL,
  ChapterFileError,
  readChapterFile,
} from "@/lib/chapterfile";
import { MODE_EVENT, readSource, writeSource } from "@/lib/source";
import type {
  ForeshadowPair,
  PerformanceScript,
  ProducerVerdict,
  QCReport,
  ReportCardRow,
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
import AudiencePanelView from "./AudiencePanelView";
import RunPlan from "./RunPlan";
import WritersRoom from "./WritersRoom";

const QCPlayer = dynamic(() => import("./QCPlayer"), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="h-28 animate-pulse rounded-xl bg-foreground/5" />,
});

const NOTE = "text-[0.8125rem] leading-relaxed text-muted-foreground";
const PLACEHOLDER_VOICE = "demo_";

const CHIP =
  "font-mono text-[10px] font-normal tracking-[0.03em] text-muted-foreground";

const SOURCE_LABEL: Record<string, string> = {
  demo: "demo",
  live: "live",
};

function formatEvent(type: string, p: Record<string, unknown>): string | null {
  if (type === "progress") {
    const label = SOURCE_LABEL[String(p.source)];
    return `${String(p.message)}${label ? `  · ${label}` : ""}`;
  }
  if (type === "reaction") return `💭  "${String(p.text)}"`;
  if (type === "line")
    return `🎭  ${String(p.character)} (${String(p.emotion)}): "${String(p.text)}"`;
  if (type === "check") {
    const ok = p.emotion_agreement ? "✓" : "⚠";
    return `${ok}  ${String(p.line_id)} · directed ${String(p.directed_emotion)} / heard ${String(p.detected_emotion)} · ${String(p.wpm)} wpm`;
  }
  if (type === "report_row") {
    const status = String(p.status);
    const mark = status === "clean" ? "✓" : status === "flagged" ? "⚠" : "·";
    const findings = Array.isArray(p.findings) ? p.findings.map(String).join(" · ") : "";
    return `${mark}  ${String(p.category)}${findings ? ` · ${findings}` : ""}`;
  }
  return null;
}

const MAX_FEED = 200;
const TITLE_MAX = 60;

function suggestTitle(text: string): string {
  const first = (text.trim().split(". ")[0] ?? "").trim();
  const cut = first.length > TITLE_MAX ? first.slice(0, TITLE_MAX).replace(/\s\S*$/, "") : first;
  return cut.replace(/[\s,;:-]+$/, "") || "Untitled scene";
}

function useStage<T>(stage: StageName) {
  const [state, setState] = useState<StageState<T>>(initial<T>());
  const [jobId, setJobId] = useState<string | null>(null);
  const closer = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const storeKey = `studiocast:job:${stage}`;

  const attach = useCallback((id: string) => {
    closer.current = streamJob<T>(id, {
      onEvent: (type, payload) => {
        const line = formatEvent(type, payload);
        if (line)
          setState((s) => ({
            ...s,
            feed: [...s.feed, line].slice(-MAX_FEED),
          }));
      },
      onResult: (result) => setState((s) => ({ ...s, status: "done", result })),
      onError: (message) =>
        setState((s) => ({ ...s, status: "error", error: message })),
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    const saved = sessionStorage.getItem(storeKey);
    if (saved)
      getJob<T>(saved)
        .then((job) => {
          if (!mounted.current) return;
          if (job.status === "pending" || job.status === "running") {
            setJobId(saved);
            setState({ status: "running", feed: [], result: null, error: null });
            attach(saved);
          } else if (job.status === "done" && job.result) {
            setJobId(saved);
            setState({ status: "done", feed: [], result: job.result, error: null });
          } else {
            sessionStorage.removeItem(storeKey);
          }
        })
        .catch(() => sessionStorage.removeItem(storeKey));
    return () => {
      mounted.current = false;
      closer.current?.();
    };
  }, [attach, storeKey]);

  const run = useCallback(
    async (body: Record<string, unknown>) => {
      closer.current?.();
      setState({ status: "running", feed: [], result: null, error: null });
      try {
        const id = await startStage(stage, body);
        if (!mounted.current) return;
        setJobId(id);
        sessionStorage.setItem(storeKey, id);
        attach(id);
      } catch (e) {
        if (!mounted.current) return;
        setState((s) => ({
          ...s,
          status: "error",
          error: e instanceof Error ? e.message : "request failed",
        }));
      }
    },
    [attach, stage, storeKey],
  );

  const reset = useCallback(() => {
    closer.current?.();
    sessionStorage.removeItem(storeKey);
    setState(initial<T>());
    setJobId(null);
  }, [storeKey]);

  return { ...state, jobId, run, reset };
}

type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function recognizer(): (new () => Recognizer) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognizer;
    webkitSpeechRecognition?: new () => Recognizer;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}


export default function Console() {
  const router = useRouter();
  const [text, setText] = useState<string>("");
  const [label, setLabel] = useState<string>("");

  useEffect(() => {
    let alive = true;
    readSource().then((source) => {
      if (!alive) return;
      if (!source) {
        router.replace("/studio");
        return;
      }
      setText(source.text);
      setLabel(source.label);
    });
    return () => {
      alive = false;
    };
  }, [router]);

  const analyze = useStage<StoryHealthReport>("analyze");
  const direct = useStage<PerformanceScript>("direct");
  const qc = useStage<QCReport>("qc");
  const [chained, setChained] = useState(false);

  const live = useRef({ analyze, direct, qc, text });

  useEffect(() => {
    live.current = { analyze, direct, qc, text };
  });

  useEffect(() => {
    if (!chained) return;
    const { analyze: a, direct: d, qc: q, text: t } = live.current;
    if (a.status === "error" || d.status === "error" || q.status === "error") {
      setChained(false);
      return;
    }
    if (q.status === "done") {
      setChained(false);
      return;
    }
    if (a.status === "done" && d.status === "idle") d.run({ text: t });
    else if (d.status === "done" && q.status === "idle")
      q.run({ text: t, script_job_id: d.jobId, analysis_job_id: a.jobId });
  }, [chained, analyze.status, direct.status, qc.status]);

  const clearAll = useCallback(() => {
    setChained(false);
    live.current.analyze.reset();
    live.current.direct.reset();
    live.current.qc.reset();
  }, []);

  useEffect(() => {
    window.addEventListener(MODE_EVENT, clearAll);
    return () => window.removeEventListener(MODE_EVENT, clearAll);
  }, [clearAll]);

  const busy =
    analyze.status === "running" || direct.status === "running" || qc.status === "running";
  const anyResult = Boolean(analyze.result || direct.result || qc.result);

  const runAll = (fresh = false) => {
    analyze.reset();
    direct.reset();
    qc.reset();
    setChained(true);
    analyze.run({ text, fresh });
  };

  const dictated = useCallback((phrase: string) => {
    setText((current) => (current.trim() ? `${current.trimEnd()} ${phrase}` : phrase));
  }, []);

  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  const take = async (file: File | undefined | null) => {
    setDropError(null);
    if (!file) return;
    let chapter: { text: string; title: string };
    try {
      chapter = await readChapterFile(file);
    } catch (err) {
      setDropError(
        err instanceof ChapterFileError
          ? err.message
          : `${file.name} could not be read as a chapter.`,
      );
      return;
    }
    setText(chapter.text);
    setLabel(chapter.title);
    writeSource(chapter.text, chapter.title);
    clearAll();
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    await take(e.dataTransfer.files[0]);
  };

  const stages = consoleStages.map((s, i) => ({
    ...s,
    status: [analyze.status, direct.status, qc.status][i],
  }));

  return (
    <AppShell wide>
      <div className="sticky top-14 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3 sm:px-7">
          <div className="flex min-w-0 flex-col">
            <Link
              href="/studio"
              className="w-fit rounded-sm font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
            >
              &larr; change source
            </Link>
            <span className="truncate font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
              {label}
            </span>
          </div>

          <ol className="flex items-center gap-1 rounded-4xl border border-border p-1">
            {stages.map((s) => (
              <li
                key={s.step}
                className="flex items-center gap-2 rounded-4xl px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.13em] text-muted-foreground"
              >
                <StatusDot status={s.status} />
                <span className="tabular-nums">{s.step}</span>
                <span className="hidden sm:inline">{s.short}</span>
              </li>
            ))}
          </ol>

          <div className="ml-auto flex items-center gap-2">
            {anyResult && !busy && (
              <Button
                onClick={() => runAll(true)}
                variant="outline"
                size="sm"
                className="h-8 rounded-4xl px-3"
              >
                Fresh run
              </Button>
            )}
            <Button
              onClick={() => runAll(false)}
              disabled={busy || !text.trim()}
              size="sm"
              className="h-8 rounded-4xl px-3.5"
            >
              {busy ? "Running…" : anyResult ? "Run again" : "Run all three"}
            </Button>
          </div>
        </div>
      </div>

      <div className="grid w-full lg:grid-cols-[minmax(17rem,20rem)_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col gap-4 border-b border-border p-5 sm:px-7 lg:sticky lg:top-[6.75rem] lg:h-[calc(100dvh-6.75rem)] lg:overflow-y-auto lg:border-b-0">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex min-w-0 flex-col overflow-hidden rounded-lg border transition-colors ${
              dragging ? "border-foreground/40 bg-muted/60" : "border-border"
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
              <span className={EYEBROW}>script</span>
              <span className="flex items-center gap-2">
                <UploadButton onFile={take} />
                <Dictation onPhrase={dictated} />
              </span>
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={12}
              aria-label="Chapter text to analyze, direct, and quality-check"
              placeholder={`Paste a chapter, drop ${CHAPTER_ACCEPT_LABEL}, or dictate it.`}
              maxLength={50000}
              className="min-h-[13rem] w-full resize-y bg-transparent p-3.5 text-[0.875rem] leading-relaxed outline-none"
            />
            <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-3 py-1.5 font-mono text-[10px] tracking-[0.06em] tabular-nums text-muted-foreground">
              {dropError ? (
                <span className="text-destructive">{dropError}</span>
              ) : (
                <span>{text.trim() ? text.trim().split(/\s+/).length : 0} words</span>
              )}
              <span>{text.length} / 50000</span>
            </div>
          </div>

          <WritersRoom
            phases={[
              analyze.status,
              direct.status,
              qc.status,
              qc.status === "done" && qc.result?.producer ? "done" : qc.status === "running" ? "running" : "idle",
            ]}
          />
        </aside>

        <section className="min-w-0 border-border lg:border-x">
          <StagePanel
            step="01"
            title={consoleStages[0].title}
            state={analyze}
            onRun={(fresh) => analyze.run({ text, fresh })}
            runLabel="Read the story"
          >
            {analyze.result && <AnalyzeResult r={analyze.result} text={text} />}
          </StagePanel>

          <StagePanel
            step="02"
            title={consoleStages[1].title}
            state={direct}
            onRun={(fresh) => direct.run({ text, fresh })}
            runLabel="Direct it"
          >
            {direct.result && <DirectResult r={direct.result} />}
          </StagePanel>

          <StagePanel
            step="03"
            title={consoleStages[2].title}
            state={qc}
            onRun={(fresh) =>
              qc.run({
                text,
                script_job_id: direct.jobId,
                analysis_job_id: analyze.jobId,
                fresh,
              })
            }
            runLabel="Quality-check"
          >
            {qc.result && (
              <QCResult
                r={qc.result}
                text={text}
                suggestedName={label}
                jobs={{ qc: qc.jobId, script: direct.jobId }}
              />
            )}
          </StagePanel>
        </section>
      </div>
    </AppShell>
  );
}

function UploadButton({ onFile }: { onFile: (file: File | null) => void }) {
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={CHAPTER_ACCEPT}
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="cursor-pointer rounded-4xl border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
      >
        upload
      </button>
    </>
  );
}

const STATUS_TONE: Record<Status, string> = {
  idle: "bg-muted-foreground/35",
  running: "animate-pulse bg-foreground",
  done: "bg-foreground",
  error: "bg-destructive",
};

function StatusDot({ status }: { status: Status }) {
  return <span aria-hidden="true" className={`size-1.5 rounded-full ${STATUS_TONE[status]}`} />;
}

function Dictation({ onPhrase }: { onPhrase: (phrase: string) => void }) {
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rec = useRef<Recognizer | null>(null);

  useEffect(() => {
    return () => {
      try {
        rec.current?.stop();
      } catch {
        rec.current = null;
      }
    };
  }, []);

  const toggle = () => {
    setErr(null);
    if (listening) {
      rec.current?.stop();
      setListening(false);
      return;
    }
    if (!rec.current) {
      const Ctor = recognizer();
      if (!Ctor) {
        setErr("this browser has no speech recognition");
        return;
      }
      const r = new Ctor();
      r.lang = "en-US";
      r.continuous = true;
      r.interimResults = false;
      r.onresult = (e) => {
        let out = "";
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
          if (e.results[i].isFinal) out += e.results[i][0].transcript;
        }
        if (out.trim()) onPhrase(out.trim());
      };
      r.onend = () => setListening(false);
      r.onerror = (e) => {
        setErr(e.error === "not-allowed" ? "microphone blocked" : e.error);
        setListening(false);
      };
      rec.current = r;
    }
    try {
      rec.current.start();
      setListening(true);
    } catch {
      setErr("could not start the microphone");
    }
  };

  return (
    <span className="flex items-center gap-2">
      {err && <span className="font-mono text-[9px] tracking-[0.06em] text-destructive">{err}</span>}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={listening}
        className="flex cursor-pointer items-center gap-1.5 rounded-4xl border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
      >
        <span
          aria-hidden="true"
          className={`size-1.5 rounded-full ${
            listening ? "animate-pulse bg-foreground" : "bg-muted-foreground/45"
          }`}
        />
        {listening ? "listening" : "dictate"}
      </button>
    </span>
  );
}

function StagePanel<T>({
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
  onRun: (fresh: boolean) => void;
  runLabel: string;
  children: React.ReactNode;
}) {
  const running = state.status === "running";
  const done = state.status === "done";
  return (
    <section className="border-b border-border last:border-b-0">
      <header className="sticky top-[6.75rem] z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-border bg-background/85 px-5 py-3 backdrop-blur-md sm:px-7">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="font-mono text-[10px] font-medium tracking-[0.14em] tabular-nums text-muted-foreground">
            {step}
          </span>
          <h2 className="truncate font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
            {title}
          </h2>
          <StatusDot status={state.status} />
        </div>
        <Button
          onClick={() => onRun(done)}
          disabled={running}
          variant={done ? "outline" : "default"}
          size="sm"
          className="h-8 min-w-[8.5rem] rounded-4xl px-3.5"
        >
          {running ? "Running…" : done ? "Run again" : runLabel}
        </Button>
      </header>

      {state.feed.length > 0 && (
        <details open={running} className="border-b border-panel-rule/60 bg-panel">
          <summary className="cursor-pointer px-5 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-panel-dim">
            {running ? "running" : `log · ${state.feed.length} events`}
          </summary>
          <ConsoleLog lines={state.feed} />
        </details>
      )}

      {state.error && (
        <p className="border-b border-border bg-destructive/5 px-5 py-3 font-mono text-[11px] tracking-[0.02em] text-destructive">
          Error: {state.error}
        </p>
      )}

      {children && <div className="px-5 py-5 text-sm sm:px-7">{children}</div>}
    </section>
  );
}

function ConsoleLog({ lines }: { lines: string[] }) {
  const tail = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    tail.current?.scrollIntoView({ block: "nearest" });
  }, [lines.length]);

  return (
    <ol className="max-h-60 overflow-y-auto px-5 pb-3.5">
      {lines.map((line, i) => (
        <li
          key={i}
          ref={i === lines.length - 1 ? tail : null}
          className={`cue-in whitespace-pre-wrap break-words font-mono text-[11px] leading-[1.7] tracking-[0.02em] ${
            i === lines.length - 1 ? "text-panel-ink" : "text-panel-dim"
          }`}
        >
          {line}
        </li>
      ))}
    </ol>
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
        {r.cliffhanger.citations.length > 0 && (
          <p className={`pt-0.5 ${CHIP}`}>grounded in {r.cliffhanger.citations.join(" · ")}</p>
        )}
      </div>

      {r.confusion_hotspots.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span className={EYEBROW}>confusion hotspots</span>
          <ul className="flex flex-col gap-2">
            {r.confusion_hotspots.map((h, i) => (
              <li key={i} className="flex items-start gap-3">
                <Badge
                  variant="outline"
                  className={`mt-px h-5 shrink-0 px-2 ${CHIP} ${
                    h.severity === "high" ? "border-held/45 text-held" : ""
                  }`}
                >
                  {h.severity}
                </Badge>
                <span className="min-w-0 leading-relaxed text-muted-foreground">
                  <span className="text-foreground">{h.location}</span>: {h.issue}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.beats.length > 0 && <Beats beats={r.beats} />}
      <ArcViz beats={r.beats} arcName={r.arc_name} consistency={r.consistency} />
      <HookMeter score={r.hook_score_0_100} />
      {r.foreshadowing.length > 0 && <Foreshadowing pairs={r.foreshadowing} />}
      {r.plan && <RunPlan plan={r.plan} />}
      {r.audience && <AudiencePanelView panel={r.audience} />}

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
          <span className={EYEBROW}>
            {rewrite.target}
            {rewrite.source ? ` · ${SOURCE_LABEL[rewrite.source] ?? rewrite.source}` : ""}
          </span>
          <p className="font-display text-[1.0625rem] leading-snug">
            &ldquo;{rewrite.rewrite}&rdquo;
          </p>
          <p className={NOTE}>{rewrite.rationale}</p>
        </div>
      )}
    </div>
  );
}

function Beats({ beats }: { beats: StoryHealthReport["beats"] }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className={EYEBROW}>the chapter in beats</span>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {beats.map((b) => (
          <li key={b.index} className="flex items-baseline gap-3 px-3.5 py-2.5">
            <span className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
              {String(b.index + 1).padStart(2, "0")}
            </span>
            <span className="min-w-0 flex-1 text-[0.8125rem] leading-relaxed">{b.summary}</span>
            <span
              title="tension"
              className="flex shrink-0 items-center gap-[2px]"
              aria-label={`tension ${Math.round(b.tension * 100)} of 100`}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={`h-3 w-[3px] rounded-full ${
                    b.tension * 5 > i ? "bg-held" : "bg-muted"
                  }`}
                />
              ))}
            </span>
          </li>
        ))}
      </ol>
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
      <p className={NOTE}>Setups that pay off later, and the threads left open.</p>
    </div>
  );
}

function HookMeter({ score }: { score: number }) {
  const band =
    cliffhangerBands.bands.find((b) => score >= b.range[0] && score <= b.range[1]) ??
    cliffhangerBands.bands[0];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className={EYEBROW}>second-episode hook · diagnostic</span>
        <span className={`${READOUT} text-foreground`}>{band.label}</span>
      </div>
      <div className="flex gap-1">
        {cliffhangerBands.bands.map((b) => (
          <span
            key={b.label}
            className={`h-1.5 flex-1 rounded-full ${
              b.label === band.label ? "bg-foreground" : "bg-muted"
            }`}
          />
        ))}
      </div>
      <p className={NOTE}>
        How hard the opening pulls into the next episode, as a relative band. A diagnostic, never a
        prediction of how many listeners continue.
      </p>
    </div>
  );
}

function DirectResult({ r }: { r: PerformanceScript }) {
  const [locked, setLocked] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    let alive = true;
    lockedVoices()
      .then((v) => alive && setLocked(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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
                <span className={`${READOUT} text-muted-foreground`}>
                  {c.voice_id.startsWith(PLACEHOLDER_VOICE)
                    ? "not cast yet"
                    : c.voice_id}
                </span>
              </div>
              {c.casting_rationale && <p className={NOTE}>{c.casting_rationale}</p>}
              {c.voice_id.startsWith(PLACEHOLDER_VOICE) && (
                <p className={CHIP}>
                  a real voice is chosen from the account catalogue on the first live render
                </p>
              )}
              {locked?.[c.name] === c.voice_id && (
                <p className={CHIP}>locked to this project, so later chapters reuse it</p>
              )}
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

function QCResult({
  r,
  text,
  suggestedName,
  jobs,
}: {
  r: QCReport;
  text: string;
  suggestedName: string;
  jobs: { qc: string | null; script: string | null };
}) {
  const [report, setReport] = useState(r);
  const [prev, setPrev] = useState(r);
  if (r !== prev) {
    setPrev(r);
    setReport(r);
  }

  const suggested = suggestedName.trim() || suggestTitle(text);
  const [name, setName] = useState(suggested);
  const [shareId, setShareId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubErr, setPubErr] = useState<string | null>(null);

  const hold = report.summary.verdict === "hold";
  const measuredLufs = typeof report.lufs === "number" ? report.lufs : null;
  const broadcastReady = measuredLufs !== null && Math.abs(measuredLufs - -16) <= 1;

  const publish = async () => {
    setPubBusy(true);
    setPubErr(null);
    try {
      const { short_id } = await publishScene(
        text,
        "demo",
        (await getToken()) ?? undefined,
        jobs,
        name,
      );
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
            : `${measuredLufs} LUFS${broadcastReady ? " · broadcast-ready ✓" : " · under the -16 target"}`}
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

      {report.report_card && report.report_card.length > 0 && (
        <ReportCard rows={report.report_card} />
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
                {v.pair} ·{" "}
                {v.f0_separation_hz !== null
                  ? `${v.f0_separation_hz} Hz apart`
                  : "separation not measured"}{" "}
                · {v.distinct ? "distinct ✓" : "too similar"}
              </Badge>
            ))}
          </div>
          <p className={NOTE}>Mean pitch per speaker, read off the render.</p>
        </div>
      )}

      {report.render && report.timeline.length > 0 && (
        <QCPlayer
          report={report}
          text={text}
          jobs={jobs}
          onRegenerated={setReport}
        />
      )}
      {report.ab_demo && <ABMoment report={report} />}
      <Stage3Signals report={report} />

      <div className="flex flex-col gap-3 border-t border-border pt-5">
        {!shareId && (
          <label className="flex flex-col gap-1.5">
            <span className={EYEBROW}>name this scene</span>
            <span className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={200}
                placeholder={suggested}
                aria-label="Name for the published scene"
                className="min-w-0 flex-1 rounded-lg border border-border bg-card px-3.5 py-2 text-sm transition-colors hover:border-foreground/25 sm:max-w-md"
              />
              {name.trim() !== suggested && (
                <Button
                  onClick={() => setName(suggested)}
                  variant="ghost"
                  size="sm"
                  className="h-8 shrink-0 rounded-full px-3"
                >
                  Use the suggestion
                </Button>
              )}
            </span>
            <span className={NOTE}>
              This is the title a listener sees on the share page and the cover. Leave it as it is to
              keep the suggested name.
            </span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Button
            onClick={publish}
            disabled={pubBusy}
            variant={hold ? "outline" : "default"}
            size="lg"
            className="h-9 rounded-full px-4"
          >
            {pubBusy
              ? "Publishing…"
              : hold
                ? "Publish anyway, hold and all"
                : "Publish and get a share link"}
          </Button>
          {hold && (
            <span className={NOTE}>
              The verdict travels with the scene, so a listener sees the hold too.
            </span>
          )}
          {pubErr && <span className="font-mono text-[11px] text-destructive">{pubErr}</span>}
        </div>

        {shareId && (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${API_BASE}/shares/${shareId}/cover.svg`}
              alt="Generated cover for this scene"
              className="w-full shrink-0 rounded-lg ring-1 ring-border sm:w-56"
            />
            <div className="flex min-w-0 flex-col gap-2">
              <span className={EYEBROW}>published as &ldquo;{name.trim() || suggested}&rdquo;</span>
              <a
                href={`/scene/${shareId}`}
                target="_blank"
                rel="noreferrer"
                className="truncate rounded-sm font-mono text-[11px] tracking-[0.03em] underline underline-offset-4"
              >
                /scene/{shareId} &rarr;
              </a>
              <Link
                href="/dashboard/scenes"
                className="rounded-sm font-mono text-[10px] tracking-[0.03em] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                every scene on your account &rarr;
              </Link>
              <span className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(`${window.location.origin}/scene/${shareId}`)
                      .then(() => setCopied(true))
                  }
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full px-3"
                >
                  {copied ? "Link copied" : "Copy link"}
                </Button>
                <Button asChild variant="outline" size="sm" className="h-8 rounded-full px-3">
                  <a href={`${API_BASE}/export/${shareId}`}>Download the mp3</a>
                </Button>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const REPORT_MARK: Record<ReportCardRow["status"], { glyph: string; tone: string }> = {
  clean: { glyph: "✓", tone: "text-agreed" },
  flagged: { glyph: "⚠", tone: "text-held" },
  not_measured: { glyph: "·", tone: "text-muted-foreground" },
};

function ReportCard({ rows }: { rows: ReportCardRow[] }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className={EYEBROW}>chapter report card</span>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {rows.map((row) => {
          const mark = REPORT_MARK[row.status];
          return (
            <div key={row.category} className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:gap-3">
              <div className="flex shrink-0 items-baseline gap-2 sm:w-40">
                <span className={`${mark.tone} w-3 text-center font-mono text-[11px]`} aria-hidden="true">
                  {mark.glyph}
                </span>
                <span className="text-[0.8125rem] font-medium">{row.category}</span>
              </div>
              <div className="flex min-w-0 flex-col gap-1 pl-5 sm:pl-0">
                {row.findings.map((finding, i) => (
                  <p key={i} className={`${READOUT} break-words text-muted-foreground`}>
                    {finding}
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className={NOTE}>
        Every row is read off this render. Nothing measured says so rather than saying clean.
      </p>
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
        {verdict.basis === "model" ? "model" : "policy"} · reads measurements, not audio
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
    <details className="border-t border-border pt-5">
      <summary className={`cursor-pointer ${EYEBROW} transition-colors hover:text-foreground`}>
        cues, casting and pronunciation
      </summary>
      <div className="flex flex-col gap-6 pt-5">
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
          <p className={NOTE}>Every speaking character cast to exactly one voice.</p>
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
        </div>
      )}
      </div>
    </details>
  );
}
