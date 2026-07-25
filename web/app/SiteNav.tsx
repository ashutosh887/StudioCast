"use client";

import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WorkspaceMark from "@/components/WorkspaceMark";
import { Button } from "@/components/ui/button";

/**
 * The public header. The working surface brings its own shell and account header, so this one steps
 * aside under /studio and /dashboard rather than stacking two headers. Both stay reachable signed
 * out, because the demo path must never meet a login wall.
 */
const LINKS = [
  { href: "/studio", label: "Studio" },
  { href: "/explore", label: "Explore" },
];

const SHELL_ROUTES = ["/studio", "/dashboard"];

export default function SiteNav() {
  const pathname = usePathname();
  if (SHELL_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) return null;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <nav className="page-shell flex items-center justify-between gap-4 py-3.5">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-sm text-[0.95rem] font-semibold tracking-tight"
        >
          <WorkspaceMark />
          <span className="font-display">StudioCast</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="-mb-3.5 flex items-center gap-1 sm:gap-2">
            {LINKS.map((link) => (
              <Tab key={link.href} href={link.href} active={isActive(link.href)}>
                {link.label}
              </Tab>
            ))}
            <Show when="signed-in">
              <Tab href="/dashboard" active={isActive("/dashboard")}>
                Dashboard
              </Tab>
            </Show>
          </div>

          <Show when="signed-in">
            <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />
            <UserButton
              appearance={{ elements: { avatarBox: "size-7" } }}
              userProfileMode="modal"
            />
          </Show>

          <Show when="signed-out">
            <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />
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
        </div>
      </nav>
    </header>
  );
}

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-sm border-b-2 px-2 pb-3.5 pt-1 text-sm transition-colors sm:px-3 ${
        active
          ? "border-held font-medium text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </Link>
  );
}
