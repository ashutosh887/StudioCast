import { auth } from "@clerk/nextjs/server";

const CONFIGURED =
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

function upstream(req: Request): string {
  const base = CONFIGURED.replace(/\/$/, "");
  return base.startsWith("/") ? `${new URL(req.url).origin}${base}/mode` : `${base}/mode`;
}

function key(): Record<string, string> {
  const admin = process.env.ADMIN_KEY;
  return admin ? { "x-admin-key": admin } : {};
}

async function relay(res: Response): Promise<Response> {
  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") ?? "application/json" },
  });
}

export async function GET(req: Request) {
  try {
    return relay(await fetch(upstream(req), { cache: "no-store", signal: AbortSignal.timeout(8000) }));
  } catch {
    return Response.json({ detail: "the studio could not be reached" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  if (process.env.ADMIN_KEY) {
    const { userId } = await auth();
    if (!userId) {
      return Response.json({ detail: "sign in to change the run mode" }, { status: 401 });
    }
  }
  try {
    return relay(
      await fetch(upstream(req), {
        method: "POST",
        headers: { "content-type": "application/json", ...key() },
        body: await req.text(),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }),
    );
  } catch {
    return Response.json({ detail: "the studio could not be reached" }, { status: 502 });
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
