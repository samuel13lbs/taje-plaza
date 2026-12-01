import { describe, expect, it } from "vitest";
import {
  calculateResourceStayPricing,
  computeDurationDays,
  isWeekendDayUtc,
} from "@/lib/pricing";

describe("pricing.ts", () => {
  it("calcule la durée minimale d'un séjour à 1 jour", () => {
    const start = new Date("2026-11-10T00:00:00.000Z");
    const same = new Date("2026-11-10T00:00:00.000Z");
    const threeDaysLater = new Date("2026-11-13T00:00:00.000Z");

    expect(computeDurationDays(start, same)).toBe(1);
    expect(computeDurationDays(start, threeDaysLater)).toBe(3);
  });

  it("identifie correctement vendredi, samedi et dimanche en UTC", () => {
    expect(isWeekendDayUtc(new Date("2026-11-12T00:00:00.000Z"))).toBe(false); // Jeudi
    expect(isWeekendDayUtc(new Date("2026-11-13T00:00:00.000Z"))).toBe(true); // Vendredi
    expect(isWeekendDayUtc(new Date("2026-11-14T00:00:00.000Z"))).toBe(true); // Samedi
    expect(isWeekendDayUtc(new Date("2026-11-15T00:00:00.000Z"))).toBe(true); // Dimanche
    expect(isWeekendDayUtc(new Date("2026-11-16T00:00:00.000Z"))).toBe(false); // Lundi
  });

  it("applique uniquement basePrice en semaine", () => {
    const res = calculateResourceStayPricing({
      startDate: "2026-11-10", // Mardi
      endDate: "2026-11-12", // Jeudi -> 2 nuits (Mar, Mer)
      basePrice: 65000,
      weekendPrice: 80000,
    });

    expect(res.durationDays).toBe(2);
    expect(res.weekdayCount).toBe(2);
    expect(res.weekendDayCount).toBe(0);
    expect(res.hasWeekendRateApplied).toBe(false);
    expect(res.totalPrice).toBe(130000);
  });

  it("applique le tarif mixte semaine + week-end sur une plage chevauchante", () => {
    const res = calculateResourceStayPricing({
      startDate: "2026-11-12", // Jeudi -> 3 jours : Jeu (base), Ven (we), Sam (we)
      endDate: "2026-11-15",
      basePrice: 750000,
      weekendPrice: 950000,
    });

    expect(res.durationDays).toBe(3);
    expect(res.weekdayCount).toBe(1);
    expect(res.weekendDayCount).toBe(2);
    expect(res.hasWeekendRateApplied).toBe(true);
    expect(res.totalPrice).toBe(750000 + 2 * 950000);
  });

  it("retombe sur basePrice quand weekendPrice est null et gère les dates invalides", () => {
    const withoutWeekend = calculateResourceStayPricing({
      startDate: "2026-11-13", // Vendredi
      endDate: "2026-11-15",
      basePrice: 65000,
      weekendPrice: null,
    });
    expect(withoutWeekend.hasWeekendRateApplied).toBe(false);
    expect(withoutWeekend.totalPrice).toBe(130000);

    const invalidDates = calculateResourceStayPricing({
      startDate: "invalid-date",
      endDate: "2026-11-15",
      basePrice: 50000,
      weekendPrice: 70000,
    });
    expect(invalidDates.durationDays).toBe(1);
    expect(invalidDates.totalPrice).toBe(50000);
  });
});
