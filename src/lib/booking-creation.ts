import { Prisma, ReservationStatus, Role } from "@prisma/client";
import { getEquipmentAvailabilityForPeriod } from "@/lib/equipment-availability";
import {
  computeDurationDays,
  calculateResourceStayPricing,
} from "@/lib/pricing";

export { computeDurationDays };

export interface CreateReservationLineInput {
  inventoryItemId: string;
  quantity: number;
}

export interface CreateReservationTxInput {
  startDate: Date;
  endDate: Date;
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
  const { startDate, endDate, selectedResourceIds, selectedInventory, client } =
    input;
  const durationDays = computeDurationDays(startDate, endDate);

  // 1. Vérification stricte Anti-Surbooking sur chaque ressource choisie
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
    const pricing = calculateResourceStayPricing({
      startDate,
      endDate,
      basePrice: Number(res.basePrice),
      weekendPrice: res.weekendPrice ? Number(res.weekendPrice) : null,
    });
    const linePrice = pricing.totalPrice;
    resourcesTotalAmount += linePrice;
    return {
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
