import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { reportCardPage } from "@/content/copy";
import { getFeatures } from "@/lib/features";

export const dynamic = "force-dynamic";

const EYEBROW =
  "flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground";

const MARKS: Record<string, string> = {
  clean: "✓",
  flagged: "⚠",
  not_measured: "·",
};

export default async function ReportCardPage() {
  const spec = await getFeatures();
  const rows = reportCardPage.rows as Record<string, string>;

  return (
    <main className="w-full pb-24">
      <section className="border-b border-border">
        <header className="page-shell flex flex-col items-start gap-5 py-12 sm:py-16">
          <p className={EYEBROW}>
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            {reportCardPage.eyebrow}
          </p>
          <h1 className="max-w-[26ch] font-display text-[2.125rem] font-semibold leading-[1] tracking-[-0.035em] sm:text-[2.75rem]">
            {reportCardPage.title}
            <span className="text-held">.</span>
          </h1>
          <p className="max-w-2xl leading-relaxed text-muted-foreground">
            {reportCardPage.standfirst}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild>
              <Link href="/studio">Run the demo chapter</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/audience">Meet the panel</Link>
            </Button>
          </div>
        </header>
      </section>

      {spec === null ? (
        <p className="page-shell pt-12 text-muted-foreground">
          Couldn&apos;t reach the studio right now, so the rows cannot be read off the build that is
          running. Try again in a moment.
        </p>
      ) : (
        <>
          <section className="border-b border-border">
            <div className="page-shell flex flex-col gap-8 py-14 sm:py-20">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col items-start gap-4">
                  <p className={EYEBROW}>
                    <span aria-hidden="true" className="h-px w-6 bg-held" />
                    the rows
                  </p>
                  <h2 className="font-display text-[1.5rem] font-semibold tracking-[-0.025em] sm:text-[1.875rem]">
                    {spec.categories.length} categories, one row each.
                  </h2>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                >
                  {spec.qc_report_card ? "card on" : "card off in this build"}
                </Badge>
              </div>

              <ul className="grid gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border">
                {spec.categories.map((category) => (
                  <li
                    key={category}
                    className="flex flex-col gap-1.5 bg-background px-5 py-4 sm:flex-row sm:gap-6"
                  >
                    <h3 className="shrink-0 text-[1rem] font-medium leading-snug tracking-[-0.015em] sm:w-44">
                      {category}
                    </h3>
                    <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                      {rows[category] ??
                        "This row ships in the build that is running, and is not described here yet."}
                    </p>
                  </li>
                ))}
              </ul>

              <dl className="grid gap-4 font-mono text-[11px] leading-relaxed tracking-[0.02em] sm:grid-cols-3">
                <div className="flex flex-col gap-1 rounded-xl border border-border p-4">
                  <dt className="uppercase tracking-[0.14em] text-muted-foreground">
                    loudness target
                  </dt>
                  <dd>
                    {spec.lufs_target} LUFS, plus or minus {spec.lufs_tolerance}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 rounded-xl border border-border p-4">
                  <dt className="uppercase tracking-[0.14em] text-muted-foreground">pacing band</dt>
                  <dd>
                    {spec.wpm_low} to {spec.wpm_high} wpm
                  </dd>
                </div>
                <div className="flex flex-col gap-1 rounded-xl border border-border p-4">
                  <dt className="uppercase tracking-[0.14em] text-muted-foreground">read from</dt>
                  <dd>the running build, not this page</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="border-b border-border bg-muted/70">
            <div className="page-shell grid gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
              <div className="flex flex-col items-start gap-4">
                <p className={EYEBROW}>
                  <span aria-hidden="true" className="h-px w-6 bg-held" />
                  how a row resolves
                </p>
                <h2 className="max-w-[22ch] font-display text-[1.5rem] font-semibold tracking-[-0.025em] sm:text-[1.875rem]">
                  {reportCardPage.statusTitle}
                </h2>
                <p className="max-w-xl leading-relaxed text-muted-foreground">
                  {reportCardPage.derivedNote}
                </p>
              </div>

              <ul className="grid content-center gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border">
                {spec.statuses.map((status) => {
                  const described = reportCardPage.statuses.find((s) => s.status === status);
                  return (
                    <li key={status} className="flex gap-4 bg-background px-4 py-4">
                      <span
                        aria-hidden="true"
                        className="w-4 shrink-0 text-center font-mono text-[13px] text-muted-foreground"
                      >
                        {MARKS[status] ?? "·"}
                      </span>
                      <div className="flex flex-col gap-1">
                        <span className="font-mono text-[11px] uppercase tracking-[0.14em]">
                          {status}
                        </span>
                        {described && (
                          <span className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                            {described.body}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
