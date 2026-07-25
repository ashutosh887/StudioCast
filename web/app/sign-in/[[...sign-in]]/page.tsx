import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

/**
 * The form is top aligned rather than centred so mounting the Clerk card only extends the column
 * downward: nothing above it moves once the widget resolves, and the reserved height keeps the page
 * from growing under the fold as it loads.
 */
export const metadata: Metadata = { title: "Sign in to StudioCast" };

export default function SignInPage() {
  return (
    <main className="w-full flex-1">
      <div className="page-shell py-14 sm:py-20">
        <div className="mx-auto flex w-full max-w-md flex-col gap-8">
          <div className="flex flex-col items-start gap-4">
            <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              <span aria-hidden="true" className="h-px w-6 bg-primary" />
              your studio
            </p>
            <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
              Sign in to see what you have published
            </h1>
            <p className="leading-relaxed text-muted-foreground">
              Every scene you published, with the listen-back QC that cleared it.
            </p>
          </div>
          <div className="min-h-[22rem] border-t border-border pt-8">
            <SignIn appearance={{ elements: { rootBox: "w-full", cardBox: "w-full max-w-none" } }} />
          </div>
        </div>
      </div>
    </main>
  );
}
