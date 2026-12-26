import { NextResponse, type NextRequest } from "next/server";
import {
  DEV_SESSION_COOKIE,
  DEV_UNLOCK_COOKIE,
  DEV_UNLOCK_MAX_AGE_SECONDS,
  createDevUnlockToken,
  getDevStealthPath,
  verifyDevSessionTokenEdge,
  verifyDevUnlockToken,
} from "@/lib/dev-stealth";

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

function applyDevSecurityHeaders(res: NextResponse): NextResponse {
  applySecurityHeaders(res);
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.headers.set("Cache-Control", "no-store, private, max-age=0");
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const stealthPath = getDevStealthPath();

  const devSessionToken = request.cookies.get(DEV_SESSION_COOKIE)?.value;
  const hasDevSession = await verifyDevSessionTokenEdge(devSessionToken);

  // Gerbang rahasia Developer: tidak tampil di UI publik, memasang cookie HttpOnly singkat lalu masuk ke /dev
  if (pathname === stealthPath) {
    if (hasDevSession) {
      return applyDevSecurityHeaders(
        NextResponse.redirect(new URL("/dev", request.url))
      );
    }
    const unlockToken = await createDevUnlockToken();
    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.nextUrl.protocol === "https:";
    const response = NextResponse.redirect(new URL("/dev", request.url));
    response.cookies.set(DEV_UNLOCK_COOKIE, unlockToken, {
      httpOnly: true,
      sameSite: "strict",
      secure: isHttps,
      path: "/",
      maxAge: DEV_UNLOCK_MAX_AGE_SECONDS,
    });
    return applyDevSecurityHeaders(response);
  }

  // Rute khusus Developer (/dev & /api/dev/*): balas 404 bila diakses sembarangan tanpa gerbang rahasia
  if (
    pathname === "/dev" ||
    pathname.startsWith("/dev/") ||
    pathname.startsWith("/api/dev")
  ) {
    const devUnlockToken = request.cookies.get(DEV_UNLOCK_COOKIE)?.value;
    const hasDevUnlock = await verifyDevUnlockToken(devUnlockToken);

    if (pathname.startsWith("/api/dev/auth")) {
      if (!hasDevUnlock && !hasDevSession) {
        return applyDevSecurityHeaders(
          NextResponse.json({ error: "Not found" }, { status: 404 })
        );
      }
      return applyDevSecurityHeaders(NextResponse.next());
    }

    if (pathname.startsWith("/api/dev/")) {
      if (!hasDevSession) {
        return applyDevSecurityHeaders(
          NextResponse.json({ error: "Not found" }, { status: 404 })
        );
      }
      return applyDevSecurityHeaders(NextResponse.next());
    }

    if (!hasDevSession && !hasDevUnlock) {
      return applySecurityHeaders(
        NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 })
      );
    }

    return applyDevSecurityHeaders(NextResponse.next());
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
