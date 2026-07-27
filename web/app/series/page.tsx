import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Series } from "@/lib/types";
import NewSeriesForm from "./NewSeriesForm";

export const dynamic = "force-dynamic";

const SSR_BASE =
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
const PUBLIC_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

type Listing = { series: Series[] | null; enabled: boolean };

async function getSeries(): Promise<Listing> {
  try {
    const { getToken } = await auth();
    const token = await getToken().catch(() => null);
    const res = await fetch(`${SSR_BASE}/series`, {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return { series: [], enabled: false };
    if (!res.ok) return { series: null, enabled: true };
    return { series: (await res.json()) as Series[], enabled: true };
  } catch {
    return { series: null, enabled: true };
  }
}

export default async function SeriesPage() {
  const { series, enabled } = await getSeries();

  return (
    <main className="w-full pb-24">
      <section className="border-b border-border">
        <header className="page-shell flex flex-col items-start gap-5 py-12 sm:py-16">
          <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            series library
          </p>
          <h1 className="max-w-[28ch] font-display text-[2.125rem] font-semibold leading-[1] tracking-[-0.035em] sm:text-[2.75rem]">
            A show is chapters, not one scene<span className="text-held">.</span>
          </h1>
          <p className="max-w-xl leading-relaxed text-muted-foreground">
            Keep a cast consistent across a run of chapters, and see every chapter&apos;s quality
            verdict in one place.
          </p>
        </header>
      </section>

      {!enabled ? (
        <p className="page-shell pt-12 text-muted-foreground">
          The series library is switched off in this build. Set SERIES_LIBRARY to turn it on.
        </p>
      ) : series === null ? (
        <p className="page-shell pt-12 text-muted-foreground">
          Couldn&apos;t reach the studio right now. Try again in a moment.
        </p>
      ) : (
        <div className="page-shell flex flex-col gap-8 pt-10 sm:pt-12">
          <NewSeriesForm />

          {series.length === 0 ? (
            <p className="text-muted-foreground">No series yet. Create the first one above.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {series.map((s) => (
                <li key={s.id}>
                  <Link href={`/series/${s.id}`} prefetch={false} className="group block rounded-xl">
                    <Card className="gap-0 py-0 transition-shadow group-hover:shadow-lg group-hover:shadow-black/10 dark:group-hover:shadow-black/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={s.cover_url ?? `${PUBLIC_BASE}/series/${s.id}/cover.svg`}
                        alt=""
                        className="aspect-square w-full bg-muted object-cover"
                      />
                      <div className="flex flex-col gap-2 px-4 py-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="truncate font-display text-[1.0625rem] font-medium tracking-[-0.015em]">
                            {s.title}
                          </h2>
                          {s.genre && (
                            <Badge
                              variant="outline"
                              className="shrink-0 font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                            >
                              {s.genre}
                            </Badge>
                          )}
                        </div>
                        {s.description && (
                          <p className="truncate text-[0.8125rem] text-muted-foreground">
                            {s.description}
                          </p>
                        )}
                      </div>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
