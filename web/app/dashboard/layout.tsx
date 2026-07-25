"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState } from "react";
import WorkspaceMark from "@/components/WorkspaceMark";
import { Button } from "@/components/ui/button";
import { clearToken, clerkEnabled, devLogin, getToken } from "@/lib/auth";
import DashboardView from "./DashboardView";

/**
 * Owns the gate for every section under /dashboard, so the shell mounts once and a section route can
 * assume it is signed in. Clerk is loaded only at runtime when configured, keeping @clerk/nextjs out
 * of the build/SSR path (its hooks require a provider and a key) when keys are absent.
 */
const ClerkGate = dynamic(() => import("./ClerkGate"), { ssr: false });

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (clerkEnabled) {
    return (
      <ClerkGate>
        <DashboardView>{children}</DashboardView>
      </ClerkGate>
    );
  }
  return <DevGate>{children}</DevGate>;
}

function DevGate({ children }: { children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => Boolean(getToken()));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await devLogin(email, name || email.split("@")[0], password);
      setSignedIn(true);
    } catch (err) {
      const status = err instanceof Error ? err.message : "";
      setError(
        status.includes("401")
          ? "That email and password do not match the studio account."
          : "Sign-in could not reach the API. Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  const signOut = useCallback(() => {
    clearToken();
    setSignedIn(false);
  }, []);

  if (signedIn) return <DashboardView onSignOut={signOut}>{children}</DashboardView>;

  return (
    <div className="flex w-full flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center border-b border-border px-5 sm:px-7">
        <Link href="/" className="flex items-center gap-2.5 rounded-sm">
          <WorkspaceMark />
          <span className="font-display text-[0.95rem] font-semibold tracking-tight">
            StudioCast
          </span>
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-7 px-5 py-16 sm:px-8">
        <div className="flex flex-col items-start gap-4">
          <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
            <span aria-hidden="true" className="h-px w-6 bg-held" />
            your studio
          </p>
          <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
            Sign in to see what you have published
          </h1>
          <p className="leading-relaxed text-muted-foreground">
            Every scene you published, with the listen-back QC that cleared it.
          </p>
        </div>
        <form onSubmit={handleSignIn} className="flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@studio.com"
            aria-label="Email"
            className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-foreground/25"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            aria-label="Password"
            autoComplete="current-password"
            className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-foreground/25"
          />
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Display name (optional)"
            aria-label="Display name"
            className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-foreground/25"
          />
          <Button type="submit" disabled={busy} size="lg" className="mt-1 h-10 rounded-full">
            {busy ? "Signing in…" : "Enter studio"}
          </Button>
          {error && (
            <p className="font-mono text-[11px] tracking-[0.02em] text-destructive">{error}</p>
          )}
        </form>
        <p className="font-mono text-[10px] leading-relaxed tracking-[0.04em] text-muted-foreground">
          Studio access is invite only. Reach out on LinkedIn or X for an account.
        </p>
      </main>
    </div>
  );
}
