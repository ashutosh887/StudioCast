"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/studio", label: "Studio" },
  { href: "/explore", label: "Explore" },
  { href: "/dashboard", label: "Dashboard" },
];

const MARK_BARS = ["h-2.5", "h-1", "h-3"];

export default function SiteNav() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-sm text-[0.95rem] font-semibold tracking-tight"
        >
          <span aria-hidden="true" className="flex h-4 items-end gap-[2px]">
            {MARK_BARS.map((height, i) => (
              <span
                key={i}
                className={`w-[3px] rounded-[1px] ${height} ${
                  i === 1 ? "bg-held" : "bg-foreground/35"
                }`}
              />
            ))}
          </span>
          <span className="font-display">StudioCast</span>
        </Link>

        <div className="-mb-3.5 flex items-center gap-1 sm:gap-2">
          {LINKS.map((link) => {
            const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-sm border-b-2 px-2 pb-3.5 pt-1 text-sm transition-colors sm:px-3 ${
                  active
                    ? "border-held font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
