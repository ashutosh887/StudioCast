"use client";

import { usePathname } from "next/navigation";

export default function AppShell({
  wide = false,
  children,
}: {
  wide?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex w-full flex-1 flex-col">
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
  );
}
