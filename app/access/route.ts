import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE_NAME, createSessionCookieValue, SESSION_TTL_SECONDS, toolAccessUnavailable, verifyWordPressAccessToken } from "@/lib/protected-access";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  if (!token) {
    return noStoreRedirect("/access-denied");
  }

  const verified = await verifyWordPressAccessToken(token);

  if (!verified.ok) {
    return noStoreRedirect("/access-denied");
  }

  const session = await createSessionCookieValue(verified.value, token);
  if (session.state === "unavailable") return toolAccessUnavailable();
  if (session.state === "denied") return noStoreRedirect("/access-denied");

  const response = noStoreRedirect("/");
  response.cookies.set({
    name: ACCESS_COOKIE_NAME,
    value: session.value,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS
  });

  return response;
}

function noStoreRedirect(path: "/" | "/access-denied") {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: path,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer"
    }
  });
}
