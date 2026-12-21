import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { auth } from "@/lib/auth/server";

/**
 * Redirect-only gate (prompt §6). This is NOT authorization: pages, server actions
 * and route handlers re-check with requireUser()/requireAdmin().
 *
 * Runs on every page, not only the protected ones: Neon Auth's signed session cache cookie
 * lives 5 minutes, and only a proxy (or route handler) may write cookies. Without this, a
 * signed-in visitor on a public page after 5 minutes made auth.getSession() try to refresh
 * the cookie during render ("Cookies can only be modified in a Server Action…"), and the
 * bag failed to load. On public pages a missing session simply passes through.
 */
const neonAuth = auth.middleware({ loginUrl: "/auth/sign-in" });

const PROTECTED = /^\/(?:account|checkout|admin)(?:\/|$)|^\/wishlist\/?$/;

/** Pass the request on, with cookies the auth library just set visible to this render too. */
function passThrough(request: NextRequest, from: Response): NextResponse {
  const setCookies = from.headers.getSetCookie();
  for (const sc of setCookies) {
    const pair = sc.split(";", 1)[0];
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const expired = /;\s*max-age=0(?:;|$)/i.test(sc) || value === "";
    if (expired) request.cookies.delete(name);
    else request.cookies.set(name, value);
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const sc of setCookies) response.headers.append("set-cookie", sc);
  return response;
}

export default async function proxy(request: NextRequest) {
  const response = await neonAuth(request);
  const location = response.headers.get("location");
  if (location) {
    const target = new URL(location, request.url);
    const toLogin = target.origin === request.nextUrl.origin && target.pathname === "/auth/sign-in";
    // Public page, signed out: no redirect, just serve it.
    if (toLogin && !PROTECTED.test(request.nextUrl.pathname)) return passThrough(request, response);
    if (toLogin && !target.searchParams.has("next")) {
      // The library copies the original query onto the login URL; keep only our own ?next=.
      const next = safeNext(request.nextUrl.pathname + request.nextUrl.search);
      const login = new URL("/auth/sign-in", request.url);
      login.searchParams.set("next", next);
      response.headers.set("location", login.toString());
    }
    return response; // login redirect, or the OAuth verifier exchange
  }
  return passThrough(request, response);
}

export const config = {
  matcher: [
    // Pages only: API routes (incl. /api/auth), Next internals, metadata files and static assets skip it.
    "/((?!api/|_next/static|_next/image|icon.svg|robots.txt|sitemap.xml|placeholders/|.*\\.(?:svg|png|jpg|jpeg|webp|avif|ico|txt|xml)$).*)",
  ],
};
