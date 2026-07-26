import {
  Activity,
  Anchor,
  AudioLines,
  ClipboardList,
  Database,
  Download,
  Drama,
  Ear,
  FileSearch,
  Fingerprint,
  GitCompare,
  Gauge,
  Image as ImageIcon,
  Library,
  Lock,
  Magnet,
  MessagesSquare,
  Music,
  PenLine,
  RefreshCw,
  Repeat,
  Rss,
  Ruler,
  Scale,
  Share2,
  ShieldCheck,
  SpellCheck,
  SplitSquareHorizontal,
  UserCheck,
  Users,
  Volume2,
  Waves,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import ListenBackPanel from "@/components/ListenBackPanel";
import { Button } from "@/components/ui/button";
import { agreement, aroundTheStages, brand, producerLimits, stageSurface } from "@/content/copy";

const ICONS = {
  Activity, Anchor, AudioLines, ClipboardList, Database, Download, Drama, Ear, FileSearch,
  Fingerprint, Gauge, GitCompare, Image: ImageIcon, Library, Lock, Magnet, MessagesSquare, Music,
  PenLine, RefreshCw, Repeat, Rss, Ruler, Scale,
  Share2, ShieldCheck, SpellCheck, SplitSquareHorizontal, UserCheck, Users, Volume2, Waves,
} as const;

const RULE = "h-px w-6 shrink-0 bg-primary";
const EYEBROW = "font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground";
const MONO_LABEL = "font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground";
const H2 =
  "font-display text-[1.875rem] font-semibold leading-[1.02] tracking-[-0.03em] text-balance sm:text-[2.5rem]";

export default function Home() {
  return (
    <main className="w-full">
      <section className="relative isolate flex min-h-[38rem] items-center overflow-hidden bg-[#0a0603] lg:min-h-[44rem]">
        <Image
          src="/hero-background.png"
          alt=""
          fill
          priority
          sizes="100vw"
          aria-hidden="true"
          className="pointer-events-none -z-20 object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(8,5,3,0.95)_0%,rgba(8,5,3,0.86)_32%,rgba(8,5,3,0.58)_62%,rgba(8,5,3,0.72)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-40 bg-[linear-gradient(to_bottom,transparent,var(--background))]"
        />
        <div className="page-shell grid w-full items-center gap-10 pb-20 pt-28 sm:gap-12 sm:pb-24 sm:pt-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16">
          <div className="flex flex-col items-start gap-6">
            <p className={`cue-in flex items-center gap-3 ${EYEBROW} text-white/60`}>
              <span aria-hidden="true" className={RULE} />
              {brand.positioning}
            </p>

            <h1
              style={{ animationDelay: "70ms" }}
              className="cue-in max-w-[24ch] font-display text-[2.375rem] font-semibold leading-[0.98] tracking-[-0.04em] text-balance text-white sm:text-[3rem] lg:text-[3.5rem]"
            >
              It listens back to its own render.
            </h1>

            <p
              style={{ animationDelay: "150ms" }}
              className="cue-in max-w-lg text-[1.0625rem] leading-relaxed text-white/70 sm:text-[1.1875rem]"
            >
              {brand.tagline}
            </p>

            <div
              style={{ animationDelay: "230ms" }}
              className="cue-in flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center"
            >
              <Button asChild size="lg" className="h-11 rounded-full px-6">
                <Link href="/studio">Open the studio</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="h-11 rounded-full border-white/25 bg-white/5 px-5 text-white hover:bg-white/10 hover:text-white"
              >
                <Link href="/explore">Hear a published scene</Link>
              </Button>
            </div>
          </div>

          <ListenBackPanel />
        </div>
      </section>

      <section>
        <div className="page-shell flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 pb-8 pt-14 sm:pb-10 sm:pt-20">
          <h2 className={H2}>Every stage hands the next something it can check.</h2>
          <p className={MONO_LABEL}>everything below ships</p>
        </div>
      </section>

      {stageSurface.map((stage) => (
        <section key={stage.step} className="border-t border-border">
          <div className="page-shell grid gap-6 py-10 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-12 lg:py-12">
            <div className="flex flex-col items-start gap-3">
              <span className={MONO_LABEL}>{stage.step}</span>
              <h3 className="font-display text-[1.375rem] font-semibold leading-tight tracking-[-0.025em] sm:text-[1.625rem]">
                {stage.name}
              </h3>
              <p className="flex items-start gap-2.5 font-mono text-[10px] leading-relaxed tracking-[0.04em] text-muted-foreground">
                <span aria-hidden="true" className="mt-[0.4rem] h-px w-3 shrink-0 bg-border" />
                {stage.handoff}
              </p>
            </div>

            <div className="flex flex-col gap-5">
              <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-3">
                {stage.does.slice(0, 3).map((item) => {
                  const Icon = ICONS[item.icon];
                  return (
                    <li key={item.title} className="flex flex-col gap-2">
                      <Icon aria-hidden="true" className="size-[1.125rem] text-primary" strokeWidth={1.5} />
                      <h4 className="text-[0.9375rem] font-medium leading-snug tracking-[-0.01em]">
                        {item.title}
                      </h4>
                      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                        {item.body}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {stage.does.length > 3 && (
                <ul className="flex flex-wrap gap-x-2 gap-y-1.5">
                  {stage.does.slice(3).map((item) => (
                    <li
                      key={item.title}
                      title={item.body}
                      className="rounded-4xl border border-border px-2.5 py-1 font-mono text-[10px] tracking-[0.03em] text-muted-foreground"
                    >
                      {item.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ))}

      <section className="border-y border-border bg-muted/70">
        <div className="page-shell grid gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div className="flex flex-col items-start gap-4">
            <p className={`flex items-center gap-3 ${EYEBROW}`}>
              <span aria-hidden="true" className={RULE} />
              above stage 3
            </p>
            <h2 className={H2}>The Producer can overrule the rule. It cannot hear the audio.</h2>
          </div>

          <ul className="grid content-center gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border sm:grid-cols-2">
            {producerLimits.map((limit) => (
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

      <section className="border-b border-border">
        <div className="page-shell flex flex-col gap-8 py-14 sm:py-20">
          <div className="flex flex-col items-start gap-4">
            <p className={`flex items-center gap-3 ${EYEBROW}`}>
              <span aria-hidden="true" className={RULE} />
              around the stages
            </p>
            <h2 className={H2}>The rest of the workspace.</h2>
          </div>

          <ul className="grid gap-4 sm:grid-cols-3">
            {aroundTheStages.map((item) => {
              const Icon = ICONS[item.icon];
              return (
                <li key={item.title} className="flex">
                  <Link
                    href={item.href}
                    className="group flex flex-1 flex-col gap-2.5 rounded-xl border border-border p-5 transition-colors hover:border-foreground/30 hover:bg-muted/40"
                  >
                    <Icon aria-hidden="true" className="size-[1.125rem] text-primary" strokeWidth={1.5} />
                    <h3 className="text-[1rem] font-medium leading-snug tracking-[-0.015em]">
                      {item.title}
                    </h3>
                    <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>
                    <span className={`mt-auto pt-2 ${MONO_LABEL} group-hover:text-foreground`}>
                      {item.cta}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell grid gap-8 py-14 sm:py-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <div className="flex flex-col items-start gap-4">
            <p className={`flex items-center gap-3 ${EYEBROW}`}>
              <span aria-hidden="true" className={RULE} />
              measured, not claimed
            </p>
            <h2 className={H2}>The classifiers are scored, and reported as agreement.</h2>
            <p className="max-w-md text-[0.9375rem] leading-relaxed text-muted-foreground">
              {agreement.caveat}
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl ring-1 ring-border">
            <table className="w-full min-w-[30rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={`px-4 py-3 font-medium ${MONO_LABEL}`}>
                    classifier
                  </th>
                  {agreement.columns.map((column) => (
                    <th
                      key={column}
                      scope="col"
                      className={`px-4 py-3 text-right font-medium ${MONO_LABEL}`}
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {agreement.rows.map((row) => (
                  <tr key={row.name} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-4 py-4 text-[0.9375rem] font-medium">
                      {row.name}
                      <span className="ml-2 font-mono text-[10px] font-normal tabular-nums text-muted-foreground">
                        n={row.n}
                      </span>
                    </th>
                    {row.figures.map((figure, i) => (
                      <td
                        key={agreement.columns[i]}
                        className="px-4 py-4 text-right font-mono text-[0.9375rem] tabular-nums"
                      >
                        {figure}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="page-shell flex flex-col items-start gap-7 py-16 sm:py-24">
          <h2 className="max-w-3xl font-display text-[2.25rem] font-semibold leading-[1] tracking-[-0.04em] text-balance sm:text-[3.25rem]">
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
