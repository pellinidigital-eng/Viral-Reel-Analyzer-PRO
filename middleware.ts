import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, commerceEntryUrl, toolAccessUnavailable, verifySessionCookie } from "@/lib/protected-access";

const PUBLIC_PATHS = new Set(["/access", "/access-denied", "/demo"]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Anteprima interna: nei deployment Preview dei branch "claude/*" il tool è apribile senza acquisto,
  // così si può provare da telefono. Inerte in produzione (VERCEL_ENV !== "preview"); le Preview restano dietro Vercel Authentication.
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF?.startsWith("claude/")) {
    return NextResponse.next();
  }

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const cookie = request.cookies.get(ACCESS_COOKIE_NAME)?.value;

  if (!cookie) {
    return redirectToAccessDenied(request);
  }

  const verified = await verifySessionCookie(cookie);

  if (!verified.ok) {
    if (verified.reason === "grant_unavailable") return toolAccessUnavailable();
    if (verified.reason === "legacy_session" && request.method === "GET" && pathname === "/") {
      const entry = commerceEntryUrl();
      if (entry) return NextResponse.redirect(entry, { status: 303, headers: { "Cache-Control": "no-store" } });
    }
    return redirectToAccessDenied(request);
  }

  return NextResponse.next();
}

function redirectToAccessDenied(request: NextRequest) {
  const url = request.nextUrl.clone();

  url.pathname = "/access-denied";
  url.search = "";

  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"]
};
