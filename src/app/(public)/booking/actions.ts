"use server";

import { revalidatePath } from "next/cache";
import { ReservationStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
} from "@/lib/fallback-data";
import { getEquipmentAvailabilityForPeriod } from "@/lib/equipment-availability";
import { buildActiveReservationWhere } from "@/lib/reservation-expiry";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  availabilityDatesSchema,
  formatZodError,
  publicBookingSchema,
} from "@/lib/validation";
import {
  computeDurationDays,
  executeCreateReservationInTx,
} from "@/lib/booking-creation";
import { sendBookingConfirmationEmail } from "@/lib/notifications";
import { runSerializableTransaction } from "@/lib/transactions";

export type BookingMode = "EVENT_ONLY" | "STAY_ONLY" | "PACK_COMBINED";

export interface ResourceAvailabilityResult {
  resourceId: string;
  isAvailable: boolean;
  conflictReason?: string;
}

export interface AvailabilityCheckResponse {
  success: boolean;
  message?: string;
  durationDays: number;
  roomDurationDays?: number;
  availabilities: Record<string, ResourceAvailabilityResult>;
  /**
   * Quantité de matériel (EQUIPMENT) réellement louable sur la période demandée,
   * déduction faite des autres réservations qui chevauchent ces dates.
   */
  equipmentAvailability: Record<string, number>;
}

/**
 * Vérifie en temps réel la disponibilité des salles et chambres sur la période choisie
 * (supporte optionnellement des dates dissociées pour les chambres `ROOM`).
 */
export async function checkResourcesAvailability(
  startDateStr: string,
  endDateStr: string,
  excludeReservationId?: string,
  roomStartDateStr?: string,
  roomEndDateStr?: string
): Promise<AvailabilityCheckResponse> {
  if (!startDateStr || !endDateStr) {
    return {
      success: false,
      message: "Veuillez sélectionner une date de début et une date de fin.",
      durationDays: 1,
      availabilities: {},
      equipmentAvailability: {},
    };
  }

  const parsedDates = availabilityDatesSchema.safeParse({
    startDate: startDateStr,
    endDate: endDateStr,
  });

  if (!parsedDates.success) {
    return {
      success: false,
      message: formatZodError(parsedDates.error),
      durationDays: 1,
      availabilities: {},
      equipmentAvailability: {},
    };
  }

  let roomStartDate: Date | null = null;
  let roomEndDate: Date | null = null;
  let roomDurationDays: number | undefined;

  if (roomStartDateStr || roomEndDateStr) {
    const parsedRoomDates = availabilityDatesSchema.safeParse({
      startDate: roomStartDateStr,
      endDate: roomEndDateStr,
    });
    if (!parsedRoomDates.success) {
      return {
        success: false,
        message: `Dates Suites / Chambres : ${formatZodError(parsedRoomDates.error)}`,
        durationDays: 1,
        availabilities: {},
        equipmentAvailability: {},
      };
    }
    roomStartDate = new Date(parsedRoomDates.data.startDate);
    roomEndDate = new Date(parsedRoomDates.data.endDate);
    roomDurationDays = computeDurationDays(roomStartDate, roomEndDate);
  }

  const startDate = new Date(parsedDates.data.startDate);
  const endDate = new Date(parsedDates.data.endDate);
  const envStartDate =
    roomStartDate && roomStartDate < startDate ? roomStartDate : startDate;
  const envEndDate =
    roomEndDate && roomEndDate > endDate ? roomEndDate : endDate;

  const durationDays = computeDurationDays(startDate, endDate);
  const availabilities: Record<string, ResourceAvailabilityResult> = {};

  try {
    const now = new Date();

    const [resources, equipmentAvailability] = await Promise.all([
      prisma.resource.findMany({
        include: {
          blocks: {
            where: {
              startDate: { lt: envEndDate },
              endDate: { gt: envStartDate },
            },
          },
          reservationItems: {
            where: {
              startDate: { lt: envEndDate },
              endDate: { gt: envStartDate },
              reservation: {
                ...(excludeReservationId
                  ? { id: { not: excludeReservationId } }
                  : {}),
                ...buildActiveReservationWhere(now),
              },
            },
            include: {
              reservation: true,
            },
          },
        },
      }),
      getEquipmentAvailabilityForPeriod(prisma, envStartDate, envEndDate, {
        excludeReservationId,
      }),
    ]);

    for (const res of resources) {
      const targetStart =
        res.type === "ROOM" && roomStartDate ? roomStartDate : startDate;
      const targetEnd =
        res.type === "ROOM" && roomEndDate ? roomEndDate : endDate;
      const overlapsToday = targetStart <= now && targetEnd >= now;

      const matchingBlock = res.blocks.find(
        (b) => b.startDate < targetEnd && b.endDate > targetStart
      );
      const matchingReservation = res.reservationItems.find(
        (item) => item.startDate < targetEnd && item.endDate > targetStart
      );

      if (matchingBlock) {
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: false,
          conflictReason: `Indisponible (${matchingBlock.reason})`,
        };
      } else if (res.status === "MAINTENANCE" && overlapsToday) {
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: false,
          conflictReason: "Actuellement en maintenance technique",
        };
      } else if (matchingReservation) {
        const conflictRef = matchingReservation.reservation.reference;
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: false,
          conflictReason: `Déjà réservé sur ce créneau (Dossier ${conflictRef})`,
        };
      } else {
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: true,
        };
      }
    }

    return {
      success: true,
      durationDays,
      roomDurationDays,
      availabilities,
      equipmentAvailability,
    };
  } catch {
    if (!isDemoFallbackEnabled()) {
      return {
        success: false,
        message: "Service de disponibilité temporairement indisponible.",
        durationDays,
        roomDurationDays,
        availabilities: {},
        equipmentAvailability: {},
      };
    }
    // Mode aperçu si la base PostgreSQL n'est pas encore lancée
    const now = new Date();

    for (const res of FALLBACK_RESOURCES) {
      const targetStart =
        res.type === "ROOM" && roomStartDate ? roomStartDate : startDate;
      const targetEnd =
        res.type === "ROOM" && roomEndDate ? roomEndDate : endDate;
      const overlapsToday = targetStart <= now && targetEnd >= now;
      const blockedByMaint = res.status === "MAINTENANCE" && overlapsToday;
      availabilities[res.id] = {
        resourceId: res.id,
        isAvailable: !blockedByMaint,
        conflictReason: blockedByMaint ? "En maintenance" : undefined,
      };
    }

    const fallbackEquipmentAvailability: Record<string, number> = {};
    for (const item of FALLBACK_INVENTORY_ITEMS) {
      if (item.category === "EQUIPMENT") {
        fallbackEquipmentAvailability[item.id] = item.availableQty;
      }
    }

    return {
      success: true,
      durationDays,
      roomDurationDays,
      availabilities,
      equipmentAvailability: fallbackEquipmentAvailability,
    };
  }
}

