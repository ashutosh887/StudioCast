import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isStudioSurface = createRouteMatcher(["/dashboard(.*)"]);
const isPublicPitch = createRouteMatcher(["/", "/audience", "/report-card"]);

export default clerkMiddleware(async (auth, req) => {
  const { userId, redirectToSignIn } = await auth();
  if (isPublicPitch(req)) {
    if (userId) return NextResponse.redirect(new URL("/studio", req.url));
    return;
  }
  if (!isStudioSurface(req)) return;
  if (!userId) return redirectToSignIn({ returnBackUrl: req.url });
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
