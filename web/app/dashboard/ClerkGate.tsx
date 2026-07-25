"use client";

import { SignInButton, useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, syncUser } from "@/lib/auth";
import DashboardView from "./DashboardView";
import { Status } from "./panels";

const SYNC_RETRIES = 3;
const BACKOFF_MS = 1200;

export default function ClerkGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);
  const [attemptKey, setAttemptKey] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setWaking(false);
    setAttemptKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;
    let cancelled = false;

    (async () => {
      const profile = {
        email: user.primaryEmailAddress?.emailAddress ?? "",
        name: user.fullName ?? user.username ?? "",
        image_url: user.imageUrl ?? "",
      };
      for (let attempt = 0; attempt <= SYNC_RETRIES; attempt++) {
        try {
          await syncUser(profile);
          if (!cancelled) setReady(true);
          return;
        } catch (err) {
          if (cancelled) return;
          const transient = err instanceof ApiError && err.transient;
          if (!transient || attempt === SYNC_RETRIES) {
            const detail = err instanceof Error ? err.message : "unknown error";
            setError(
              transient
                ? "The API is still waking up. This usually clears in a few seconds."
                : `Could not open your studio: ${detail}`,
            );
            return;
          }
          setWaking(true);
          await new Promise((r) => setTimeout(r, BACKOFF_MS * (attempt + 1)));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, user, attemptKey]);

  const handleSignOut = useCallback(() => {
    void signOut({ redirectUrl: "/" });
  }, [signOut]);

  if (!isLoaded) return <Status>Loading…</Status>;

  if (!isSignedIn) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
        <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
          Your studio
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          Sign in to see the scenes you&apos;ve published and their QC.
        </p>
        <SignInButton>
          <Button size="lg" className="h-10 rounded-full px-5">
            Sign in
          </Button>
        </SignInButton>
      </main>
    );
  }

  if (error)
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="leading-relaxed text-muted-foreground">{error}</p>
        <Button onClick={retry} size="lg" className="h-10 rounded-full px-5">
          Try again
        </Button>
      </main>
    );
  if (!ready)
    return <Status>{waking ? "Waking the API…" : "Loading your studio…"}</Status>;

  return <DashboardView onSignOut={handleSignOut}>{children}</DashboardView>;
}

