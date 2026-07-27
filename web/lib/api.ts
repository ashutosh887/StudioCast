import type { RewriteResult } from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

const TIMEOUT_MS = 15000;
/** A live regenerate re-renders the whole scene through speech and measures it again. Minutes, not seconds. */
const RENDER_TIMEOUT_MS = 600000;
/** One live model call, plus the mix and upload publish does. */
const CALL_TIMEOUT_MS = 120000;

/** What the API said went wrong, so live failures read as themselves rather than as a status code. */
async function detail(res: Response, path: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail) return body.detail;
  } catch {
    /* not JSON */
  }
  return `${path} failed with ${res.status}`;
}

function reachError(err: unknown, path: string, timeoutMs: number): Error {
  const timedOut = err instanceof DOMException && err.name === "TimeoutError";
  return new Error(
    timedOut
      ? `${path} was still running after ${Math.round(timeoutMs / 1000)}s, so the wait was given up`
      : `${path} could not be reached`,
  );
}

async function postJSON<T>(
  path: string,
  body: unknown,
  bearer?: string,
  timeoutMs: number = TIMEOUT_MS,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw reachError(err, path, timeoutMs);
  }
  if (!res.ok) throw new Error(await detail(res, path));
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

export type StageName = "analyze" | "direct" | "qc";

export async function startStage(
  stage: StageName,
  body: Record<string, unknown>,
): Promise<string> {
  const { job_id } = await postJSON<{ job_id: string }>(`/${stage}`, body);
  return job_id;
}

export function rewriteBeat(text: string): Promise<RewriteResult> {
  return postJSON<RewriteResult>("/rewrite", { text }, undefined, CALL_TIMEOUT_MS);
}

export function regenerateLine<T>(
  text: string,
  lineId: string,
  jobs: { qc?: string | null; script?: string | null } = {},
): Promise<T> {
  return postJSON<T>(
    "/regenerate",
    {
      text,
      line_id: lineId,
      qc_job_id: jobs.qc ?? null,
      script_job_id: jobs.script ?? null,
    },
    undefined,
    RENDER_TIMEOUT_MS,
  );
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
    CALL_TIMEOUT_MS,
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
