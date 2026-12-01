import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { getReservationById } from "@/lib/reservations-queries";
import {
  PrintableDocumentsClient,
  PrintableDocType,
} from "@/components/admin/PrintableDocumentsClient";

export const dynamic = "force-dynamic";

interface PrintReservationPageProps {
  params: {
    id: string;
  };
  searchParams?: {
    doc?: string;
  };
}

export default async function AdminReservationPrintPage({
  params,
  searchParams,
}: PrintReservationPageProps) {
  const session = await getAdminSession();
  if (!session) {
    redirect(`/login?callbackUrl=/admin/reservations/${params.id}/print`);
  }

  const rawDoc = searchParams?.doc;

  // Le rôle STOCK_MANAGER n'a accès qu'à la Fiche de Sortie Matériel (?doc=inventory)
  if (
    session.role === "STOCK_MANAGER" &&
    (rawDoc === "contract" || rawDoc === "invoice")
  ) {
    redirect(
      `/forbidden?from=/admin/reservations/${params.id}/print?doc=${rawDoc}&reason=` +
        encodeURIComponent(
          "Le gestionnaire de stock (STOCK_MANAGER) n'a accès qu'à la Fiche de Sortie Matériel, pas aux contrats ni aux factures."
        )
    );
  }

  const { reservation } = await getReservationById(params.id, {
    includeConsumables: false,
  });

  if (!reservation) {
    notFound();
  }

  const initialDoc: PrintableDocType =
    session.role === "STOCK_MANAGER"
      ? "inventory"
      : rawDoc === "contract" || rawDoc === "inventory" || rawDoc === "invoice"
      ? rawDoc
      : "contract";

  return (
    <PrintableDocumentsClient
      reservation={reservation}
      initialDoc={initialDoc}
      userRole={session.role}
    />
  );
}
