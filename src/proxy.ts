import type { NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { auth } from "@/lib/auth/server";

/**
 * Redirect-only gate (prompt §6). This is NOT authorization: pages, server actions
 * and route handlers re-check with requireUser()/requireAdmin().
 */
const neonAuth = auth.middleware({ loginUrl: "/auth/sign-in" });

export default async function proxy(request: NextRequest) {
  const response = await neonAuth(request);
  const location = response.headers.get("location");
  if (location) {
    const target = new URL(location, request.url);
    if (target.origin === request.nextUrl.origin && target.pathname === "/auth/sign-in" && !target.searchParams.has("next")) {
      // The library copies the original query onto the login URL; keep only our own ?next=.
      const next = safeNext(request.nextUrl.pathname + request.nextUrl.search);
      const login = new URL("/auth/sign-in", request.url);
      login.searchParams.set("next", next);
      response.headers.set("location", login.toString());
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/account/:path*",
    "/wishlist",
    "/checkout/:path*",
    "/admin/:path*",
    // Google OAuth returns with ?neon_auth_session_verifier=… on any page; the middleware exchanges it for a session.
    {
      source: "/((?!api/|_next/static|_next/image|icon.svg|placeholders/).*)",
      has: [{ type: "query", key: "neon_auth_session_verifier" }],
    },
  ],
};
