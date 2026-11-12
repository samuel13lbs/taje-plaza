import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifyAdminSessionToken,
} from "@/lib/auth";
import { evaluateRouteAccess, getDefaultHomeForRole } from "@/lib/rbac";

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  const isLoginRoute = pathname === "/login" || pathname === "/admin/login";
  const isProtectedArea =
    pathname.startsWith("/admin") || pathname.startsWith("/staff");

  if (!isLoginRoute && !isProtectedArea) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifyAdminSessionToken(token);

  // Ancienne route /admin/login -> redirige vers la route canonique /login
  if (pathname === "/admin/login") {
    if (session) {
      return NextResponse.redirect(
        new URL(getDefaultHomeForRole(session.role), request.url)
      );
    }
    const targetLogin = new URL("/login", request.url);
    const cb = searchParams.get("callbackUrl");
    if (cb) {
      targetLogin.searchParams.set("callbackUrl", cb);
    }
    return NextResponse.redirect(targetLogin);
  }

  // Si l'utilisateur est sur /login et possède déjà une session active -> redirige vers son espace par rôle
  if (pathname === "/login") {
    if (session) {
      return NextResponse.redirect(
        new URL(getDefaultHomeForRole(session.role), request.url)
      );
    }
    return applySecurityHeaders(NextResponse.next());
  }

  // Toute route /admin/* ou /staff/* exige une session valide d'un membre du personnel (non CLIENT)
  if (!session) {
    const loginUrl = new URL("/login", request.url);
    const fullTarget = `${pathname}${search || ""}`;
    loginUrl.searchParams.set("callbackUrl", fullTarget);
    return NextResponse.redirect(loginUrl);
  }

  // Contrôle d'accès strict par rôle (RBAC)
  const access = evaluateRouteAccess(session.role, pathname, searchParams);

  if (!access.allowed) {
    const forbiddenUrl = new URL("/forbidden", request.url);
    forbiddenUrl.searchParams.set("from", `${pathname}${search || ""}`);
    if (access.reason) {
      forbiddenUrl.searchParams.set("reason", access.reason);
    }
    return applySecurityHeaders(
      NextResponse.rewrite(forbiddenUrl, { status: 403 })
    );
  }

  if (access.redirectTo) {
    return NextResponse.redirect(new URL(access.redirectTo, request.url));
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/login", "/admin", "/admin/:path*", "/staff", "/staff/:path*"],
};
