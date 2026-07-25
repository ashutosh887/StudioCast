"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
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
      setError("Sign-in failed — is the API running on :8000?");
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
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-6 px-6 py-16">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your studio</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Sign in to see the scenes you&apos;ve published and their listen-back QC.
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
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Display name (optional)"
          aria-label="Display name"
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {busy ? "Signing in…" : "Enter studio"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
      <p className="text-xs text-zinc-400">
        Dev sign-in (no password). Clerk auth activates once its keys are set.
      </p>
    </main>
  );
}
