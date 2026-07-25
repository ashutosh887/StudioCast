import Link from "next/link";
import ListenBackPanel from "@/components/ListenBackPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { brand, producerLimits, stages } from "@/content/copy";

/**
 * The landing page runs on the same shell as the studio console: a full-bleed outer surface with the
 * `page-shell` inset carrying the content, so moving between routes never changes the content inset
 * or the header width. Section breaks are hairlines on the full-bleed section rather than an inset
 * Separator, which is what reads as structure once the surface is this wide. Line length is held by
 * a measure on the prose itself, not by narrowing the page.
 */
const HANDOFFS = [
  "a cliffhanger band and the weakest beat",
  "a PerformanceScript, one direction per line",
  "publish, or hold",
];

export default function Home() {
  return (
    <main className="w-full">
      <section className="border-b border-border">
        <div className="page-shell grid items-center gap-10 pb-16 pt-14 sm:gap-12 sm:pb-20 sm:pt-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16 lg:pb-24 lg:pt-24">
          <div className="flex flex-col items-start gap-5 sm:gap-6">
            <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              <span aria-hidden="true" className="h-px w-6 bg-held" />
              {brand.taglineShort}
            </p>

            <h1 className="max-w-[24ch] font-display text-[2.6rem] font-semibold leading-[0.98] tracking-[-0.035em] text-balance sm:text-[3.4rem] lg:text-[4rem]">
              It hears what it made<span className="text-held">.</span>
            </h1>

            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              Every generation tool stops at the render. StudioCast listens back to its own audio
              before publish, and holds the line that came out flat.
            </p>

            <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row sm:items-center">
              <Button asChild size="lg" className="h-11 rounded-full px-6">
                <Link href="/studio">Open the studio</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-11 rounded-full px-5">
                <Link href="/explore">Hear a published scene</Link>
              </Button>
            </div>

            <p className="max-w-md border-t border-border pt-5 font-mono text-[11px] leading-relaxed tracking-[0.03em] text-muted-foreground">
              Every reading records how it was measured, and names the path it came from.
            </p>
          </div>

          <ListenBackPanel />
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell py-14 sm:py-20">
          <h2 className="max-w-2xl font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-balance sm:text-[2.125rem]">
            One pipeline. Each stage hands the next something it can check.
          </h2>

          <ol className="mt-9 grid gap-4 sm:grid-cols-3 sm:gap-5">
            {stages.map((stage, i) => (
              <li key={stage.name}>
                <Card className="h-full">
                  <CardHeader>
                    <CardTitle className="text-lg tracking-[-0.015em]">{stage.name}</CardTitle>
                    <CardDescription className="max-w-prose leading-relaxed">
                      {stage.blurb}
                    </CardDescription>
                  </CardHeader>
                  <CardFooter className="mt-auto flex-col items-start gap-1">
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      hands over
                    </span>
                    <span className="font-mono text-[10px] leading-relaxed tracking-[0.03em] text-foreground">
                      {HANDOFFS[i]}
                    </span>
                  </CardFooter>
                </Card>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell py-14 sm:py-20">
          <div className="rounded-2xl border border-l-2 border-border border-l-held bg-card p-6 sm:p-9">
            <Badge
              variant="outline"
              className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground"
            >
              the producer, above stage 3
            </Badge>

            <h2 className="mt-5 max-w-2xl font-display text-[1.625rem] font-semibold leading-tight tracking-[-0.02em] sm:text-[2rem]">
              It can overrule the rule. It cannot hear the audio.
            </h2>

            <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
              The release decision sits above Audio QC and reads only what QC measured. It returns
              its own call beside the rule&rsquo;s, never in place of it, so the person shipping the
              episode can disagree with either one.
            </p>

            <ul className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {producerLimits.map((limit) => (
                <li key={limit} className="flex items-start gap-3">
                  <span aria-hidden="true" className="mt-[0.45rem] h-px w-3 shrink-0 bg-held" />
                  <span className="font-mono text-[11px] leading-relaxed tracking-[0.02em]">
                    {limit}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell flex flex-col items-start gap-6 py-16 sm:py-24">
          <h2 className="max-w-3xl font-display text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[2.75rem]">
            Making AI audio is easy. Trusting it is the open problem.
          </h2>
          <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">{brand.tagline}</p>
          <Button asChild size="lg" className="mt-1 h-11 rounded-full px-6">
            <Link href="/studio">Paste a chapter</Link>
          </Button>
        </div>
      </section>

      <footer className="page-shell flex flex-wrap items-center justify-between gap-3 py-7 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>{brand.positioning}</span>
        <span>Built for the Pocket FM Zero to One hackathon, IIM Bangalore.</span>
      </footer>
    </main>
  );
}
