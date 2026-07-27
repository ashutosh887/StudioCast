import { NextResponse, type NextRequest } from "next/server";

const CLOSED = /^\/(dashboard|series|sign-in|sign-up|api\/mode)(\/|$)/;

export default function proxy(req: NextRequest) {
  if (CLOSED.test(req.nextUrl.pathname)) {
    return NextResponse.rewrite(new URL("/closed", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
