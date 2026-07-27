import { cache } from "react";
import type { Scene } from "@/lib/types";

export const SSR_BASE =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8000";
export const PUBLIC_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
export const SITE_BASE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export type SceneResult =
  | { status: "ok"; scene: Scene }
  | { status: "notfound" }
  | { status: "error" };

export const getScene = cache(async (id: string): Promise<SceneResult> => {
  let res: Response;
  try {
    res = await fetch(`${SSR_BASE}/shares/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { status: "error" };
  }
  if (res.status === 404) return { status: "notfound" };
  if (!res.ok) return { status: "error" };
  return { status: "ok", scene: (await res.json()) as Scene };
});

export function coverPath(shortId: string): string {
  return `/scene/${encodeURIComponent(shortId)}/opengraph-image`;
}
