/**
 * Server-side proxy to the API hosted on Databricks Apps.
 *
 * Databricks Apps cannot be made public: anonymous access and bypassing SSO are not supported, so
 * a browser calling the App directly is redirected to the workspace OIDC endpoint and every fetch
 * and SSE stream fails. This route is the only thing that talks to the App, authenticating as the
 * studiocast-ci service principal via OAuth client credentials, so the public site stays public
 * while the backend stays inside the workspace.
 *
 * Streaming matters: the QC stages are consumed as SSE, so the upstream body is passed straight
 * through rather than awaited, and the response is marked no-transform so no proxy buffers it.
 */

const APP_URL = process.env.DATABRICKS_APP_URL;
const HOST = process.env.DATABRICKS_HOST;
const CLIENT_ID = process.env.DATABRICKS_CLIENT_ID;
const CLIENT_SECRET = process.env.DATABRICKS_CLIENT_SECRET;

const SKEW_MS = 60_000;

let cached: { token: string; expiresAt: number } | null = null;

async function token(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + SKEW_MS) return cached.token;
  if (!HOST || !CLIENT_ID || !CLIENT_SECRET) {
    throw new Error(
      "proxy is not configured: DATABRICKS_HOST, DATABRICKS_CLIENT_ID and DATABRICKS_CLIENT_SECRET are required",
    );
  }
  const res = await fetch(`${HOST.replace(/\/$/, "")}/oidc/v1/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=all-apis",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`token request failed with ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in?: number };
  cached = {
    token: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return cached.token;
}

async function proxy(req: Request, path: string[]): Promise<Response> {
  if (!APP_URL) {
    return Response.json({ detail: "DATABRICKS_APP_URL is not set" }, { status: 503 });
  }
  const url = new URL(req.url);
  const target = `${APP_URL.replace(/\/$/, "")}/${path.join("/")}${url.search}`;

  let bearer: string;
  try {
    bearer = await token();
  } catch (e) {
    return Response.json(
      { detail: e instanceof Error ? e.message : "could not authenticate to the workspace" },
      { status: 502 },
    );
  }

  const headers = new Headers();
  headers.set("authorization", `Bearer ${bearer}`);
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) headers.set("accept", accept);
  const range = req.headers.get("range");
  if (range) headers.set("range", range);
  const adminKey = req.headers.get("x-admin-key");
  if (adminKey) headers.set("x-admin-key", adminKey);
  const caller = req.headers.get("authorization") ?? req.headers.get("x-studiocast-token");
  if (caller) headers.set("x-studiocast-token", caller);

  const upstream = await fetch(target, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.text(),
    redirect: "manual",
    cache: "no-store",
  });

  const out = new Headers();
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control"]) {
    const v = upstream.headers.get(key);
    if (v) out.set(key, v);
  }
  if ((upstream.headers.get("content-type") ?? "").includes("text/event-stream")) {
    out.set("cache-control", "no-cache, no-transform");
    out.set("connection", "keep-alive");
  }

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}

export async function POST(req: Request, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}

export async function PATCH(req: Request, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
