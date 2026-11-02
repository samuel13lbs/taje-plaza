import { getReservationsAndResources } from "@/lib/reservations-queries";
import { ReservationsDashboard } from "@/components/admin/ReservationsDashboard";

export const dynamic = "force-dynamic";

export default async function AdminReservationsPage() {
  const { reservations, resources, usingFallbackData } =
    await getReservationsAndResources();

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
        reservations={reservations}
        resources={resources}
        usingFallbackData={usingFallbackData}
        defaultView="CALENDAR"
      />
    </div>
  );
}
