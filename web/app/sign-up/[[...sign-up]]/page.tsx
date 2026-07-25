import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Create a StudioCast account" };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-7 px-5 py-16 sm:px-8">
      <div className="flex flex-col items-start gap-4">
        <p className="flex items-center gap-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
          <span aria-hidden="true" className="h-px w-6 bg-held" />
          new account
        </p>
        <h1 className="font-display text-[1.875rem] font-semibold leading-[1.05] tracking-[-0.03em]">
          Create your studio account
        </h1>
        <p className="leading-relaxed text-muted-foreground">
          Publish a scene and keep every verdict that cleared it in one place.
        </p>
      </div>
      <SignUp
        appearance={{
          variables: { colorPrimary: "#d1111e", borderRadius: "0.625rem" },
          elements: { rootBox: "w-full", cardBox: "w-full" },
        }}
      />
    </main>
  );
}
