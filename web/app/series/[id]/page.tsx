import Link from "next/link";
import { notFound } from "next/navigation";
import type { SeriesDetail } from "@/lib/types";
import SeriesWorkspace from "./SeriesWorkspace";

export const dynamic = "force-dynamic";

const SSR_BASE =
  process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

async function getDetail(id: string): Promise<SeriesDetail | null> {
  try {
    const res = await fetch(`${SSR_BASE}/series/${id}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as SeriesDetail;
  } catch {
    return null;
  }
}

export default async function SeriesDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getDetail(id);
  if (!detail) notFound();

  return (
    <main className="w-full pb-24">
      <section className="border-b border-border">
        <header className="page-shell flex flex-col items-start gap-4 py-10 sm:py-14">
          <Link
            href="/series"
            className="rounded-sm font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
          >
            &larr; series library
          </Link>
          <h1 className="max-w-[28ch] font-display text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[2.5rem]">
            {detail.series.title}
          </h1>
          {detail.series.description && (
            <p className="max-w-xl leading-relaxed text-muted-foreground">
              {detail.series.description}
            </p>
          )}
        </header>
      </section>

      <SeriesWorkspace detail={detail} />
    </main>
  );
}
