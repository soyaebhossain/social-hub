import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "sh_session";
/** Pages anyone may open without signing in. */
const PUBLIC_PAGES = ["/login", "/setup", "/invite/", "/connect/", "/forgot", "/reset/", "/offline", "/privacy", "/data-deletion", "/terms"];

function hostOf(url: string | undefined, fallback: string) {
  try {
    return new URL(url || fallback).host;
  } catch {
    return new URL(fallback).host;
  }
}

/**
 * 1) When PUBLIC_BASE_URL points at a tunnel (e.g. cloudflared) so Threads/Blogger can
 *    fetch media, only media files may be reachable through it — never the app.
 * 2) Pages need a session cookie; without one, go to /login. (API routes check the
 *    session themselves and answer 401.)
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isMedia = request.method === "GET" && pathname.startsWith("/api/media/");

  if (process.env.PUBLIC_BASE_URL) {
    const appHost = hostOf(process.env.APP_URL, "http://localhost:3005");
    if (hostOf(process.env.PUBLIC_BASE_URL, "http://localhost:3005") !== appHost) {
      const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host")].filter(Boolean);
      if (!hosts.every((h) => h === appHost) && !isMedia) return new NextResponse("Not found", { status: 404 });
    }
  }

  const isPage = !pathname.startsWith("/api/") && !pathname.startsWith("/_next/") && !/\.[a-z0-9]+$/i.test(pathname);
  if (isPage && !PUBLIC_PAGES.some((p) => pathname.startsWith(p)) && !request.cookies.get(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}
