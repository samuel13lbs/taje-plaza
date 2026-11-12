import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { BillingDashboardClient } from "@/components/admin/BillingDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminBillingPage() {
  const session = await getAdminSession();
  if (!session || session.role !== "ADMIN") {
    redirect(
      "/forbidden?from=/admin/billing&reason=" +
        encodeURIComponent(
          "Le tableau de bord financier est strictement réservé au rôle ADMIN."
        )
    );
  }

  const { reservations, usingFallbackData } =
    await getReservationsAndResources();

  return (
    <BillingDashboardClient
      initialReservations={reservations}
      usingFallbackData={usingFallbackData}
    />
  );
}
