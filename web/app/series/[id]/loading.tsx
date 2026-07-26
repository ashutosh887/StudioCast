export default function Loading() {
  return (
    <main aria-busy="true" className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-5 py-8 sm:px-7">
      <span className="block h-8 w-1/2 animate-pulse rounded bg-foreground/10" />
      <span className="block h-4 w-1/3 animate-pulse rounded bg-foreground/10" />
      <div className="h-14 animate-pulse rounded-xl bg-foreground/5" />
      <div className="h-14 animate-pulse rounded-xl bg-foreground/5" />
      <div className="h-14 animate-pulse rounded-xl bg-foreground/5" />
    </main>
  );
}
