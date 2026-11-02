"use server";

import { revalidatePath } from "next/cache";
import { ReservationStatus, Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
} from "@/lib/fallback-data";
import { getEquipmentAvailabilityForPeriod } from "@/lib/equipment-availability";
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
 * Calcule le nombre de jours/nuits facturés entre deux dates (minimum 1).
 */
function computeDurationDays(start: Date, end: Date): number {
  const diffMs = end.getTime() - start.getTime();
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(1, days);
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
 * Calcule la caution matériel automatique :
 * 25% de la valeur totale de remplacement (`replacementCost * quantity`)
 * pour couvrir les éventuelles casses/pertes pendant l'événement.
 */
function calculateEquipmentCaution(
  quantity: number,
  replacementCost: number | null,
  unitPrice: number
): number {
  const baseReplacement =
    replacementCost && replacementCost > 0 ? replacementCost : unitPrice * 5;
  return Math.round(quantity * baseReplacement * 0.25);
}

/**
 * Soumet la réservation publique et crée une Reservation au statut PENDING
 * à l'intérieur d'une transaction atomique `prisma.$transaction`.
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

    const durationDays = computeDurationDays(startDate, endDate);

    const result = await runSerializableTransaction(async (tx) => {
      // 1. Vérification stricte Anti-Surbooking sur chaque ressource choisie
      const resources = await tx.resource.findMany({
        where: { id: { in: input.selectedResourceIds } },
      });

      if (resources.length !== input.selectedResourceIds.length) {
        throw new Error("L'une des ressources sélectionnées est introuvable.");
      }

      const now = new Date();
      const overlapsToday = startDate <= now && endDate >= now;

      for (const res of resources) {
        if (res.status === "MAINTENANCE" && overlapsToday) {
          throw new Error(
            `L'espace "${res.name}" est actuellement en maintenance.`
          );
        }

        const blockConflict = await tx.resourceBlock.findFirst({
          where: {
            resourceId: res.id,
            startDate: { lt: endDate },
            endDate: { gt: startDate },
          },
        });

        if (blockConflict) {
          throw new Error(
            `"${res.name}" est indisponible sur ces dates (${blockConflict.reason}).`
          );
        }

        const reservationConflict = await tx.reservationItem.findFirst({
          where: {
            resourceId: res.id,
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
        });

        if (reservationConflict) {
          throw new Error(
            `"${res.name}" vient d'être réservé sur ce créneau. Veuillez choisir d'autres dates.`
          );
        }
      }

      // 2. Vérification des stocks disponibles pour le Matériel (par période) et les Boissons (stock physique)
      const activeLines = (input.selectedInventory || []).filter(
        (l) => l.quantity > 0 && Number.isInteger(l.quantity)
      );

      let inventoryTotalAmount = 0;
      let calculatedCaution = 0;

      const validatedEquipmentRecords: Array<{
        inventoryItemId: string;
        quantity: number;
        unitPrice: number;
      }> = [];

      if (activeLines.length > 0) {
        const itemIds = activeLines.map((l) => l.inventoryItemId);
        const [dbItems, periodEquipmentAvailability] = await Promise.all([
          tx.inventoryItem.findMany({
            where: { id: { in: itemIds } },
          }),
          getEquipmentAvailabilityForPeriod(tx, startDate, endDate, { itemIds }),
        ]);
        const itemMap = new Map(dbItems.map((i) => [i.id, i]));

        for (const line of activeLines) {
          const dbItem = itemMap.get(line.inventoryItemId);
          if (!dbItem) {
            throw new Error("Un article sélectionné n'existe plus au catalogue.");
          }

          if (dbItem.category === "EQUIPMENT") {
            const availableOnPeriod =
              periodEquipmentAvailability[dbItem.id] ?? dbItem.availableQty;
            if (line.quantity > availableOnPeriod) {
              throw new Error(
                `Quantité demandée pour "${dbItem.name}" (${line.quantity}) supérieure à la disponibilité sur ces dates (${availableOnPeriod} disponible(s)).`
              );
            }
          } else {
            if (line.quantity > dbItem.availableQty) {
              throw new Error(
                `Quantité demandée pour "${dbItem.name}" (${line.quantity}) supérieure au stock disponible (${dbItem.availableQty}).`
              );
            }
          }

          const unitPriceNum = Number(dbItem.unitPrice);
          const lineTotal = unitPriceNum * line.quantity;
          inventoryTotalAmount += lineTotal;

          if (dbItem.category === "EQUIPMENT") {
            const repCost = dbItem.replacementCost
              ? Number(dbItem.replacementCost)
              : null;
            calculatedCaution += calculateEquipmentCaution(
              line.quantity,
              repCost,
              unitPriceNum
            );
          }

          validatedEquipmentRecords.push({
            inventoryItemId: dbItem.id,
            quantity: line.quantity,
            unitPrice: unitPriceNum,
          });
        }
      }

      // 3. Calcul du montant de location des espaces (Salle / Chambres)
      let resourcesTotalAmount = 0;
      const reservationItemsData = resources.map((res) => {
        const linePrice = Number(res.basePrice) * durationDays;
        resourcesTotalAmount += linePrice;
        return {
          resourceId: res.id,
          startDate,
          endDate,
          price: linePrice,
        };
      });

      const totalAmount = resourcesTotalAmount + inventoryTotalAmount;

      // 4. Recherche ou création sécurisée du compte Client (sans jamais écraser un compte ADMIN/STAFF existant)
      const cleanEmail = email.trim().toLowerCase();
      let user = await tx.user.findUnique({
        where: { email: cleanEmail },
      });

      if (!user) {
        user = await tx.user.create({
          data: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: cleanEmail,
            phone: phone.trim(),
            passwordHash: "public_booking_client_account",
            role: Role.CLIENT,
            isCompany: Boolean(input.client.isCompany),
            companyName: input.client.isCompany
              ? input.client.companyName?.trim() || null
              : null,
            taxId: input.client.isCompany
              ? input.client.taxId?.trim() || null
              : null,
          },
        });
      } else if (user.role === Role.CLIENT) {
        // Mise à jour douce uniquement si c'est un compte CLIENT existant
        user = await tx.user.update({
          where: { id: user.id },
          data: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            phone: phone.trim(),
            isCompany: Boolean(input.client.isCompany),
            companyName: input.client.isCompany
              ? input.client.companyName?.trim() || null
              : null,
            taxId: input.client.isCompany
              ? input.client.taxId?.trim() || null
              : null,
          },
        });
      }

      // 5. Génération de la référence unique (avec vérification anti-collision) et création de la Reservation
      const dateCode = new Date().toISOString().slice(2, 10).replace(/-/g, "");
      let suffix = "";
      for (let i = 0; i < 5; i++) {
        const candidateSuffix = `${Math.floor(1000 + Math.random() * 9000)}`;
        const existingRef = await tx.reservation.findUnique({
          where: { reference: `PLZ-${dateCode}-${candidateSuffix}` },
          select: { id: true },
        });
        if (!existingRef) {
          suffix = candidateSuffix;
          break;
        }
      }
      if (!suffix) {
        suffix = `${Date.now().toString().slice(-6)}`;
      }
      const reference = `PLZ-${dateCode}-${suffix}`;

      const createdReservation = await tx.reservation.create({
        data: {
          reference,
          userId: user.id,
          status: ReservationStatus.PENDING,
          totalAmount,
          depositPaid: 0,
          cautionPaid: calculatedCaution,
          notes: input.client.notes?.trim() || null,
          items: {
            create: reservationItemsData,
          },
          equipments: {
            create: validatedEquipmentRecords,
          },
        },
      });

      // 6. Génération automatique de la facture proforma UNPAID associée
      await tx.invoice.create({
        data: {
          invoiceNumber: `FAC-${dateCode}-${suffix}`,
          reservationId: createdReservation.id,
          userId: user.id,
          amountDue: totalAmount,
          amountPaid: 0,
          paymentStatus: "UNPAID",
        },
      });

      return {
        reference: createdReservation.reference,
        totalAmount,
        cautionAmount: calculatedCaution,
      };
    });

    revalidatePath("/admin");
    revalidatePath("/admin/reservations");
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
