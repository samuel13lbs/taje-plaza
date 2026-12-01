import {
  PaymentStatus,
  Prisma,
  ReservationStatus,
  Role,
  StockMovementType,
} from "@prisma/client";
import { getEquipmentAvailabilityForPeriod } from "@/lib/equipment-availability";
import {
  computeDurationDays,
  calculateResourceStayPricing,
} from "@/lib/pricing";
import {
  buildActiveReservationWhere,
  computePendingExpiryDate,
} from "@/lib/reservation-expiry";
import { getPendingOptionTtlHours } from "@/lib/runtime-config";

export { computeDurationDays };

export interface CreateReservationLineInput {
  inventoryItemId: string;
  quantity: number;
}

export interface CreateReservationTxInput {
  startDate: Date;
  endDate: Date;
  roomDates?: {
    startDate: Date;
    endDate: Date;
  } | null;
  selectedResourceIds: string[];
  selectedInventory: CreateReservationLineInput[];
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
  /**
   * Ajustements financiers manuels — réservés exclusivement au rôle ADMIN.
   */
  adminOverrides?: {
    customTotalAmount?: number | null;
    customCautionAmount?: number | null;
  };
}

export interface CreateReservationTxOutput {
  reservationId: string;
  reference: string;
  totalAmount: number;
  cautionAmount: number;
}

/**
 * Calcule la caution matériel automatique (25% de la valeur de remplacement).
 */
export function calculateEquipmentCaution(
  quantity: number,
  replacementCost: number | null,
  unitPrice: number
): number {
  const baseReplacement =
    replacementCost && replacementCost > 0 ? replacementCost : unitPrice * 5;
  return Math.round(quantity * baseReplacement * 0.25);
}

/**
 * Exécute la création atomique d'une réservation dans une transaction Prisma :
 * vérifie anti-surbooking, disponibilité du matériel sur la période,
 * calcule les montants depuis les tarifs officiels en base, crée Reservation + Invoice.
 */
