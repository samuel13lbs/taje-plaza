import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { buildBillingCsv } from "@/lib/csv-export";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Accès refusé : export comptable réservé au rôle ADMIN." },
      { status: 403 }
    );
  }

  try {
    const { reservations } = await getReservationsAndResources();
    const csv = buildBillingCsv(reservations);
    const today = new Date().toISOString().split("T")[0];

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="plaza-comptabilite-${today}.csv"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Erreur export CSV comptable :", error);
    return NextResponse.json(
      { error: "Impossible de générer l'export comptable CSV." },
      { status: 500 }
    );
  }
}
