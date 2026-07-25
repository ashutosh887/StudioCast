"use client";

import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WorkspaceMark from "@/components/WorkspaceMark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EYEBROW } from "./dashboard/panels";

/**
 * One shell for the whole working surface, so the console and the account sections are the same
 * product rather than two places. It takes an optional signed-in record because the console at
 * /studio is deliberately reachable signed out: the demo path must never meet a login wall, and it
 * therefore has no dashboard payload to render identity from.
 */
export const SECTIONS = [
  { href: "/studio", label: "Console", hint: "paste a chapter and run the three stages" },
  { href: "/dashboard", label: "Overview", hint: "what you have published" },
  { href: "/dashboard/scenes", label: "Scenes", hint: "every scene, with its verdict" },
  { href: "/dashboard/pipelines", label: "Pipelines", hint: "three stages and the Producer" },
  { href: "/dashboard/quality", label: "Quality", hint: "agreement figures and QC events" },
  { href: "/dashboard/profile", label: "Profile", hint: "who you are signed in as" },
  { href: "/dashboard/limits", label: "Plan", hint: "published allowances, and what is not metered" },
];

export interface ShellUser {
  name: string;
  email: string;
  role: string;
  plan_tier: string;
}

export default function AppShell({
  user,
  onSignOut,
  wide = false,
  children,
}: {
  user?: ShellUser;
  onSignOut?: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const section = SECTIONS.find((s) => s.href === pathname) ?? SECTIONS[0];

  return (
    <div className="flex w-full flex-1">
      <aside className="sticky top-0 hidden h-dvh w-[15.5rem] shrink-0 flex-col border-r border-border bg-muted md:flex">
        <Link
          href="/"
          className="flex h-14 shrink-0 items-center gap-2.5 rounded-sm border-b border-border px-5"
        >
          <WorkspaceMark />
          <span className="flex flex-col">
            <span className="font-display text-[0.95rem] font-semibold leading-none tracking-tight">
              StudioCast
            </span>
            <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.2em] text-muted-foreground">
              studio
            </span>
          </span>
        </Link>

        <nav
          aria-label="Studio sections"
          className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3"
        >
          <span className={`${EYEBROW} px-2 pb-2 pt-1`}>sections</span>
          {SECTIONS.map((s) => (
            <SectionLink key={s.href} href={s.href} active={s.href === pathname} rail>
              {s.label}
            </SectionLink>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border p-3">
          {user ? (
            <>
              <div className="flex items-center gap-2.5 px-1">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/10 font-mono text-[10px] font-medium uppercase"
                >
                  {initials(user.name || user.email)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[0.8125rem] font-medium leading-tight">
                    {user.name || user.email}
                  </span>
                  <span className="truncate font-mono text-[9px] tracking-[0.04em] text-muted-foreground">
                    {user.email}
                  </span>
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
                <Badge
                  variant="outline"
                  className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                >
                  {user.role}
                </Badge>
                <Badge
                  variant="secondary"
                  className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground"
                >
                  {user.plan_tier} plan
                </Badge>
              </div>
              {onSignOut && (
                <Button
                  onClick={onSignOut}
                  variant="ghost"
                  size="sm"
                  className="mt-2 h-8 w-full justify-start px-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground"
                >
                  Sign out
                </Button>
              )}
            </>
          ) : (
            <SignedOutFooter />
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-4 px-5 sm:px-7">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-sm md:hidden">
              <WorkspaceMark />
              <span className="font-display text-[0.95rem] font-semibold tracking-tight">
                StudioCast
              </span>
            </Link>

            <div className="hidden min-w-0 items-baseline gap-3 md:flex">
              <h1 className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
                {section.label}
              </h1>
              <span className={`hidden truncate ${EYEBROW} lg:block`}>{section.hint}</span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {user ? (
                <>
                  <span className="hidden max-w-[16rem] truncate font-mono text-[10px] tracking-[0.04em] text-muted-foreground sm:block">
                    {user.email}
                  </span>
                  <Badge
                    variant="outline"
                    className="font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground md:hidden"
                  >
                    {user.role}
                  </Badge>
                  {onSignOut && (
                    <Button
                      onClick={onSignOut}
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground md:hidden"
                    >
                      Sign out
                    </Button>
                  )}
                </>
              ) : (
                <SignedOutHeader />
              )}
            </div>
          </div>

          <nav
            aria-label="Studio sections"
            className="flex gap-1 overflow-x-auto border-t border-border px-4 py-1.5 md:hidden"
          >
            {SECTIONS.map((s) => (
              <SectionLink key={s.href} href={s.href} active={s.href === pathname}>
                {s.label}
              </SectionLink>
            ))}
          </nav>
        </header>

        {wide ? (
          <main className="flex-1">{children}</main>
        ) : (
          <main className="flex-1 px-5 py-6 sm:px-7 sm:py-8">
            <div key={pathname} className="cue-in mx-auto flex w-full max-w-5xl flex-col gap-5">
              {children}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

function SignedOutFooter() {
  return (
    <div className="flex flex-col gap-2 px-1">
      <Show when="signed-in">
        <div className="flex items-center gap-2.5">
          <UserButton appearance={{ elements: { avatarBox: "size-7" } }} userProfileMode="modal" />
          <Link
            href="/dashboard"
            className="rounded-sm font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
          >
            your studio
          </Link>
        </div>
      </Show>
      <Show when="signed-out">
        <p className="pb-1 text-[0.75rem] leading-relaxed text-muted-foreground">
          The console runs without an account. Sign in to keep the scenes you publish.
        </p>
        <SignInButton>
          <Button variant="outline" size="sm" className="h-8 w-full rounded-full px-3">
            Sign in
          </Button>
        </SignInButton>
        <SignUpButton>
          <Button size="sm" className="h-8 w-full rounded-full px-3">
            Sign up
          </Button>
        </SignUpButton>
      </Show>
    </div>
  );
}

function SignedOutHeader() {
  return (
    <>
      <Show when="signed-in">
        <UserButton appearance={{ elements: { avatarBox: "size-7" } }} userProfileMode="modal" />
      </Show>
      <Show when="signed-out">
        <SignInButton>
          <Button variant="ghost" size="sm" className="h-8 rounded-full px-3">
            Sign in
          </Button>
        </SignInButton>
        <SignUpButton>
          <Button size="sm" className="hidden h-8 rounded-full px-3.5 sm:inline-flex">
            Sign up
          </Button>
        </SignUpButton>
      </Show>
    </>
  );
}

function SectionLink({
  href,
  active,
  rail = false,
  children,
}: {
  href: string;
  active: boolean;
  rail?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative shrink-0 rounded-md text-[0.8125rem] transition-colors ${
        rail ? "py-2 pl-4 pr-3" : "px-3 py-1.5"
      } ${
        active
          ? `font-medium text-foreground ${rail ? "bg-background" : "bg-secondary"}`
          : `text-muted-foreground hover:text-foreground ${
              rail ? "hover:bg-background/60" : "hover:bg-secondary/60"
            }`
      }`}
    >
      {rail && (
        <span
          aria-hidden="true"
          className={`absolute inset-y-1.5 left-0 w-[2px] rounded-full ${
            active ? "bg-held" : "bg-transparent"
          }`}
        />
      )}
      {children}
    </Link>
  );
}

function initials(label: string): string {
  const parts = label.replace(/@.*/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
