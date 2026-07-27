"use client";

import { SignUpButton, UserButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WorkspaceMark from "@/components/WorkspaceMark";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "/studio", label: "Studio" },
  { href: "/explore", label: "Explore" },
];

const SHELL_ROUTES = ["/studio", "/dashboard"];

export default function SiteNav() {
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  if (SHELL_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) return null;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const overHero = pathname === "/";
  return (
    <header
      className={
        overHero
          ? "absolute inset-x-0 top-0 z-40 text-white"
          : "sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md"
      }
    >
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
              <Tab
                key={link.href}
                href={link.href}
                active={isActive(link.href)}
                onDark={overHero}
              >
                {link.label}
              </Tab>
            ))}
            {isSignedIn && (
              <Tab href="/dashboard" active={isActive("/dashboard")} onDark={overHero}>
                Dashboard
              </Tab>
            )}
          </div>

          {isLoaded && (
            <>
              <span
                aria-hidden="true"
                className={`hidden h-5 w-px sm:block ${overHero ? "bg-white/20" : "bg-border"}`}
              />
              {isSignedIn ? (
                <UserButton appearance={{ elements: { avatarBox: "size-8" } }} />
              ) : (
                <SignUpButton forceRedirectUrl="/dashboard">
                  <Button size="sm" className="h-8 rounded-full px-3.5">
                    Get started
                  </Button>
                </SignUpButton>
              )}
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

function Tab({
  href,
  active,
  onDark = false,
  children,
}: {
  href: string;
  active: boolean;
  onDark?: boolean;
  children: React.ReactNode;
}) {
  const tone = onDark
    ? active
      ? "border-held font-medium text-white"
      : "border-transparent text-white/65 hover:text-white"
    : active
      ? "border-held font-medium text-foreground"
      : "border-transparent text-muted-foreground hover:text-foreground";
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-sm border-b-2 px-2 pb-3.5 pt-1 text-sm transition-colors sm:px-3 ${tone}`}
    >
      {children}
    </Link>
  );
}
