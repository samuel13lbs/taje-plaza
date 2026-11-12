"use server";

import { revalidatePath } from "next/cache";
import { ReservationStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
} from "@/lib/fallback-data";
import { getEquipmentAvailabilityForPeriod } from "@/lib/equipment-availability";
import {
  computeDurationDays,
  executeCreateReservationInTx,
} from "@/lib/booking-creation";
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
  availabilities: Record<string, ResourceAvailabilityResult>;
  /**
   * Quantité de matériel (EQUIPMENT) réellement louable sur la période demandée,
   * déduction faite des autres réservations qui chevauchent ces dates.
   */
  equipmentAvailability: Record<string, number>;
}

/**
 * Vérifie en temps réel la disponibilité des salles et chambres sur la période choisie
 * (Règle Métier #1 : Anti-Surbooking - vérifie les réservations actives ET les ResourceBlock de maintenance).
 */
export async function checkResourcesAvailability(
  startDateStr: string,
  endDateStr: string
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

  const startDate = new Date(startDateStr);
  const endDate = new Date(endDateStr);

  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return {
      success: false,
      message: "Dates sélectionnées invalides.",
      durationDays: 1,
      availabilities: {},
      equipmentAvailability: {},
    };
  }

  if (endDate <= startDate) {
    return {
      success: false,
      message: "La date de départ / fin doit être postérieure à la date d'arrivée / début.",
      durationDays: 1,
      availabilities: {},
      equipmentAvailability: {},
    };
  }

  const durationDays = computeDurationDays(startDate, endDate);
  const availabilities: Record<string, ResourceAvailabilityResult> = {};

  try {
    const [resources, equipmentAvailability] = await Promise.all([
      prisma.resource.findMany({
        include: {
          blocks: {
            where: {
              startDate: { lt: endDate },
              endDate: { gt: startDate },
            },
          },
          reservationItems: {
            where: {
              startDate: { lt: endDate },
              endDate: { gt: startDate },
              reservation: {
                status: {
                  in: [
                    ReservationStatus.CONFIRMED,
                    ReservationStatus.IN_PROGRESS,
                    ReservationStatus.PENDING,
                  ],
                },
              },
            },
            include: {
              reservation: true,
            },
          },
        },
      }),
      getEquipmentAvailabilityForPeriod(prisma, startDate, endDate),
    ]);

    const now = new Date();
    const overlapsToday = startDate <= now && endDate >= now;

    for (const res of resources) {
      if (res.blocks.length > 0) {
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: false,
          conflictReason: `Indisponible (${res.blocks[0].reason})`,
        };
      } else if (res.status === "MAINTENANCE" && overlapsToday) {
        availabilities[res.id] = {
          resourceId: res.id,
          isAvailable: false,
          conflictReason: "Actuellement en maintenance technique",
        };
      } else if (res.reservationItems.length > 0) {
        const conflictRef = res.reservationItems[0].reservation.reference;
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
      availabilities,
      equipmentAvailability,
    };
  } catch {
    // Mode aperçu si la base PostgreSQL n'est pas encore lancée
    const now = new Date();
    const overlapsToday = startDate <= now && endDate >= now;

    for (const res of FALLBACK_RESOURCES) {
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
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);

    if (
      isNaN(startDate.getTime()) ||
      isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      return {
        success: false,
        message: "Les dates de réservation sont invalides.",
      };
    }

    if (!input.selectedResourceIds || input.selectedResourceIds.length === 0) {
      return {
        success: false,
        message:
          "Veuillez sélectionner au moins un espace (Salle ou Chambre) à l'étape 1.",
      };
    }

    const { firstName, lastName, email, phone } = input.client;
    if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim()) {
      return {
        success: false,
        message: "Veuillez renseigner toutes vos coordonnées obligatoires.",
      };
    }

    const result = await runSerializableTransaction((tx) =>
      executeCreateReservationInTx(tx, {
        startDate,
        endDate,
        selectedResourceIds: input.selectedResourceIds,
        selectedInventory: input.selectedInventory,
        client: input.client,
      })
    );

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
