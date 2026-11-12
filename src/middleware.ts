import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifyAdminSessionToken,
} from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!pathname.startsWith("/admin") && !pathname.startsWith("/staff")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifyAdminSessionToken(token);

  // Si l'utilisateur est sur /admin/login et possède déjà une session active -> redirige vers /admin
  if (pathname === "/admin/login") {
    if (session) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    return NextResponse.next();
  }

  // Toute route /admin/* ou /staff/* exige une session valide d'un membre du personnel
  if (!session) {
    const loginUrl = new URL("/admin/login", request.url);
    const fullTarget = `${pathname}${search || ""}`;
    loginUrl.searchParams.set("callbackUrl", fullTarget);
    return NextResponse.redirect(loginUrl);
  }

  // En-têtes de sécurité supplémentaires sur tout le Back-Office et l'Espace Terrain
  const response = NextResponse.next();
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/staff", "/staff/:path*"],
};
