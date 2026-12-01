import { describe, expect, it } from "vitest";
import { calculateEquipmentCaution } from "@/lib/booking-creation";
import { sanitizeAdminCallbackUrl } from "@/lib/auth";
import {
  buildWhatsAppQuoteRequestMessage,
  formatWhatsAppPhone,
} from "@/lib/whatsapp";

describe("booking-creation, whatsapp & auth helpers", () => {
  it("calcule la caution matériel à 25% de la valeur de remplacement (ou 5x prix unitaire)", () => {
    expect(calculateEquipmentCaution(100, 20000, 1500)).toBe(500000);
    expect(calculateEquipmentCaution(10, null, 1000)).toBe(12500);
  });

  it("normalise les numéros ivoiriens et internationaux pour WhatsApp", () => {
    expect(formatWhatsAppPhone("+225 05 00 11 22 33")).toBe("2250500112233");
    expect(formatWhatsAppPhone("05 00 11 22 33")).toBe("2250500112233");
    expect(formatWhatsAppPhone("002250700000001")).toBe("2250700000001");
    expect(formatWhatsAppPhone("123")).toBeNull();
  });

  it("génère le message WhatsApp de devis avec acompte de 50%", () => {
    const msg = buildWhatsAppQuoteRequestMessage({
      reference: "PLZ-261201-1234",
      clientName: "Claire Bamba",
      resources: [{ name: "Grande Salle Impériale PLAZA", price: 1000000 }],
      startDate: "2026-12-10T00:00:00.000Z",
      endDate: "2026-12-11T00:00:00.000Z",
      totalAmount: 1000000,
      depositPaid: 0,
      cautionPaid: 250000,
    });

    expect(msg).toContain("50%");
    expect(msg).toContain("500");
    expect(msg).toContain("PLZ-261201-1234");
  });

  it("bloque les tentatives d'Open Redirect et les routes interdites au rôle dans sanitizeAdminCallbackUrl", () => {
    expect(sanitizeAdminCallbackUrl("https://evil.com", "ADMIN")).toBe("/admin");
    expect(sanitizeAdminCallbackUrl("//evil.com/admin", "ADMIN")).toBe(
      "/admin"
    );
    expect(sanitizeAdminCallbackUrl("/admin/billing", "RECEPTIONIST")).toBe(
      "/admin/calendar"
    );
    expect(sanitizeAdminCallbackUrl("/admin/inventory", "STOCK_MANAGER")).toBe(
      "/admin/inventory"
    );
    expect(sanitizeAdminCallbackUrl("/admin/billing", "ADMIN")).toBe(
      "/admin/billing"
    );
  });
});
