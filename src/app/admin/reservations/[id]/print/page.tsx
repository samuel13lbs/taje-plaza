import { notFound } from "next/navigation";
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
  const { reservation } = await getReservationById(params.id);

  if (!reservation) {
    notFound();
  }

  const rawDoc = searchParams?.doc;
  const initialDoc: PrintableDocType =
    rawDoc === "contract" || rawDoc === "inventory" || rawDoc === "invoice"
      ? rawDoc
      : "contract";

  return (
    <PrintableDocumentsClient
      reservation={reservation}
      initialDoc={initialDoc}
    />
  );
}
