import Link from "next/link";
import { brand, stages } from "@/content/copy";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-16 px-6 py-24">
      <header className="flex flex-col gap-6">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
          {brand.taglineShort}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          {brand.title}
        </h1>
        <p className="max-w-2xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          {brand.tagline}
        </p>
        <Link
          href="/studio"
          className="w-fit rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white dark:bg-white dark:text-black"
        >
          Open the studio
        </Link>
      </header>

      <ol className="flex flex-col gap-8 sm:flex-row sm:gap-6">
        {stages.map((stage, i) => (
          <li key={stage.name} className="flex flex-1 flex-col gap-2">
            <span className="text-sm font-mono text-zinc-400">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h2 className="text-lg font-medium">{stage.name}</h2>
            <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
              {stage.blurb}
            </p>
          </li>
        ))}
      </ol>
    </main>
  );
}
