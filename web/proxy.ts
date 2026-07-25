/**
 * Clerk runs here because Next 16 renamed the middleware convention to `proxy`.
 *
 * Everything stays public by default: the marketing site, /studio, /scene and /explore carry the
 * 90-second demo and must never meet a login wall. Only /dashboard is gated, and the API proxy
 * under /api/db passes through untouched so the browser's own bearer reaches FastAPI.
 */

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isStudioSurface = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isStudioSurface(req)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
