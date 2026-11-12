import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { getReservationById } from "@/lib/reservations-queries";
import { ReservationDetailClient } from "@/components/admin/ReservationDetailClient";

export const dynamic = "force-dynamic";

interface ReservationDetailPageProps {
  params: {
    id: string;
  };
  searchParams?: {
    print?: string;
  };
}

export default async function AdminReservationDetailPage({
  params,
  searchParams,
}: ReservationDetailPageProps) {
  const session = await getAdminSession();
  if (!session || (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")) {
    redirect(`/forbidden?from=/admin/reservations/${params.id}`);
  }

  const { reservation, consumablesCatalog, usingFallbackData } =
    await getReservationById(params.id);

  if (!reservation) {
    notFound();
  }

  return (
    <ReservationDetailClient
      reservation={reservation}
      consumablesCatalog={consumablesCatalog}
      usingFallbackData={usingFallbackData}
      initialPrintView={searchParams?.print === "1"}
      userRole={session.role}
    />
  );
}
