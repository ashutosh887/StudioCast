import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

/**
 * Same frame as /sign-in: the page-shell inset so the header never changes width, and a top aligned
 * column with reserved height so mounting the Clerk card only extends downward. Theming comes from
 * the provider appearance in the layout, so nothing is restated here.
 */
export const metadata: Metadata = { title: "Create a StudioCast account" };

export default function SignUpPage() {
  return (
    <main className="w-full flex-1">
      <div className="page-shell py-14 sm:py-20">
        <div className="mx-auto flex w-full max-w-md flex-col gap-8">
          <div className="flex flex-col items-start gap-4">
            <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              <span aria-hidden="true" className="h-px w-6 bg-primary" />
              new account
            </p>
            <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
              Create your studio account
            </h1>
            <p className="leading-relaxed text-muted-foreground">
              Publish a scene and keep every verdict that cleared it in one place.
            </p>
          </div>
          <div className="min-h-[22rem] border-t border-border pt-8">
            <SignUp appearance={{ elements: { rootBox: "w-full", cardBox: "w-full max-w-none" } }} />
          </div>
        </div>
      </div>
    </main>
  );
}
