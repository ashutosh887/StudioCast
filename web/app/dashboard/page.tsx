"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { clearToken, clerkEnabled, devLogin, getToken } from "@/lib/auth";
import DashboardView from "./DashboardView";

// Loaded only at runtime when Clerk is configured, so @clerk/nextjs never enters
// the build/SSR path (its hooks require a provider + key) when keys are absent.
const ClerkGate = dynamic(() => import("./ClerkGate"), { ssr: false });

export default function DashboardPage() {
  if (clerkEnabled) {
    return (
      <ClerkGate>
        <DashboardView />
      </ClerkGate>
    );
  }
  return <DevDashboard />;
}

function DevDashboard() {
  const [signedIn, setSignedIn] = useState(() => Boolean(getToken()));
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await devLogin(email, name || email.split("@")[0]);
      setSignedIn(true);
    } catch {
      setError("Sign-in failed. Is the API running on :8000?");
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    clearToken();
    setSignedIn(false);
  }

  if (signedIn) return <DashboardView onSignOut={signOut} />;

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col justify-center gap-7 px-5 py-16 sm:px-8">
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
        Dev sign-in, no password. Clerk auth activates once its keys are set.
      </p>
    </main>
  );
}
