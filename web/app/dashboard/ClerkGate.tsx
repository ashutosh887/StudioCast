"use client";

import { SignInButton, useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { syncUser } from "@/lib/auth";
import DashboardView from "./DashboardView";

/**
 * Gate for every section under /dashboard, so the shell mounts once and a section route can assume it
 * is signed in. `/auth/sync` upserts the Clerk identity into the studio's own store before anything
 * asks for the dashboard, and a failure there is shown rather than swallowed: without the user row
 * every later call answers 404 and the surface would look empty for no stated reason.
 *
 * The email and display name ride in the request body because a Clerk session token carries only
 * `sub`. The subject is still the verified claim; these are display fields, and the API keeps a name
 * the user set on the profile page in preference to whatever Clerk reports.
 */
export default function ClerkGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;
    let cancelled = false;
    syncUser({
      email: user.primaryEmailAddress?.emailAddress ?? "",
      name: user.fullName ?? user.username ?? "",
      image_url: user.imageUrl ?? "",
    })
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const detail = err instanceof Error ? err.message : "unknown error";
        setError(`Could not open your studio: ${detail}`);
      });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, user]);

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

  if (error) return <Status tone="error">{error}</Status>;
  if (!ready) return <Status>Loading your studio…</Status>;

  return <DashboardView onSignOut={handleSignOut}>{children}</DashboardView>;
}

function Status({ children, tone }: { children: React.ReactNode; tone?: "error" }) {
  return (
    <main
      className={`mx-auto max-w-3xl px-6 py-24 font-mono text-[11px] ${
        tone === "error"
          ? "tracking-[0.02em] text-destructive"
          : "uppercase tracking-[0.16em] text-muted-foreground"
      }`}
    >
      {children}
    </main>
  );
}
