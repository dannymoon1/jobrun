import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap first gate: bounce visitors with no session cookie away from private
 * areas. This is a convenience only; real authorization happens on the server
 * (requireArea / access checks) for every page, action and route handler.
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(req: NextRequest) {
  const hasSession = SESSION_COOKIES.some((n) => req.cookies.has(n));
  if (!hasSession) {
    const url = new URL("/signin", req.url);
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/company/:path*", "/admin/:path*", "/onboarding", "/account/:path*"],
};