export async function executeCreateReservationInTx(
  tx: Prisma.TransactionClient,
  input: CreateReservationTxInput
): Promise<CreateReservationTxOutput> {
  const {
    startDate,
    endDate,
    roomDates,
    selectedResourceIds,
    selectedInventory,
    client,
  } = input;

  function resolveResourceWindow(resourceType: string) {
    if (resourceType === "ROOM" && roomDates) {
      return { startDate: roomDates.startDate, endDate: roomDates.endDate };
    }
    return { startDate, endDate };
  }

  const envelopeStart =
    roomDates && roomDates.startDate < startDate
      ? roomDates.startDate
      : startDate;
  const envelopeEnd =
    roomDates && roomDates.endDate > endDate ? roomDates.endDate : endDate;

  // 1. Vérification stricte Anti-Surbooking sur chaque ressource choisie
  const resources = await tx.resource.findMany({
    where: { id: { in: selectedResourceIds } },
  });

  if (resources.length !== selectedResourceIds.length) {
    throw new Error("L'une des ressources sélectionnées est introuvable.");
  }

  const now = new Date();

  for (const res of resources) {
    const win = resolveResourceWindow(res.type);
    const overlapsToday = win.startDate <= now && win.endDate >= now;

    if (res.status === "MAINTENANCE" && overlapsToday) {
      throw new Error(
        `L'espace "${res.name}" est actuellement en maintenance.`
      );
    }

    const blockConflict = await tx.resourceBlock.findFirst({
      where: {
        resourceId: res.id,
        startDate: { lt: win.endDate },
        endDate: { gt: win.startDate },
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
        startDate: { lt: win.endDate },
        endDate: { gt: win.startDate },
        reservation: buildActiveReservationWhere(now),
      },
    });

    if (reservationConflict) {
      throw new Error(
        `"${res.name}" vient d'être réservé sur ce créneau. Veuillez choisir d'autres dates.`
      );
    }
  }

  // 2. Vérification des stocks disponibles pour le Matériel et les Boissons
  const activeLines = (selectedInventory || []).filter(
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
      getEquipmentAvailabilityForPeriod(tx, envelopeStart, envelopeEnd, {
        itemIds,
      }),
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
      inventoryTotalAmount += unitPriceNum * line.quantity;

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

  // 3. Calcul du montant de location des espaces selon les tarifs officiels (Semaine vs Week-end)
  let resourcesTotalAmount = 0;
  const reservationItemsData = resources.map((res) => {
    const win = resolveResourceWindow(res.type);
    const pricing = calculateResourceStayPricing({
      startDate: win.startDate,
      endDate: win.endDate,
      basePrice: Number(res.basePrice),
      weekendPrice: res.weekendPrice ? Number(res.weekendPrice) : null,
    });
    const linePrice = pricing.totalPrice;
    resourcesTotalAmount += linePrice;
    return {
      resourceId: res.id,
      startDate: win.startDate,
      endDate: win.endDate,
      price: linePrice,
    };
  });

  const computedTotalAmount = resourcesTotalAmount + inventoryTotalAmount;
  const finalTotalAmount =
    input.adminOverrides?.customTotalAmount !== undefined &&
    input.adminOverrides?.customTotalAmount !== null
      ? Math.max(0, input.adminOverrides.customTotalAmount)
      : computedTotalAmount;

  const finalCautionAmount =
    input.adminOverrides?.customCautionAmount !== undefined &&
    input.adminOverrides?.customCautionAmount !== null
      ? Math.max(0, input.adminOverrides.customCautionAmount)
      : calculatedCaution;

  // 4. Recherche ou création sécurisée du compte Client (sans jamais écraser un compte Staff)
  const cleanEmail = client.email.trim().toLowerCase();
  let user = await tx.user.findUnique({
    where: { email: cleanEmail },
  });

  if (!user) {
    user = await tx.user.create({
      data: {
        firstName: client.firstName.trim(),
        lastName: client.lastName.trim(),
        email: cleanEmail,
        phone: client.phone.trim(),
        passwordHash: "public_booking_client_account",
        role: Role.CLIENT,
        isCompany: Boolean(client.isCompany),
        companyName: client.isCompany
          ? client.companyName?.trim() || null
          : null,
        taxId: client.isCompany ? client.taxId?.trim() || null : null,
      },
    });
  } else if (user.role === Role.CLIENT) {
    user = await tx.user.update({
      where: { id: user.id },
      data: {
        firstName: client.firstName.trim(),
        lastName: client.lastName.trim(),
        phone: client.phone.trim(),
        isCompany: Boolean(client.isCompany),
        companyName: client.isCompany
          ? client.companyName?.trim() || null
          : null,
        taxId: client.isCompany ? client.taxId?.trim() || null : null,
      },
    });
  }

  // 5. Génération de la référence unique et création de la Reservation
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
      totalAmount: finalTotalAmount,
      depositPaid: 0,
      cautionPaid: finalCautionAmount,
      notes: client.notes?.trim() || null,
      expiresAt: computePendingExpiryDate(now, getPendingOptionTtlHours()),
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
      amountDue: finalTotalAmount,
      amountPaid: 0,
      paymentStatus: "UNPAID",
    },
  });

  return {
    reservationId: createdReservation.id,
    reference: createdReservation.reference,
    totalAmount: finalTotalAmount,
    cautionAmount: finalCautionAmount,
  };
}

export interface UpdateReservationTxInput {
  reservationId: string;
  startDate: Date;
  endDate: Date;
  selectedResourceIds: string[];
  selectedInventory: CreateReservationLineInput[];
  notes?: string;
  adminOverrides?: {
    customTotalAmount?: number | null;
    customCautionAmount?: number | null;
  };
}

export interface UpdateReservationTxOutput {
  reservationId: string;
  reference: string;
  totalAmount: number;
  cautionAmount: number;
}

/**
 * Met à jour atomiquement une réservation existante (dates, espaces, matériel, boissons) :
 * - Refuse si COMPLETED ou CANCELLED
 * - Vérifie l'anti-surbooking des ressources & matériel en excluant la réservation courante
 * - Ajuste le stock physique des consommables par delta si déjà CONFIRMED ou IN_PROGRESS
 * - Recalcule le total, la caution (25%) et la facture principale.
 */
