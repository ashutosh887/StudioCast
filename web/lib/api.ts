import type { Chapter, ChapterRow, RewriteResult, Series, SeriesDetail } from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

const TIMEOUT_MS = 15000;

async function postJSON<T>(path: string, body: unknown, bearer?: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

async function putJSON<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

async function getJSON<T>(path: string, bearer?: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

export function createSeries(title: string, genre: string, bearer?: string): Promise<Series> {
  return postJSON<Series>("/series", { title, genre }, bearer);
}

export function chapterListing(bearer?: string): Promise<ChapterRow[]> {
  return getJSON<ChapterRow[]>("/chapters", bearer);
}

export function getSeriesDetail(seriesId: string): Promise<SeriesDetail> {
  return getJSON<SeriesDetail>(`/series/${seriesId}`);
}

export function saveChapter(
  seriesId: string,
  patch: {
    id?: string;
    title?: string;
    source_text?: string;
    chapter_index?: number;
    status?: Chapter["status"];
  },
): Promise<Chapter> {
  return putJSON<Chapter>(`/series/${seriesId}/chapters`, patch);
}

export type StageName = "analyze" | "direct" | "qc";

export async function startStage(
  stage: StageName,
  body: Record<string, unknown>,
): Promise<string> {
  const { job_id } = await postJSON<{ job_id: string }>(`/${stage}`, body);
  return job_id;
}

export function rewriteBeat(text: string): Promise<RewriteResult> {
  return postJSON<RewriteResult>("/rewrite", { text });
}

export function regenerateLine<T>(
  text: string,
  lineId: string,
  jobs: { qc?: string | null; script?: string | null } = {},
): Promise<T> {
  return postJSON<T>("/regenerate", {
    text,
    line_id: lineId,
    qc_job_id: jobs.qc ?? null,
    script_job_id: jobs.script ?? null,
  });
}

export function publishScene(
  text: string,
  projectId = "demo",
  bearer?: string,
  jobs: { qc?: string | null; script?: string | null } = {},
  title?: string,
): Promise<{ short_id: string }> {
  return postJSON<{ short_id: string }>(
    "/publish",
    {
      text,
      project_id: projectId,
      title: title?.trim() || null,
      qc_job_id: jobs.qc ?? null,
      script_job_id: jobs.script ?? null,
    },
    bearer,
  );
}

export interface MetricsSummary {
  total_events: number;
  by_action: Record<string, number>;
  by_check: Record<string, number>;
  emotion_agreement_rate: number | null;
  regenerated: number;
}

export function metricsSummary(): Promise<MetricsSummary> {
  return getJSON<MetricsSummary>("/metrics/summary");
}

export function metricsExport(): Promise<{ rows: number; path: string }> {
  return postJSON<{ rows: number; path: string }>("/metrics/export", {});
}

export interface EvalBlock {
  n: number;
  accuracy: number;
  cohen_kappa: number;
  macro_f1: number;
  classes: string[];
  confusion: number[][];
  caveat: string;
  valence_spearman?: number;
}

export interface EvalReport {
  dataset_version: number;
  note: string;
  emotion: EvalBlock;
  arc: EvalBlock;
}

export function evalsReport(): Promise<EvalReport> {
  return getJSON<EvalReport>("/evals/report");
}

export interface JobSnapshot<T> {
  status: "pending" | "running" | "done" | "error";
  result: T | null;
  error: string | null;
}

export function getJob<T>(jobId: string): Promise<JobSnapshot<T>> {
  return getJSON<JobSnapshot<T>>(`/jobs/${jobId}`);
}

export interface StreamHandlers<T> {
  onEvent: (type: string, payload: Record<string, unknown>) => void;
  onResult: (result: T) => void;
  onError: (message: string) => void;
}

const EVENT_TYPES = ["progress", "reaction", "line", "check", "plan", "audience", "report_row",
  "producer", "result", "error"];

export function streamJob<T>(
  jobId: string,
  handlers: StreamHandlers<T>,
): () => void {
  const es = new EventSource(`${API_BASE}/jobs/${jobId}/stream`);
  let settled = false;

  const finish = () => {
    settled = true;
    es.close();
  };

  for (const type of EVENT_TYPES) {
    es.addEventListener(type, (e) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse((e as MessageEvent).data);
      } catch {
        handlers.onError("malformed event from server");
        finish();
        return;
      }
      if (type === "result") {
        handlers.onResult(payload as T);
        finish();
      } else if (type === "error") {
        handlers.onError(String(payload.message ?? "stream error"));
        finish();
      } else {
        handlers.onEvent(type, payload);
      }
    });
  }

  es.onerror = () => {
    if (settled) return;
    handlers.onError("lost connection to the server");
    finish();
  };

  return finish;
}

export function recordFlagFeedback(
  text: string,
  lineId: string,
  action: "accepted_flag" | "rejected_flag",
  qcJobId?: string | null,
): Promise<{ recorded: string; line_id: string }> {
  return postJSON("/qc/feedback", {
    text,
    line_id: lineId,
    action,
    qc_job_id: qcJobId ?? null,
  });
}

export type Mode = "demo" | "live";

export interface Health {
  status: string;
  mode: Mode;
  db_backend: string;
}

export function health(): Promise<Health> {
  return getJSON<Health>("/health");
}

export function lockedVoices(projectId = "demo"): Promise<Record<string, string>> {
  return getJSON<Record<string, string>>(
    `/voices?project_id=${encodeURIComponent(projectId)}`,
  );
}

export interface DemoScene {
  label: string;
  note: string;
  text: string;
}

export function demoScenes(): Promise<DemoScene[]> {
  return getJSON<DemoScene[]>("/scenes");
}

export interface RunMode {
  mode: Mode;
  reason: string;
  live_available: boolean;
}

const MODE_ROUTE = "/api/mode";

async function mode<T>(init?: RequestInit): Promise<T> {
  const res = await fetch(MODE_ROUTE, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      (body as { detail?: string } | null)?.detail || `the run mode could not be read (${res.status})`,
    );
  }
  return body as T;
}

export function getMode(): Promise<RunMode> {
  return mode<RunMode>({ cache: "no-store" });
}

export function setRunMode(next: Mode): Promise<RunMode> {
  return mode<RunMode>({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: next, reason: "", live_available: true }),
  });
}
