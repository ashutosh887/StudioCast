import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Scene } from "@/lib/types";

export const dynamic = "force-dynamic";

const SSR_BASE =
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
const PUBLIC_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function getScenes(): Promise<Scene[] | null> {
  try {
    const res = await fetch(`${SSR_BASE}/explore?limit=24`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as Scene[];
  } catch {
    return null;
  }
}

function coverFor(scene: Scene): string {
  return scene.cover_url ?? `${PUBLIC_BASE}/shares/${scene.short_id}/cover.svg`;
}

export default async function ExplorePage() {
  const scenes = await getScenes();

  return (
    <main className="w-full pb-24">
      <section className="border-b border-border">
        <header className="page-shell flex flex-col items-start gap-5 py-12 sm:py-16">
          <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            published scenes
          </p>
          <h1 className="max-w-[28ch] font-display text-[2.125rem] font-semibold leading-[1] tracking-[-0.035em] sm:text-[2.75rem]">
            Every one of these was checked before you hear it<span className="text-held">.</span>
          </h1>
          <p className="max-w-xl leading-relaxed text-muted-foreground">
            Scenes directed, performed, and quality-checked with StudioCast. No account needed.
            Press play.
          </p>
        </header>
      </section>

      {scenes === null ? (
        <p className="page-shell pt-12 text-muted-foreground">
          Couldn&apos;t reach the studio right now. Try again in a moment.
        </p>
      ) : scenes.length === 0 ? (
        <p className="page-shell pt-12 text-muted-foreground">
          Nothing published yet.{" "}
          <Link href="/studio" className="rounded-sm underline underline-offset-4">
            Direct the first scene &rarr;
          </Link>
        </p>
      ) : (
        <ul className="page-shell grid grid-cols-1 gap-5 pt-10 sm:grid-cols-2 sm:pt-12 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {scenes.map((scene) => (
            <li key={scene.short_id}>
              <Link href={`/scene/${scene.short_id}`} prefetch={false} className="group block rounded-xl">
                <Card className="gap-0 py-0 transition-shadow group-hover:shadow-lg group-hover:shadow-black/10 dark:group-hover:shadow-black/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={coverFor(scene)}
                    alt=""
                    className="aspect-[1200/630] w-full bg-muted object-cover"
                  />
                  <div className="flex flex-col gap-2 px-4 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate font-display text-[1.0625rem] font-medium tracking-[-0.015em]">
                        {scene.title}
                      </h2>
                      <Badge
                        variant="outline"
                        className={`shrink-0 font-mono text-[9px] font-normal uppercase tracking-[0.14em] ${
                          scene.verdict === "publish"
                            ? "border-agreed/40 text-agreed"
                            : "border-held/45 text-held"
                        }`}
                      >
                        {scene.verdict}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
                      {scene.characters.join(", ")}
                      {scene.duration_s ? ` · ${scene.duration_s}s` : ""} · {scene.view_count}{" "}
                      listens
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