export async function executeUpdateReservationInTx(
  tx: Prisma.TransactionClient,
  input: UpdateReservationTxInput
): Promise<UpdateReservationTxOutput> {
  const { reservationId, startDate, endDate, selectedResourceIds, selectedInventory } =
    input;

  const existing = await tx.reservation.findUnique({
    where: { id: reservationId },
    include: {
      items: true,
      equipments: {
        include: {
          inventoryItem: true,
        },
      },
      invoices: true,
    },
  });

  if (!existing) {
    throw new Error("Réservation introuvable en base de données.");
  }

  if (
    existing.status === ReservationStatus.COMPLETED ||
    existing.status === ReservationStatus.CANCELLED
  ) {
    throw new Error(
      "Impossible de modifier une réservation déjà terminée ou annulée."
    );
  }

  // 1. Vérification anti-surbooking sur les espaces sélectionnés (en excluant ce dossier)
  const resources = await tx.resource.findMany({
    where: { id: { in: selectedResourceIds } },
  });

  if (resources.length !== selectedResourceIds.length) {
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
          id: { not: existing.id },
          ...buildActiveReservationWhere(now),
        },
      },
    });

    if (reservationConflict) {
      throw new Error(
        `"${res.name}" est déjà réservé par un autre dossier sur ces dates.`
      );
    }
  }

  // 2. Disponibilité matériel (EQUIPMENT) et ajustement par delta des consommables
  const activeLines = (selectedInventory || []).filter(
    (l) => l.quantity > 0 && Number.isInteger(l.quantity)
  );
  const nextQtyMap = new Map<string, number>();
  for (const line of activeLines) {
    nextQtyMap.set(
      line.inventoryItemId,
      (nextQtyMap.get(line.inventoryItemId) ?? 0) + line.quantity
    );
  }

  const prevConsumablesMap = new Map<string, number>();
  for (const eq of existing.equipments) {
    if (eq.inventoryItem.category === "CONSUMABLE") {
      prevConsumablesMap.set(eq.inventoryItemId, eq.quantity);
    }
  }

  const allTouchedIds = Array.from(
    new Set(
      Array.from(nextQtyMap.keys()).concat(
        Array.from(prevConsumablesMap.keys())
      )
    )
  );

  let inventoryTotalAmount = 0;
  let calculatedCaution = 0;

  const validatedEquipmentRecords: Array<{
    inventoryItemId: string;
    quantity: number;
    unitPrice: number;
  }> = [];

  if (allTouchedIds.length > 0) {
    const [dbItems, periodEquipmentAvailability] = await Promise.all([
      tx.inventoryItem.findMany({
        where: { id: { in: allTouchedIds } },
      }),
      getEquipmentAvailabilityForPeriod(tx, startDate, endDate, {
        excludeReservationId: existing.id,
        itemIds: Array.from(nextQtyMap.keys()),
      }),
    ]);

    const itemMap = new Map(dbItems.map((i) => [i.id, i]));
    const consumablesAlreadyDeducted =
      existing.status === ReservationStatus.CONFIRMED ||
      existing.status === ReservationStatus.IN_PROGRESS;

    for (const itemId of allTouchedIds) {
      const dbItem = itemMap.get(itemId);
      if (!dbItem) {
        if (nextQtyMap.has(itemId)) {
          throw new Error(
            "Un article sélectionné n'existe plus au catalogue."
          );
        }
        continue;
      }

      const nextQty = nextQtyMap.get(itemId) ?? 0;

      if (dbItem.category === "EQUIPMENT") {
        if (nextQty <= 0) continue;
        const availableOnPeriod =
          periodEquipmentAvailability[dbItem.id] ?? dbItem.availableQty;
        if (nextQty > availableOnPeriod) {
          throw new Error(
            `Quantité demandée pour "${dbItem.name}" (${nextQty}) supérieure à la disponibilité sur ces dates (${availableOnPeriod} disponible(s)).`
          );
        }
      } else {
        const prevQty = prevConsumablesMap.get(itemId) ?? 0;

        if (consumablesAlreadyDeducted) {
          const delta = nextQty - prevQty;
          if (delta > 0) {
            if (dbItem.availableQty < delta) {
              throw new Error(
                `Stock insuffisant pour ajouter ${delta} × "${dbItem.name}" (${dbItem.availableQty} disponibles).`
              );
            }
            await tx.inventoryItem.update({
              where: { id: dbItem.id },
              data: {
                availableQty: { decrement: delta },
                totalQuantity: { decrement: delta },
              },
            });
            await tx.stockMovement.create({
              data: {
                inventoryItemId: dbItem.id,
                type: StockMovementType.CONSUMPTION,
                quantity: -Math.abs(delta),
                description: `Modification dossier confirmé #${existing.reference} (+${delta})`,
              },
            });
          } else if (delta < 0) {
            const refundQty = Math.abs(delta);
            await tx.inventoryItem.update({
              where: { id: dbItem.id },
              data: {
                availableQty: { increment: refundQty },
                totalQuantity: { increment: refundQty },
              },
            });
            await tx.stockMovement.create({
              data: {
                inventoryItemId: dbItem.id,
                type: StockMovementType.CORRECTION,
                quantity: refundQty,
                description: `Modification dossier confirmé #${existing.reference} (-${refundQty} retournés en stock)`,
              },
            });
          }
        } else if (nextQty > dbItem.availableQty) {
          throw new Error(
            `Quantité demandée pour "${dbItem.name}" (${nextQty}) supérieure au stock disponible (${dbItem.availableQty}).`
          );
        }

        if (nextQty <= 0) continue;
      }

      const unitPriceNum = Number(dbItem.unitPrice);
      inventoryTotalAmount += unitPriceNum * nextQty;

      if (dbItem.category === "EQUIPMENT") {
        const repCost = dbItem.replacementCost
          ? Number(dbItem.replacementCost)
          : null;
        calculatedCaution += calculateEquipmentCaution(
          nextQty,
          repCost,
          unitPriceNum
        );
      }

      validatedEquipmentRecords.push({
        inventoryItemId: dbItem.id,
        quantity: nextQty,
        unitPrice: unitPriceNum,
      });
    }
  }

  // 3. Recalcul des espaces (Semaine vs Week-end)
  let resourcesTotalAmount = 0;
  const reservationItemsData = resources.map((res) => {
    const pricing = calculateResourceStayPricing({
      startDate,
      endDate,
      basePrice: Number(res.basePrice),
      weekendPrice: res.weekendPrice ? Number(res.weekendPrice) : null,
    });
    const linePrice = pricing.totalPrice;
    resourcesTotalAmount += linePrice;
    return {
      reservationId: existing.id,
      resourceId: res.id,
      startDate,
      endDate,
      price: linePrice,
    };
  });

  const computedTotalAmount = resourcesTotalAmount + inventoryTotalAmount;
  const finalTotalAmount =
    input.adminOverrides?.customTotalAmount !== undefined &&
    input.adminOverrides?.customTotalAmount !== null
      ? Math.max(0, input.adminOverrides.customTotalAmount)
      : computedTotalAmount;

  const finalCautionAmount =
    input.adminOverrides?.customCautionAmount !== undefined &&
    input.adminOverrides?.customCautionAmount !== null
      ? Math.max(0, input.adminOverrides.customCautionAmount)
      : calculatedCaution;

  // 4. Remplacement des lignes espaces & équipements
  await tx.reservationItem.deleteMany({
    where: { reservationId: existing.id },
  });
  await tx.reservationItem.createMany({
    data: reservationItemsData,
  });

  await tx.reservationEquipment.deleteMany({
    where: { reservationId: existing.id },
  });
  if (validatedEquipmentRecords.length > 0) {
    await tx.reservationEquipment.createMany({
      data: validatedEquipmentRecords.map((rec) => ({
        reservationId: existing.id,
        inventoryItemId: rec.inventoryItemId,
        quantity: rec.quantity,
        unitPrice: rec.unitPrice,
      })),
    });
  }

  // 5. Mise à jour Reservation & Facture principale
  await tx.reservation.update({
    where: { id: existing.id },
    data: {
      totalAmount: finalTotalAmount,
      cautionPaid: finalCautionAmount,
      notes:
        input.notes !== undefined ? input.notes.trim() || null : existing.notes,
    },
  });

  const primaryInvoice = existing.invoices[0];
  if (primaryInvoice) {
    const paid = Number(primaryInvoice.amountPaid);
    const nextPaymentStatus: PaymentStatus =
      finalTotalAmount === 0
        ? paid > 0
          ? PaymentStatus.PAID
          : PaymentStatus.UNPAID
        : paid >= finalTotalAmount
        ? PaymentStatus.PAID
        : paid > 0
        ? PaymentStatus.PARTIALLY_PAID
        : PaymentStatus.UNPAID;

    await tx.invoice.update({
      where: { id: primaryInvoice.id },
      data: {
        amountDue: finalTotalAmount,
        paymentStatus: nextPaymentStatus,
      },
    });
  }

  return {
    reservationId: existing.id,
    reference: existing.reference,
    totalAmount: finalTotalAmount,
    cautionAmount: finalCautionAmount,
  };
}
