"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { clearToken, setToken } from "@/lib/auth";

export default function ClerkGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function sync() {
      if (!isSignedIn) {
        clearToken();
        return;
      }
      const token = await getToken();
      if (token) {
        setToken(token);
        await fetch(`${API_BASE}/auth/sync`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      if (!cancelled) setReady(true);
    }
    sync();
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, getToken]);

  if (!isLoaded) {
    return <main className="mx-auto max-w-3xl px-6 py-24 text-zinc-500">Loading…</main>;
  }

  if (!isSignedIn) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Your studio</h1>
        <p className="text-sm text-zinc-500">Sign in to see the scenes you&apos;ve published and their QC.</p>
        <div className="mx-auto">
          <SignInButton mode="modal">
            <button className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-zinc-900">
              Sign in
            </button>
          </SignInButton>
        </div>
      </main>
    );
  }

  return ready ? (
    <>{children}</>
  ) : (
    <main className="mx-auto max-w-3xl px-6 py-24 text-zinc-500">Loading your studio…</main>
  );
}
