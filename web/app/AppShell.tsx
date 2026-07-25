"use client";

import { Show, SignInButton, SignUpButton, UserButton, useUser } from "@clerk/nextjs";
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
const GROUPS = [
  {
    label: "workspace",
    items: [
      { href: "/studio", label: "Console" },
    ],
  },
  {
    label: "published",
    items: [
      { href: "/dashboard", label: "Overview" },
      { href: "/dashboard/scenes", label: "Scenes" },
      { href: "/dashboard/pipelines", label: "Pipelines" },
      { href: "/dashboard/quality", label: "Quality" },
    ],
  },
  {
    label: "account",
    items: [
      { href: "/dashboard/profile", label: "Profile" },
      { href: "/dashboard/limits", label: "Plan" },
    ],
  },
];

export const SECTIONS = GROUPS.flatMap((g) => g.items);

export interface ShellUser {
  name: string;
  email: string;
  image_url: string;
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

        <nav aria-label="Studio sections" className="flex flex-1 flex-col overflow-y-auto p-3">
          {GROUPS.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5 pb-4 last:pb-0">
              <span className={`${EYEBROW} px-2 pb-1.5`}>{group.label}</span>
              {group.items.map((item) => (
                <SectionLink
                  key={item.href}
                  href={item.href}
                  active={item.href === pathname}
                  rail
                >
                  {item.label}
                </SectionLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border p-3">
          {user ? (
            <>
              <div className="flex items-center gap-2.5 rounded-lg bg-background p-2 ring-1 ring-border">
                <Avatar user={user} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[0.8125rem] font-medium leading-tight">
                    {user.name || user.email}
                  </span>
                  <span className="truncate font-mono text-[9px] tracking-[0.04em] text-muted-foreground">
                    {user.role} · {user.plan_tier} plan
                  </span>
                </span>
                <UserButton
                  appearance={{ elements: { avatarBox: "size-6" } }}
                  userProfileMode="modal"
                />
              </div>
              {onSignOut && (
                <Button
                  onClick={onSignOut}
                  variant="outline"
                  size="sm"
                  className="mt-2 h-8 w-full rounded-lg text-[0.75rem]"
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

            <h1 className="hidden min-w-0 truncate font-display text-[1.0625rem] font-semibold tracking-[-0.02em] md:block">
              {section.label}
            </h1>

            <div className="flex shrink-0 items-center gap-2">
              {user ? (
                <>
                  <Badge
                    variant="outline"
                    className="hidden font-mono text-[9px] font-normal uppercase tracking-[0.14em] text-muted-foreground sm:inline-flex"
                  >
                    {user.plan_tier} plan
                  </Badge>
                  <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />
                  <UserButton
                    appearance={{ elements: { avatarBox: "size-7" } }}
                    userProfileMode="modal"
                  />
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
  const { user } = useUser();
  return (
    <div className="flex flex-col gap-2">
      <Show when="signed-in">
        <div className="flex items-center gap-2.5 rounded-lg bg-background p-2 ring-1 ring-border">
          <Avatar
            user={{
              name: user?.fullName ?? "",
              email: user?.primaryEmailAddress?.emailAddress ?? "",
              image_url: user?.imageUrl ?? "",
              role: "",
              plan_tier: "",
            }}
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[0.8125rem] font-medium leading-tight">
              {user?.fullName || user?.primaryEmailAddress?.emailAddress}
            </span>
            <Link
              href="/dashboard"
              className="truncate rounded-sm font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
            >
              your studio
            </Link>
          </span>
          <UserButton appearance={{ elements: { avatarBox: "size-6" } }} userProfileMode="modal" />
        </div>
      </Show>
      <Show when="signed-out">
        <p className="pb-1 text-[0.75rem] leading-relaxed text-muted-foreground">
          The console runs without an account. Sign in to keep the scenes you publish.
        </p>
        <SignInButton forceRedirectUrl="/dashboard">
          <Button variant="outline" size="sm" className="h-8 w-full rounded-full px-3">
            Sign in
          </Button>
        </SignInButton>
        <SignUpButton forceRedirectUrl="/dashboard">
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
        <SignInButton forceRedirectUrl="/dashboard">
          <Button variant="ghost" size="sm" className="h-8 rounded-full px-3">
            Sign in
          </Button>
        </SignInButton>
        <SignUpButton forceRedirectUrl="/dashboard">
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

function Avatar({ user }: { user: ShellUser }) {
  if (user.image_url)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.image_url}
        alt=""
        className="size-8 shrink-0 rounded-full object-cover ring-1 ring-border"
      />
    );
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/10 font-mono text-[10px] font-medium uppercase"
    >
      {initials(user.name || user.email)}
    </span>
  );
}

function initials(label: string): string {
  const parts = label.replace(/@.*/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
