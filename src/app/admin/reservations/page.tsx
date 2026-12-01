import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import {
  getPaginatedReservations,
  getResourcesWithActiveBlocks,
} from "@/lib/reservations-queries";
import { ReservationsDashboard } from "@/components/admin/ReservationsDashboard";

export const dynamic = "force-dynamic";

interface AdminReservationsPageProps {
  searchParams?: {
    page?: string;
    status?: string;
    q?: string;
    view?: string;
  };
}

export default async function AdminReservationsPage({
  searchParams,
}: AdminReservationsPageProps) {
  const session = await getAdminSession();
  if (
    !session ||
    (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")
  ) {
    redirect("/forbidden?from=/admin/reservations");
  }

  const page = Math.max(1, parseInt(searchParams?.page || "1", 10) || 1);
  const status = searchParams?.status || "ALL";
  const search = searchParams?.q || "";
  const defaultView = searchParams?.view === "LIST" ? "LIST" : "CALENDAR";

  const [paged, resourcesResult] = await Promise.all([
    getPaginatedReservations({
      page,
      pageSize: 20,
      status,
      search,
    }),
    getResourcesWithActiveBlocks(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
          Planning &amp; Dossiers Clients
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Pilotage des Réservations &amp; Occupation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Visualisez le calendrier des mariages et séjours en chambres,
          enregistrez les acomptes clients et éditez les fiches de sortie du
          matériel pour l&apos;équipe logistique.
        </p>
      </div>

      <ReservationsDashboard
        reservations={paged.reservations}
        resources={resourcesResult.resources}
        usingFallbackData={
          paged.usingFallbackData || resourcesResult.usingFallbackData
        }
        defaultView={defaultView}
        pagination={{
          page: paged.page,
          pageSize: paged.pageSize,
          totalCount: paged.totalCount,
          totalPages: paged.totalPages,
          totalAllCount: paged.totalAllCount,
          pendingCount: paged.pendingCount,
          confirmedCount: paged.confirmedCount,
          initialStatus: status,
          initialQuery: search,
        }}
      />
    </div>
  );
}
