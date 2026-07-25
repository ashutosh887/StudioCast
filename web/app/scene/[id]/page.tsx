import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { brand, share } from "@/content/copy";
import type { Scene } from "@/lib/types";
import ScenePlayer from "./ScenePlayer";

const SSR_BASE =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8000";
const PUBLIC_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
// The player card embeds this page, so it is the site origin and not the API base.
const SITE_BASE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

type SceneResult =
  | { status: "ok"; scene: Scene }
  | { status: "notfound" }
  | { status: "error" };

// cache() dedupes generateMetadata and the page, so a load counts exactly one view.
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
          // card:"player" degrades to a plain summary without the iframe url itself.
          "twitter:player": `${SITE_BASE}/scene/${scene.short_id}`,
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
    throw new Error("scene temporarily unavailable");
  }
  const scene = result.scene;

  const audioUrl = scene.render_url ?? (scene.render ? `${PUBLIC_BASE}/renders/${scene.render}` : null);
  const coverUrl = scene.cover_url ?? (scene.cover ? `${PUBLIC_BASE}${scene.cover}` : null);

  return (
    <main className="page-shell flex flex-1 flex-col justify-center gap-8 py-16">
      <figure className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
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
        <div className="flex flex-col gap-6 px-5 py-6 sm:px-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[1.5rem] font-semibold leading-tight tracking-[-0.025em] text-panel-ink">
              {scene.title}
            </h1>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-panel-dim">
              {scene.characters.join(" · ")}
            </p>
          </div>

          {audioUrl ? (
            <ScenePlayer audioUrl={audioUrl} />
          ) : (
            <p className="font-mono text-[11px] tracking-[0.03em] text-panel-dim">
              Render not available.
            </p>
          )}

          <p className="text-[0.8125rem] leading-relaxed text-panel-dim">
            {share.listenerNote}
          </p>

          <figcaption className="flex flex-wrap items-center justify-between gap-3 border-t border-panel-rule pt-5">
            <Badge
              variant="outline"
              className="border-panel-rule font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-panel-dim"
            >
              {share.badge}
            </Badge>
            <span className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-9 rounded-full border-panel-rule px-4 text-panel-ink hover:bg-panel-ink/10"
              >
                <a href={`${PUBLIC_BASE}/export/${scene.short_id}`} download>
                  {share.downloadCta}
                </a>
              </Button>
              <Button asChild size="lg" className="h-9 rounded-full px-4">
                <a href="/studio">{share.remixCta}</a>
              </Button>
            </span>
          </figcaption>
        </div>
      </figure>

      <p className="mx-auto w-full max-w-2xl text-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        {brand.taglineShort}
      </p>
    </main>
  );
}
