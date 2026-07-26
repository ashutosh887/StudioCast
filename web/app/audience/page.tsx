import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { audiencePage } from "@/content/copy";
import { getFeatures } from "@/lib/features";

export const dynamic = "force-dynamic";

const EYEBROW =
  "flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground";

export default async function AudiencePage() {
  const spec = await getFeatures();

  return (
    <main className="w-full pb-24">
      <section className="border-b border-border">
        <header className="page-shell flex flex-col items-start gap-5 py-12 sm:py-16">
          <p className={EYEBROW}>
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            {audiencePage.eyebrow}
          </p>
          <h1 className="max-w-[26ch] font-display text-[2.125rem] font-semibold leading-[1] tracking-[-0.035em] sm:text-[2.75rem]">
            {audiencePage.title}
            <span className="text-held">.</span>
          </h1>
          <p className="max-w-2xl leading-relaxed text-muted-foreground">
            {audiencePage.standfirst}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild>
              <Link href="/studio">Run the demo chapter</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/report-card">See the report card</Link>
            </Button>
          </div>
        </header>
      </section>

      {spec === null ? (
        <p className="page-shell pt-12 text-muted-foreground">
          Couldn&apos;t reach the studio right now, so the panel cannot be described from the build
          that is running. Try again in a moment.
        </p>
      ) : (
        <>
          <section className="border-b border-border">
            <div className="page-shell flex flex-col gap-8 py-14 sm:py-20">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col items-start gap-4">
                  <p className={EYEBROW}>
                    <span aria-hidden="true" className="h-px w-6 bg-held" />
                    the readers
                  </p>
                  <h2 className="font-display text-[1.5rem] font-semibold tracking-[-0.025em] sm:text-[1.875rem]">
                    {spec.personas.length} listeners, read in parallel.
                  </h2>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                >
                  {spec.audience_panel ? "panel on" : "panel off in this build"}
                </Badge>
              </div>

              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {spec.personas.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-border p-5"
                  >
                    <MessagesSquare
                      aria-hidden="true"
                      className="size-[1.125rem] text-primary"
                      strokeWidth={1.5}
                    />
                    <h3 className="text-[1rem] font-medium leading-snug tracking-[-0.015em]">
                      {p.label}
                    </h3>
                    <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                      {p.rubric}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="max-w-2xl text-[0.8125rem] leading-relaxed text-muted-foreground">
                Read off the running build, so this list cannot drift from the panel that answers.
              </p>
            </div>
          </section>

          <section className="border-b border-border bg-muted/70">
            <div className="page-shell grid gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
              <div className="flex flex-col items-start gap-4">
                <p className={EYEBROW}>
                  <span aria-hidden="true" className="h-px w-6 bg-held" />
                  what it is, and is not
                </p>
                <h2 className="max-w-[22ch] font-display text-[1.5rem] font-semibold tracking-[-0.025em] sm:text-[1.875rem]">
                  {audiencePage.disagreementTitle}
                </h2>
                <p className="max-w-xl leading-relaxed text-muted-foreground">
                  {audiencePage.disagreementBody}
                </p>
              </div>

              <ul className="grid content-center gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border sm:grid-cols-2">
                {audiencePage.limits.map((limit) => (
                  <li
                    key={limit}
                    className="bg-background px-4 py-4 font-mono text-[11px] leading-relaxed tracking-[0.02em]"
                  >
                    {limit}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section>
            <div className="page-shell flex flex-col items-start gap-4 py-14 sm:py-20">
              <p className={EYEBROW}>
                <span aria-hidden="true" className="h-px w-6 bg-held" />
                run mode
              </p>
              <h2 className="max-w-[24ch] font-display text-[1.5rem] font-semibold tracking-[-0.025em] sm:text-[1.875rem]">
                {audiencePage.liveOnlyTitle}
              </h2>
              <p className="max-w-xl leading-relaxed text-muted-foreground">
                {audiencePage.liveOnlyBody}
              </p>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                this build is running {spec.mode}
              </p>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
