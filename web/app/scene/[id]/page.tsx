import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brand, share } from "@/content/copy";
import type { Scene } from "@/lib/types";
import ScenePlayer from "./ScenePlayer";

// SSR fetches the API server-to-server; the browser loads audio/cover from the
// public URL. In prod set API_INTERNAL_URL to the backend's internal address.
const SSR_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:8000";
const PUBLIC_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

type SceneResult =
  | { status: "ok"; scene: Scene }
  | { status: "notfound" }
  | { status: "error" };

// cache() dedupes across generateMetadata + the page in one request, so a
// scene view is fetched (and view-counted) exactly once per page load.
const getScene = cache(async (id: string): Promise<SceneResult> => {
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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const result = await getScene(id);
  if (result.status !== "ok") return { title: brand.title };
  const scene = result.scene;

  const coverUrl = scene.cover_url ?? (scene.cover ? `${PUBLIC_BASE}${scene.cover}` : undefined);
  const audioUrl = scene.render_url ?? (scene.render ? `${PUBLIC_BASE}/renders/${scene.render}` : undefined);

  return {
    title: share.ogTitle(scene.title),
    description: share.ogDescription,
    openGraph: {
      title: share.ogTitle(scene.title),
      description: share.ogDescription,
      type: "music.song",
      images: coverUrl ? [{ url: coverUrl, width: 1200, height: 630 }] : [],
      audio: audioUrl ? [{ url: audioUrl, type: "audio/wav" }] : [],
    },
    twitter: {
      card: "player",
      title: share.ogTitle(scene.title),
      description: share.ogDescription,
      images: coverUrl ? [coverUrl] : [],
    },
    other: audioUrl
      ? {
          "twitter:player:stream": audioUrl,
          "twitter:player:width": "480",
          "twitter:player:height": "120",
        }
      : {},
  };
}

export default async function ScenePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await getScene(id);
  if (result.status === "notfound") notFound();
  if (result.status === "error") {
    // Transient upstream failure — surface a 5xx (retryable), never a cached 404.
    throw new Error("scene temporarily unavailable");
  }
  const scene = result.scene;

  const audioUrl = scene.render_url ?? (scene.render ? `${PUBLIC_BASE}/renders/${scene.render}` : null);
  const coverUrl = scene.cover_url ?? (scene.cover ? `${PUBLIC_BASE}${scene.cover}` : null);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-8 px-6 py-16">
      <div className="overflow-hidden rounded-2xl bg-zinc-950 text-zinc-100 shadow-xl">
        {coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt={scene.title}
            width={1200}
            height={630}
            className="aspect-[1200/630] w-full object-cover"
          />
        )}
        <div className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold">{scene.title}</h1>
            <p className="text-sm text-zinc-400">
              {scene.characters.join(" · ")}
            </p>
          </div>

          {audioUrl ? (
            <ScenePlayer audioUrl={audioUrl} />
          ) : (
            <p className="text-sm text-zinc-500">Render not available.</p>
          )}

          <p className="text-xs text-zinc-500">{share.listenerNote}</p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
            <span className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300">
              {share.badge}
            </span>
            <a
              href="/studio"
              className="rounded-full bg-white px-4 py-1.5 text-xs font-medium text-black"
            >
              {share.remixCta}
            </a>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-zinc-400">{brand.taglineShort}</p>
    </main>
  );
}