export interface SelectedInventoryLine {
  inventoryItemId: string;
  quantity: number;
}

export interface SubmitBookingInput {
  mode: BookingMode;
  startDate: string;
  endDate: string;
  splitRoomDates?: boolean;
  roomStartDate?: string;
  roomEndDate?: string;
  selectedResourceIds: string[];
  selectedInventory: SelectedInventoryLine[];
  client: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    isCompany: boolean;
    companyName?: string;
    taxId?: string;
    notes?: string;
  };
}

export interface SubmitBookingResult {
  success: boolean;
  message: string;
  reference?: string;
  totalAmount?: number;
  cautionAmount?: number;
}

/**
 * Soumet la réservation publique et crée une Reservation au statut PENDING
 * à l'intérieur d'une transaction sérialisable.
 */
export async function submitPublicBooking(
  input: SubmitBookingInput
): Promise<SubmitBookingResult> {
  try {
    const parsed = publicBookingSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const startDate = new Date(parsed.data.startDate);
    const endDate = new Date(parsed.data.endDate);
    const roomDates =
      parsed.data.splitRoomDates &&
      parsed.data.roomStartDate &&
      parsed.data.roomEndDate
        ? {
            startDate: new Date(parsed.data.roomStartDate),
            endDate: new Date(parsed.data.roomEndDate),
          }
        : null;

    const result = await runSerializableTransaction((tx) =>
      executeCreateReservationInTx(tx, {
        startDate,
        endDate,
        roomDates,
        selectedResourceIds: parsed.data.selectedResourceIds,
        selectedInventory: parsed.data.selectedInventory,
        client: parsed.data.client,
      })
    );

    await sendBookingConfirmationEmail({
      to: parsed.data.client.email,
      clientName: `${parsed.data.client.firstName} ${parsed.data.client.lastName}`,
      reference: result.reference,
      totalAmount: result.totalAmount,
      cautionAmount: result.cautionAmount,
    }).catch(() => undefined);

    revalidatePath("/admin");
    revalidatePath("/admin/reservations");
    revalidatePath("/admin/calendar");
    revalidatePath("/admin/equipment-sheets");
    revalidatePath("/booking");

    return {
      success: true,
      message: "Votre demande de réservation a été enregistrée au statut PENDING.",
      reference: result.reference,
      totalAmount: result.totalAmount,
      cautionAmount: result.cautionAmount,
    };
  } catch (error: unknown) {
    console.error("Erreur submitPublicBooking:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer la réservation. Vérifiez que la base de données PostgreSQL est démarrée.",
    };
  }
}
