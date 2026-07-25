import Link from "next/link";
import ListenBackPanel from "@/components/ListenBackPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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
 * Separator, which is what reads as structure once the surface is this wide.
 *
 * Every capability listed under CAPABILITIES is one that ships. Nothing here is a roadmap item
 * dressed as a feature, and no figure appears that was not measured.
 */
const HANDOFFS = [
  "a cliffhanger band and the weakest beat",
  "a PerformanceScript, one direction per line",
  "publish, or hold",
];

const CAPABILITIES = [
  {
    step: "01",
    name: "Story Analysis",
    items: [
      "Cliffhanger band with its rationale",
      "Weakest beat, rewritten in one click",
      "Emotional arc matched to a named shape",
      "Second-episode hook score",
      "Foreshadowing setups and payoffs",
    ],
  },
  {
    step: "02",
    name: "The Director",
    items: [
      "Character casting with the reasoning",
      "Emotion and delivery for every line",
      "SFX cues spotted from the prose",
      "Music bed placed by mood",
      "Dialogue spine with the bed ducked under it",
    ],
  },
  {
    step: "03",
    name: "Audio QC",
    items: [
      "Transcript diff, word error and proper-noun rates",
      "Two emotion paths, flagged only when both disagree",
      "Pace against the genre band, and dead air",
      "Measured loudness, with a broadcast-ready badge",
      "Voice distinctiveness and per-character consistency",
      "Any flagged line regenerated on its own",
    ],
  },
  {
    step: "04",
    name: "Ship it",
    items: [
      "Publish to a share page with a player",
      "Before and after, on the line that was held",
      "MP3 export, tagged",
      "Voice lock, so chapter two reuses the cast",
      "Eval bench reported as agreement, not as quality",
    ],
  },
];

export default function Home() {
  return (
    <main className="w-full">
      <section className="border-b border-border">
        <div className="page-shell grid items-center gap-10 pb-16 pt-14 sm:gap-12 sm:pb-20 sm:pt-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16 lg:pb-24 lg:pt-24">
          <div className="flex flex-col items-start gap-6">
            <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              <span aria-hidden="true" className="h-px w-6 bg-held" />
              {brand.taglineShort}
            </p>

            <h1 className="max-w-[22ch] font-display text-[2.75rem] font-semibold leading-[0.96] tracking-[-0.04em] text-balance sm:text-[3.75rem] lg:text-[4.5rem]">
              It hears what it made<span className="text-held">.</span>
            </h1>

            <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
              Every generation tool stops at the render. StudioCast listens back, and holds the line
              that came out flat.
            </p>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button asChild size="lg" className="h-11 rounded-full px-6">
                <Link href="/studio">Open the studio</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-11 rounded-full px-5">
                <Link href="/explore">Hear a published scene</Link>
              </Button>
            </div>
          </div>

          <ListenBackPanel />
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell py-14 sm:py-20">
          <h2 className="max-w-2xl font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] text-balance sm:text-[2.125rem]">
            Each stage hands the next something it can check.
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
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 className="font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] sm:text-[2.125rem]">
              What it actually does
            </h2>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              everything listed here ships
            </p>
          </div>

          <div className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {CAPABILITIES.map((group) => (
              <Card key={group.step} className="h-full gap-0 py-0">
                <CardHeader className="flex-row items-baseline gap-3 border-b border-border px-5 py-4">
                  <span className="font-mono text-[10px] font-medium tracking-[0.14em] tabular-nums text-muted-foreground">
                    {group.step}
                  </span>
                  <CardTitle className="text-[0.9375rem] tracking-[-0.015em]">
                    {group.name}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-5 py-4">
                  <ul className="flex flex-col gap-2.5">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-[0.5rem] size-1 shrink-0 rounded-full bg-muted-foreground/50"
                        />
                        <span className="text-[0.8125rem] leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell py-14 sm:py-20">
          <Card className="gap-0 border-l-2 border-l-held py-0">
            <CardHeader className="gap-4 px-6 py-6 sm:px-9 sm:py-8">
              <Badge
                variant="outline"
                className="w-fit font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground"
              >
                the producer, above stage 3
              </Badge>
              <CardTitle className="max-w-2xl font-display text-[1.625rem] font-semibold leading-tight tracking-[-0.025em] sm:text-[2rem]">
                It can overrule the rule. It cannot hear the audio.
              </CardTitle>
            </CardHeader>
            <CardContent className="border-t border-border px-6 py-6 sm:px-9">
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {producerLimits.map((limit) => (
                  <li key={limit} className="flex items-start gap-3">
                    <span aria-hidden="true" className="mt-[0.45rem] h-px w-3 shrink-0 bg-held" />
                    <span className="font-mono text-[11px] leading-relaxed tracking-[0.02em]">
                      {limit}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell flex flex-col items-start gap-6 py-16 sm:py-24">
          <h2 className="max-w-3xl font-display text-[2rem] font-semibold leading-[1.03] tracking-[-0.035em] text-balance sm:text-[2.75rem]">
            Making AI audio is easy. Trusting it is the open problem.
          </h2>
          <Button asChild size="lg" className="h-11 rounded-full px-6">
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
