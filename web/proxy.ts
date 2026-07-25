/**
 * Clerk runs here because Next 16 renamed the middleware convention to `proxy`.
 *
 * Everything stays public by default: the marketing site, /studio, /scene and /explore carry the
 * 90-second demo and must never meet a login wall. Only /dashboard is gated, and the API proxy
 * under /api/db passes through untouched so the browser's own bearer reaches FastAPI.
 *
 * The gate redirects rather than calling `auth.protect()`, which rewrites to a 404 so a protected
 * route cannot be probed. On localhost Clerk's dev-browser handshake happened to redirect anyway, so
 * the 404 only showed up on the deployed domain.
 */

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isStudioSurface = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (!isStudioSurface(req)) return;
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn({ returnBackUrl: req.url });
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
