"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
    return (
      <main className="mx-auto max-w-3xl px-6 py-24 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
        Loading…
      </main>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
        <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
          Your studio
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          Sign in to see the scenes you&apos;ve published and their QC.
        </p>
        <SignInButton mode="modal">
          <Button size="lg" className="h-10 rounded-full px-5">
            Sign in
          </Button>
        </SignInButton>
      </main>
    );
  }

  return ready ? (
    <>{children}</>
  ) : (
    <main className="mx-auto max-w-3xl px-6 py-24 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
      Loading your studio…
    </main>
  );
}
