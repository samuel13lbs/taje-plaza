import { describe, expect, it } from "vitest";
import { buildBillingCsv, escapeCsvCell } from "@/lib/csv-export";
import { SerializedReservation } from "@/lib/fallback-data";

describe("csv-export.ts", () => {
  it("échappe les cellules CSV et neutralise les formules Excel dangereuses", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(25000)).toBe("25000");
    expect(escapeCsvCell("Client; VIP")).toBe('"Client; VIP"');
    expect(escapeCsvCell('Nom "Officiel"')).toBe('"Nom ""Officiel"""');
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+1+2")).toBe("'+1+2");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
  });

  it("génère un export comptable UTF-8 BOM avec calculs financiers complets", () => {
    const sampleReservations: SerializedReservation[] = [
      {
        id: "res-test-1",
        reference: "PLZ-2026-1001",
        status: "COMPLETED",
        totalAmount: 500000,
        depositPaid: 500000,
        cautionPaid: 100000,
        notes: null,
        expiresAt: null,
        createdAt: "2026-11-10T10:00:00.000Z",
        user: {
          id: "u1",
          firstName: "Awa",
          lastName: "Kone",
          email: "awa@plaza.ci",
          phone: "+225 07 00 11 22",
          isCompany: true,
          companyName: "Event Pro; CI",
          taxId: null,
        },
        items: [
          {
            id: "item-1",
            resourceId: "res-salle",
            resourceName: "Grande Salle Plaza",
            resourceType: "VENUE",
            startDate: "2026-11-15T00:00:00.000Z",
            endDate: "2026-11-16T00:00:00.000Z",
            price: 500000,
          },
        ],
        equipments: [],
        damageReports: [
          {
            id: "dr-1",
            reservationId: "res-test-1",
            inventoryItemId: "eq-1",
            itemName: "Verre à vin",
            brokenQty: 2,
            lostQty: 0,
            deductedAmount: 15000,
            notes: null,
            createdAt: "2026-11-16T12:00:00.000Z",
          },
        ],
        settlements: [
          {
            id: "st-1",
            reservationId: "res-test-1",
            type: "CAUTION_REFUND",
            amount: 85000,
            paymentMethod: "CASH",
            reference: "RET-01",
            notes: null,
            processedBy: "Admin PLAZA",
            settledAt: "2026-11-16T14:00:00.000Z",
          },
          {
            id: "st-2",
            reservationId: "res-test-1",
            type: "PAYMENT_REFUND",
            amount: 50000,
            paymentMethod: "MOBILE_MONEY",
            reference: null,
            notes: null,
            processedBy: "Admin PLAZA",
            settledAt: "2026-11-16T15:00:00.000Z",
          },
        ],
        invoices: [],
      },
    ];

    const csv = buildBillingCsv(sampleReservations);
    expect(csv.startsWith("\uFEFFReference;DateCreation;Statut;")).toBe(true);

    const lines = csv.replace(/^\uFEFF/, "").split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("PLZ-2026-1001");
    expect(lines[1]).toContain('"Event Pro; CI"');
    expect(lines[1]).toContain(";500000;500000;0;100000;15000;85000;50000");
  });
});
