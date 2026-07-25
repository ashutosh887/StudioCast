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
import { Separator } from "@/components/ui/separator";
import { brand, stages } from "@/content/copy";

const HANDOFFS = [
  "a cliffhanger band and the weakest beat",
  "a PerformanceScript, one direction per line",
  "publish, or hold",
];

const PRODUCER_LIMITS = [
  "Reads the measurements. Never the audio.",
  "Never replaces the rule's verdict. Both are returned.",
  "Its confidence is self-reported and uncalibrated.",
  "Unknown stakes block. It does not guess.",
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-24 sm:px-8">
      <section className="grid items-center gap-12 pt-14 sm:pt-20 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16 lg:pt-24">
        <div className="flex flex-col items-start gap-6">
          <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            {brand.taglineShort}
          </p>

          <h1 className="font-display text-[2.6rem] font-semibold leading-[0.98] tracking-[-0.035em] text-balance sm:text-[3.4rem] lg:text-[4rem]">
            It hears what it made<span className="text-held">.</span>
          </h1>

          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Every generation tool stops at the render. StudioCast listens back to its own audio
            before publish, and holds the line that came out flat.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg" className="h-11 rounded-full px-6">
              <Link href="/studio">Open the studio</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-11 rounded-full px-5">
              <Link href="/explore">Hear a published scene</Link>
            </Button>
          </div>

          <p className="max-w-md font-mono text-[11px] leading-relaxed tracking-[0.03em] text-muted-foreground">
            Every reading records how it was measured, and names the path it came from.
          </p>
        </div>

        <ListenBackPanel />
      </section>

      <Separator className="mt-20 sm:mt-24" />

      <section className="pt-12">
        <h2 className="max-w-2xl font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-balance sm:text-[2.125rem]">
          One pipeline. Each stage hands the next something it can check.
        </h2>

        <ol className="mt-9 grid gap-4 sm:grid-cols-3">
          {stages.map((stage, i) => (
            <li key={stage.name}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="text-lg tracking-[-0.015em]">{stage.name}</CardTitle>
                  <CardDescription className="leading-relaxed">{stage.blurb}</CardDescription>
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
      </section>

      <section className="mt-20 sm:mt-28">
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
            The release decision sits above Audio QC and reads only what QC measured. It returns its
            own call beside the rule&rsquo;s, never in place of it, so the person shipping the
            episode can disagree with either one.
          </p>

          <ul className="mt-7 grid gap-3 sm:grid-cols-2">
            {PRODUCER_LIMITS.map((limit) => (
              <li key={limit} className="flex items-start gap-3">
                <span aria-hidden="true" className="mt-[0.45rem] h-px w-3 shrink-0 bg-held" />
                <span className="font-mono text-[11px] leading-relaxed tracking-[0.02em]">
                  {limit}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-20 flex flex-col items-start gap-6 sm:mt-28">
        <h2 className="max-w-3xl font-display text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[2.75rem]">
          Making AI audio is easy. Trusting it is the open problem.
        </h2>
        <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">{brand.tagline}</p>
        <Button asChild size="lg" className="mt-1 h-11 rounded-full px-6">
          <Link href="/studio">Paste a chapter</Link>
        </Button>
      </section>

      <Separator className="mt-20" />

      <footer className="flex flex-wrap items-center justify-between gap-3 pt-6 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>{brand.positioning}</span>
        <span>Built for the Pocket FM Zero to One hackathon, IIM Bangalore.</span>
      </footer>
    </main>
  );
}
