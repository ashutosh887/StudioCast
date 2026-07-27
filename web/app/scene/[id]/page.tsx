import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ScenePlayer from "./ScenePlayer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { brand, share } from "@/content/copy";
import { PUBLIC_BASE, SITE_BASE, coverPath, getScene } from "./scene";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const result = await getScene(id);
  if (result.status !== "ok") return { title: brand.title };
  const scene = result.scene;

  const audioUrl = scene.render_url ?? (scene.render ? `${PUBLIC_BASE}/renders/${scene.render}` : undefined);

  return {
    title: share.ogTitle(scene.title),
    description: share.ogDescription,
    openGraph: {
      title: share.ogTitle(scene.title),
      description: share.ogDescription,
      type: "music.song",
      audio: audioUrl ? [{ url: audioUrl, type: "audio/wav" }] : [],
    },
    twitter: {
      card: "player",
      title: share.ogTitle(scene.title),
      description: share.ogDescription,
    },
    other: audioUrl
      ? {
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

  return (
    <main className="page-shell flex flex-1 flex-col justify-center gap-8 py-16">
      <figure className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-panel ring-1 ring-panel-rule shadow-2xl shadow-black/25 dark:shadow-black/60">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coverPath(scene.short_id)}
          alt={scene.title}
          width={1200}
          height={630}
          className="aspect-[1200/630] w-full bg-muted object-cover"
        />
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
