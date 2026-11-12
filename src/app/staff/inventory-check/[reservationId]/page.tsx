import { notFound } from "next/navigation";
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
  const { reservation, usingFallbackData } = await getReservationById(
    params.reservationId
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
