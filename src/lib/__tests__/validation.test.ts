import { describe, expect, it } from "vitest";
import {
  checkoutPaymentSchema,
  clientTrackingLookupSchema,
  createResourceSchema,
  createStaffUserSchema,
  damageReportPayloadSchema,
  loginSchema,
  paymentWebhookSchema,
  publicBookingSchema,
  recordPaymentSchema,
  recordSettlementSchema,
  resetStaffPasswordSchema,
  staffReportRoomIssueSchema,
  updateReservationSchema,
  updateResourceImagesSchema,
} from "@/lib/validation";

describe("validation.ts (Zod)", () => {
  it("valide et rejette correctement loginSchema", () => {
    expect(
      loginSchema.safeParse({
        email: " Admin@Complexe-Plaza.com ",
        password: "secret",
      }).success
    ).toBe(true);

    expect(
      loginSchema.safeParse({
        email: "not-an-email",
        password: "secret",
      }).success
    ).toBe(false);

    expect(
      loginSchema.safeParse({
        email: "admin@complexe-plaza.com",
        password: "",
      }).success
    ).toBe(false);
  });

  it("valide publicBookingSchema et rejette dates incohérentes ou ressources vides", () => {
    const valid = publicBookingSchema.safeParse({
      mode: "PACK_COMBINED",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      selectedResourceIds: ["res-1"],
      selectedInventory: [{ inventoryItemId: "eq-1", quantity: 100 }],
      client: {
        firstName: "Claire",
        lastName: "Bamba",
        email: "claire@exemple.ci",
        phone: "+225 05 00 11 22 33",
        isCompany: false,
      },
    });
    expect(valid.success).toBe(true);

    const reversedDates = publicBookingSchema.safeParse({
      mode: "EVENT_ONLY",
      startDate: "2026-12-12",
      endDate: "2026-12-10",
      selectedResourceIds: ["res-1"],
      selectedInventory: [],
      client: {
        firstName: "Claire",
        lastName: "Bamba",
        email: "claire@exemple.ci",
        phone: "0500112233",
      },
    });
    expect(reversedDates.success).toBe(false);

    const emptyResources = publicBookingSchema.safeParse({
      mode: "STAY_ONLY",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      selectedResourceIds: [],
      selectedInventory: [],
      client: {
        firstName: "Claire",
        lastName: "Bamba",
        email: "claire@exemple.ci",
        phone: "0500112233",
      },
    });
    expect(emptyResources.success).toBe(false);
  });

  it("valide recordPaymentSchema et damageReportPayloadSchema", () => {
    expect(
      recordPaymentSchema.safeParse({
        reservationId: "res-1",
        amount: "50000",
        paymentMethod: "MOBILE_MONEY",
      }).success
    ).toBe(true);

    expect(
      recordPaymentSchema.safeParse({
        reservationId: "res-1",
        amount: "-100",
        paymentMethod: "CASH",
      }).success
    ).toBe(false);

    expect(
      damageReportPayloadSchema.safeParse({
        reservationId: "res-1",
        lines: [{ inventoryItemId: "eq-1", brokenQty: 2, lostQty: 1 }],
      }).success
    ).toBe(true);

    expect(
      damageReportPayloadSchema.safeParse({
        reservationId: "res-1",
        lines: [{ inventoryItemId: "eq-1", brokenQty: -1, lostQty: 0 }],
      }).success
    ).toBe(false);
  });

  it("valide createResourceSchema et staffReportRoomIssueSchema", () => {
    const resource = createResourceSchema.safeParse({
      name: "Suite Royale",
      type: "ROOM",
      description: "Suite climatisée avec salon",
      capacity: "2",
      basePrice: "75000",
      weekendPrice: "",
    });
    expect(resource.success).toBe(true);
    if (resource.success) {
      expect(resource.data.weekendPrice).toBeNull();
    }

    expect(
      createResourceSchema.safeParse({
        name: "Suite",
        type: "ROOM",
        description: "Desc",
        capacity: "0",
        basePrice: "50000",
      }).success
    ).toBe(false);

    const issue = staffReportRoomIssueSchema.safeParse({
      resourceId: "room-1",
      reason: "Fuite climatiseur",
      durationDays: "3",
    });
    expect(issue.success).toBe(true);
    if (issue.success) {
      expect(issue.data.durationDays).toBe(3);
    }
  });

  it("valide les schémas Phase 2 (utilisateurs, modification dossier, restitution caution)", () => {
    expect(
      createStaffUserSchema.safeParse({
        firstName: "Jean",
        lastName: "Koffi",
        email: "Jean@Plaza.ci",
        phone: "+225 07 11 22 33",
        role: "RECEPTIONIST",
        password: "Password123!",
      }).success
    ).toBe(true);

    expect(
      createStaffUserSchema.safeParse({
        firstName: "Jean",
        lastName: "Koffi",
        email: "jean@plaza.ci",
        phone: "07112233",
        role: "CLIENT",
        password: "Password123!",
      }).success
    ).toBe(false);

    expect(
      resetStaffPasswordSchema.safeParse({
        userId: "u-1",
        newPassword: "short",
      }).success
    ).toBe(false);

    expect(
      updateReservationSchema.safeParse({
        reservationId: "res-1",
        startDate: "2026-12-20",
        endDate: "2026-12-22",
        selectedResourceIds: ["room-1"],
        selectedInventory: [{ inventoryItemId: "eq-1", quantity: 10 }],
      }).success
    ).toBe(true);

    expect(
      updateReservationSchema.safeParse({
        reservationId: "res-1",
        startDate: "2026-12-22",
        endDate: "2026-12-20",
        selectedResourceIds: ["room-1"],
        selectedInventory: [],
      }).success
    ).toBe(false);

    expect(
      recordSettlementSchema.safeParse({
        reservationId: "res-1",
        type: "CAUTION_REFUND",
        amount: "75000",
        paymentMethod: "CASH",
      }).success
    ).toBe(true);

    expect(
      recordSettlementSchema.safeParse({
        reservationId: "res-1",
        type: "PAYMENT_REFUND",
        amount: "0",
        paymentMethod: "MOBILE_MONEY",
      }).success
    ).toBe(false);
  });

  it("valide les schémas Phase 3 (dates dissociées, suivi client, webhook paiement, galerie photos)", () => {
    expect(
      publicBookingSchema.safeParse({
        mode: "PACK_COMBINED",
        startDate: "2026-12-10",
        endDate: "2026-12-11",
        splitRoomDates: true,
        roomStartDate: "2026-12-09",
        roomEndDate: "2026-12-13",
        selectedResourceIds: ["salle-1", "suite-1"],
        selectedInventory: [],
        client: {
          firstName: "Awa",
          lastName: "Traoré",
          email: "awa@plaza.ci",
          phone: "0700112233",
        },
      }).success
    ).toBe(true);

    expect(
      publicBookingSchema.safeParse({
        mode: "PACK_COMBINED",
        startDate: "2026-12-10",
        endDate: "2026-12-11",
        splitRoomDates: true,
        roomStartDate: "2026-12-13",
        roomEndDate: "2026-12-10",
        selectedResourceIds: ["salle-1", "suite-1"],
        selectedInventory: [],
        client: {
          firstName: "Awa",
          lastName: "Traoré",
          email: "awa@plaza.ci",
          phone: "0700112233",
        },
      }).success
    ).toBe(false);

    expect(
      clientTrackingLookupSchema.safeParse({
        reference: " plz-261201-1001 ",
        verifier: "5678",
      }).success
    ).toBe(true);

    expect(
      checkoutPaymentSchema.safeParse({
        reference: "PLZ-261201-1001",
        verifier: "client@plaza.ci",
        amount: "250000",
        paymentMethod: "MOBILE_MONEY",
      }).success
    ).toBe(true);

    expect(
      paymentWebhookSchema.safeParse({
        transactionId: "TXN-1234",
        reservationReference: "PLZ-261201-1001",
        amount: 250000,
        paymentMethod: "CREDIT_CARD",
        provider: "SIMULATION",
        status: "SUCCEEDED",
      }).success
    ).toBe(true);

    expect(
      updateResourceImagesSchema.safeParse({
        resourceId: "res-1",
        images: ["https://images.unsplash.com/a.jpg", "/uploads/resources/b.webp"],
      }).success
    ).toBe(true);

    expect(
      updateResourceImagesSchema.safeParse({
        resourceId: "res-1",
        images: ["ftp://invalid.example.com/a.jpg"],
      }).success
    ).toBe(false);
  });
});
