import { describe, expect, it } from "vitest";
import {
  canAdjustBeverages,
  canCloseWithInspection,
  canTransitionManually,
} from "@/lib/reservation-status";

describe("reservation-status.ts", () => {
  it("autorise uniquement les transitions manuelles valides", () => {
    expect(canTransitionManually("PENDING", "CONFIRMED")).toBe(true);
    expect(canTransitionManually("PENDING", "CANCELLED")).toBe(true);
    expect(canTransitionManually("CONFIRMED", "IN_PROGRESS")).toBe(true);
    expect(canTransitionManually("CONFIRMED", "CANCELLED")).toBe(true);
  });

  it("interdit le passage manuel direct à COMPLETED et toute sortie des états finaux", () => {
    expect(canTransitionManually("PENDING", "COMPLETED")).toBe(false);
    expect(canTransitionManually("CONFIRMED", "COMPLETED")).toBe(false);
    expect(canTransitionManually("IN_PROGRESS", "COMPLETED")).toBe(false);
    expect(canTransitionManually("IN_PROGRESS", "CANCELLED")).toBe(false);
    expect(canTransitionManually("COMPLETED", "CONFIRMED")).toBe(false);
    expect(canTransitionManually("CANCELLED", "PENDING")).toBe(false);
  });

  it("limite les ajustements boissons et la clôture aux statuts CONFIRMED et IN_PROGRESS", () => {
    expect(canAdjustBeverages("PENDING")).toBe(false);
    expect(canAdjustBeverages("CONFIRMED")).toBe(true);
    expect(canAdjustBeverages("IN_PROGRESS")).toBe(true);
    expect(canAdjustBeverages("COMPLETED")).toBe(false);

    expect(canCloseWithInspection("PENDING")).toBe(false);
    expect(canCloseWithInspection("CONFIRMED")).toBe(true);
    expect(canCloseWithInspection("IN_PROGRESS")).toBe(true);
    expect(canCloseWithInspection("CANCELLED")).toBe(false);
  });
});
