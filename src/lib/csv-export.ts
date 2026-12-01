import { SerializedReservation } from "@/lib/fallback-data";

/**
 * Échappe une cellule CSV (séparateur `;`, guillemets doublés) et neutralise
 * l'injection de formules Excel (`=`, `+`, `-`, `@` en début de chaîne).
 */
export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "0";
  }

  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  if (/[;"\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

const BILLING_CSV_HEADERS = [
  "Reference",
  "DateCreation",
  "Statut",
  "Client",
  "Societe",
  "Telephone",
  "Espaces",
  "TotalFacture",
  "TotalEncaisse",
  "SoldeRestant",
  "CautionDeposee",
  "TotalCasses",
  "CautionRestituee",
  "Remboursements",
];

/**
 * Génère un export CSV comptable complet (UTF-8 BOM + séparateur `;` compatible Excel FR).
 */
export function buildBillingCsv(
  reservations: SerializedReservation[]
): string {
  const rows: string[] = [BILLING_CSV_HEADERS.join(";")];

  for (const res of reservations) {
    const remaining = Math.max(0, res.totalAmount - res.depositPaid);
    const totalDamages = res.damageReports.reduce(
      (sum, dr) => sum + dr.deductedAmount,
      0
    );
    const settlements = res.settlements || [];
    const cautionRefunded = settlements
      .filter((s) => s.type === "CAUTION_REFUND")
      .reduce((sum, s) => sum + s.amount, 0);
    const paymentRefunded = settlements
      .filter((s) => s.type === "PAYMENT_REFUND")
      .reduce((sum, s) => sum + s.amount, 0);

    const clientFullName = `${res.user.firstName} ${res.user.lastName}`.trim();
    const spaces = res.items.map((i) => i.resourceName).join(" | ");
    const createdDate = new Date(res.createdAt).toLocaleDateString("fr-FR");

    const cells = [
      escapeCsvCell(res.reference),
      escapeCsvCell(createdDate),
      escapeCsvCell(res.status),
      escapeCsvCell(clientFullName),
      escapeCsvCell(res.user.companyName || ""),
      escapeCsvCell(res.user.phone),
      escapeCsvCell(spaces),
      escapeCsvCell(res.totalAmount),
      escapeCsvCell(res.depositPaid),
      escapeCsvCell(remaining),
      escapeCsvCell(res.cautionPaid),
      escapeCsvCell(totalDamages),
      escapeCsvCell(cautionRefunded),
      escapeCsvCell(paymentRefunded),
    ];

    rows.push(cells.join(";"));
  }

  return `\uFEFF${rows.join("\r\n")}`;
}
