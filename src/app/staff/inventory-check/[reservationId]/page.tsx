import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { getRoleCapabilities } from "@/lib/rbac";
import { getReservationById } from "@/lib/reservations-queries";
import { StaffInventoryCheckClient } from "@/components/staff/StaffInventoryCheckClient";

export const dynamic = "force-dynamic";

interface StaffInventoryCheckPageProps {
  params: {
    reservationId: string;
  };
}

export default async function StaffInventoryCheckDetailPage({
  params,
}: StaffInventoryCheckPageProps) {
  const session = await getAdminSession();
  const caps = getRoleCapabilities(session?.role);
  if (!session || !caps.canAccessStaffInventoryCheck) {
    redirect(`/forbidden?from=/staff/inventory-check/${params.reservationId}`);
  }

  const { reservation, usingFallbackData } = await getReservationById(
    params.reservationId,
    { includeConsumables: false }
  );

  if (!reservation) {
    notFound();
  }

  return (
    <StaffInventoryCheckClient
      reservation={reservation}
      usingFallbackData={usingFallbackData}
    />
  );
}
