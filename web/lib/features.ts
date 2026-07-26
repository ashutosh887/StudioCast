import type { FeatureSpec } from "./types";

const SSR_BASE =
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export async function getFeatures(): Promise<FeatureSpec | null> {
  try {
    const res = await fetch(`${SSR_BASE}/features`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as FeatureSpec;
  } catch {
    return null;
  }
}
