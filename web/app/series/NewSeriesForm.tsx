"use client";

import { getToken } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { createSeries } from "@/lib/api";

export default function NewSeriesForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const made = await createSeries(
        title.trim(),
        genre.trim(),
        (await getToken()) ?? undefined,
      );
      router.push(`/series/${made.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "could not create the series");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Series title"
        aria-label="Series title"
        maxLength={200}
        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <input
        value={genre}
        onChange={(e) => setGenre(e.target.value)}
        placeholder="Genre"
        aria-label="Genre"
        maxLength={80}
        className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-40"
      />
      <Button type="submit" disabled={busy || !title.trim()} className="h-9 shrink-0 rounded-lg px-4">
        {busy ? "Creating…" : "Create series"}
      </Button>
      {error && <span className="font-mono text-[11px] text-destructive">{error}</span>}
    </form>
  );
}
