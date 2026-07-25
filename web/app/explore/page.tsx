import Link from "next/link";
import type { Scene } from "@/lib/types";

export const dynamic = "force-dynamic";

const SSR_BASE =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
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
    <main className="mx-auto w-full max-w-5xl px-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Explore</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Scenes directed, performed, and quality-checked with StudioCast. No account needed — press play.
      </p>

      {scenes === null ? (
        <p className="mt-10 text-sm text-zinc-500">
          Couldn&apos;t reach the studio right now. Try again in a moment.
        </p>
      ) : scenes.length === 0 ? (
        <p className="mt-10 text-sm text-zinc-500">
          Nothing published yet.{" "}
          <Link href="/studio" className="underline">
            Direct the first scene →
          </Link>
        </p>
      ) : (
        <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {scenes.map((scene) => (
            <li key={scene.short_id}>
              <Link
                href={`/scene/${scene.short_id}`}
                className="group block overflow-hidden rounded-xl border border-zinc-200 transition-shadow hover:shadow-lg dark:border-zinc-800"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverFor(scene)}
                  alt=""
                  className="aspect-[1200/630] w-full bg-zinc-100 object-cover dark:bg-zinc-900"
                />
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate font-medium">{scene.title}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                        scene.verdict === "publish"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                      }`}
                    >
                      {scene.verdict}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm text-zinc-500">
                    {scene.characters.join(", ")}
                    {scene.duration_s ? ` · ${scene.duration_s}s` : ""} · {scene.view_count} listens
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
