import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { expireStalePendingReservations } from "@/lib/reservation-expiry";

export const dynamic = "force-dynamic";

async function isAuthorizedCronOrAdmin(request: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization")?.trim();

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  const session = await getAdminSession();
  return session?.role === "ADMIN";
}

async function handleExpireRequest(request: NextRequest) {
  const authorized = await isAuthorizedCronOrAdmin(request);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Non autorisé" },
      { status: 401 }
    );
  }

  try {
    const result = await expireStalePendingReservations();
    return NextResponse.json({
      ok: true,
      ...result,
      executedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Erreur cron expire-pending :", error);
    return NextResponse.json(
      { ok: false, error: "Échec de l'expiration des options PENDING." },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleExpireRequest(request);
}

export async function POST(request: NextRequest) {
  return handleExpireRequest(request);
}
