import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { getCalendarWindowData } from "@/lib/reservations-queries";
import { ReservationsDashboard } from "@/components/admin/ReservationsDashboard";

export const dynamic = "force-dynamic";

export default async function AdminCalendarPage() {
  const session = await getAdminSession();
  if (
    !session ||
    (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")
  ) {
    redirect("/forbidden?from=/admin/calendar");
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const { reservations, resources, usingFallbackData } =
    await getCalendarWindowData(windowStart, windowEnd);

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
          Planning Centralisé Anti-Surbooking
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Calendrier des Événements &amp; Occupation des Suites
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Vue chronologique de la Grande Salle Impériale et des 3 Suites
          équipées.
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
