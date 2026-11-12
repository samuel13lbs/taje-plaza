import { getAdminSession } from "@/lib/auth";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import {
  AdminShell,
  SearchableReservationSummary,
} from "@/components/admin/AdminShell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAdminSession();
  let searchableReservations: SearchableReservationSummary[] = [];

  if (
    session &&
    (session.role === "ADMIN" || session.role === "RECEPTIONIST")
  ) {
    try {
      const { reservations } = await getReservationsAndResources();
      searchableReservations = reservations.map((r) => {
        const firstDate = r.items[0]?.startDate || r.createdAt;
        return {
          id: r.id,
          reference: r.reference,
          clientName: `${r.user.firstName} ${r.user.lastName}`.trim(),
          companyName: r.user.companyName,
          phone: r.user.phone,
          status: r.status,
          startDateLabel: new Date(firstDate).toLocaleDateString("fr-FR"),
        };
      });
    } catch {
      searchableReservations = [];
    }
  }

  return (
    <AdminShell
      session={session}
      searchableReservations={searchableReservations}
    >
      {children}
    </AdminShell>
  );
}
