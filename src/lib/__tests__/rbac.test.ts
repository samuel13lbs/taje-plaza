import { describe, expect, it } from "vitest";
import { evaluateRouteAccess, getRoleCapabilities } from "@/lib/rbac";

describe("rbac.ts", () => {
  it("bloque strictement le rôle CLIENT sur /admin et /staff", () => {
    expect(evaluateRouteAccess("CLIENT", "/admin").allowed).toBe(false);
    expect(evaluateRouteAccess("CLIENT", "/staff").allowed).toBe(false);
  });

  it("accorde un accès total au rôle ADMIN", () => {
    expect(evaluateRouteAccess("ADMIN", "/admin/billing").allowed).toBe(true);
    expect(evaluateRouteAccess("ADMIN", "/admin/inventory").allowed).toBe(true);
    expect(evaluateRouteAccess("ADMIN", "/staff/inventory-check/123").allowed).toBe(
      true
    );
  });

  it("applique les restrictions strictes au rôle RECEPTIONIST", () => {
    expect(evaluateRouteAccess("RECEPTIONIST", "/admin/calendar").allowed).toBe(
      true
    );
    expect(evaluateRouteAccess("RECEPTIONIST", "/admin/reservations/new").allowed).toBe(
      true
    );
    expect(evaluateRouteAccess("RECEPTIONIST", "/staff/rooms").allowed).toBe(
      true
    );
    expect(evaluateRouteAccess("RECEPTIONIST", "/admin/billing").allowed).toBe(
      false
    );
    expect(evaluateRouteAccess("RECEPTIONIST", "/admin/inventory").allowed).toBe(
      false
    );
    expect(
      evaluateRouteAccess("RECEPTIONIST", "/admin/equipment-sheets").allowed
    ).toBe(false);
    expect(
      evaluateRouteAccess("RECEPTIONIST", "/staff/inventory-check").allowed
    ).toBe(false);
  });

  it("restreint STOCK_MANAGER à inventaire, fiches de sortie (?doc=inventory) et /staff", () => {
    expect(evaluateRouteAccess("STOCK_MANAGER", "/admin/inventory").allowed).toBe(
      true
    );
    expect(
      evaluateRouteAccess("STOCK_MANAGER", "/admin/equipment-sheets").allowed
    ).toBe(true);
    expect(
      evaluateRouteAccess("STOCK_MANAGER", "/staff/inventory-check/1").allowed
    ).toBe(true);
    expect(evaluateRouteAccess("STOCK_MANAGER", "/admin/billing").allowed).toBe(
      false
    );
    expect(evaluateRouteAccess("STOCK_MANAGER", "/admin").allowed).toBe(false);

    const noDocPrint = evaluateRouteAccess(
      "STOCK_MANAGER",
      "/admin/reservations/res-1/print",
      new URLSearchParams()
    );
    expect(noDocPrint.allowed).toBe(true);
    expect(noDocPrint.redirectTo).toBe("/admin/reservations/res-1/print?doc=inventory");

    expect(
      evaluateRouteAccess(
        "STOCK_MANAGER",
        "/admin/reservations/res-1/print",
        new URLSearchParams("doc=inventory")
      ).allowed
    ).toBe(true);

    expect(
      evaluateRouteAccess(
        "STOCK_MANAGER",
        "/admin/reservations/res-1/print",
        new URLSearchParams("doc=invoice")
      ).allowed
    ).toBe(false);
  });

  it("expose des capacités cohérentes via getRoleCapabilities", () => {
    const admin = getRoleCapabilities("ADMIN");
    const recep = getRoleCapabilities("RECEPTIONIST");
    const stock = getRoleCapabilities("STOCK_MANAGER");

    expect(admin.canManagePricing).toBe(true);
    expect(admin.canDeleteRecords).toBe(true);
    expect(recep.canManagePricing).toBe(false);
    expect(recep.canDeleteRecords).toBe(false);
    expect(recep.canRecordPayments).toBe(true);
    expect(stock.canAccessInventory).toBe(true);
    expect(stock.canCreateReservations).toBe(false);
  });

  it("protège les routes Phase 2 (/admin/users, /admin/billing/export, /admin/reservations/[id]/edit)", () => {
    expect(evaluateRouteAccess("ADMIN", "/admin/users").allowed).toBe(true);
    expect(evaluateRouteAccess("RECEPTIONIST", "/admin/users").allowed).toBe(
      false
    );
    expect(evaluateRouteAccess("STOCK_MANAGER", "/admin/users").allowed).toBe(
      false
    );

    expect(evaluateRouteAccess("ADMIN", "/admin/billing/export").allowed).toBe(
      true
    );
    expect(
      evaluateRouteAccess("RECEPTIONIST", "/admin/billing/export").allowed
    ).toBe(false);
    expect(
      evaluateRouteAccess("STOCK_MANAGER", "/admin/billing/export").allowed
    ).toBe(false);

    expect(
      evaluateRouteAccess("ADMIN", "/admin/reservations/res-1/edit").allowed
    ).toBe(true);
    expect(
      evaluateRouteAccess("RECEPTIONIST", "/admin/reservations/res-1/edit")
        .allowed
    ).toBe(true);
    expect(
      evaluateRouteAccess("STOCK_MANAGER", "/admin/reservations/res-1/edit")
        .allowed
    ).toBe(false);
  });
});
