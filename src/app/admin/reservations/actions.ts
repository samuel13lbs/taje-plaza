"use server";

import { revalidatePath } from "next/cache";
import {
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  ResourceStatus,
  SettlementType,
  StockMovementType,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  getEquipmentAvailabilityForPeriod,
  getReservationPeriod,
} from "@/lib/equipment-availability";
import {
  canAdjustBeverages,
  canCloseWithInspection,
  canTransitionManually,
  STATUS_LABELS_FR,
} from "@/lib/reservation-status";
import { writeAuditLog } from "@/lib/audit";
import { sendPaymentReceiptEmail } from "@/lib/notifications";
import { requireActiveStaffRole } from "@/lib/staff-guard";
import {
  executeCreateReservationInTx,
  executeUpdateReservationInTx,
} from "@/lib/booking-creation";
import { runSerializableTransaction } from "@/lib/transactions";
import {
  adjustCautionSchema,
  damageReportPayloadSchema,
  expressBeverageSchema,
  formatZodError,
  recordPaymentSchema,
  recordSettlementSchema,
  returnBeverageSchema,
  staffReservationSchema,
  updateReservationSchema,
} from "@/lib/validation";

export type ReservationActionResult = {
  success: boolean;
  message: string;
};

export interface DamageLineInput {
  inventoryItemId: string;
  brokenQty: number;
  lostQty: number;
  notes?: string;
}

export interface SubmitDamageReportPayload {
  reservationId: string;
  generalNotes?: string;
  lines: DamageLineInput[];
}

export interface SubmitDamageReportResult {
  success: boolean;
  message: string;
  totalDamageAmount?: number;
  cautionPaid?: number;
  cautionToRefund?: number;
  extraBalanceDue?: number;
}

/**
 * Enregistre un paiement d'acompte ou de solde (Mobile Money, Espèces, Virement, Carte)
 * dans `runSerializableTransaction`.
 */
export async function recordDepositPayment(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);
    const parsed = recordPaymentSchema.safeParse({
      reservationId: formData.get("reservationId"),
      amount: formData.get("amount"),
      paymentMethod: formData.get("paymentMethod"),
      reference: (formData.get("reference") as string) || undefined,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { reservationId, amount, paymentMethod } = parsed.data;
    const reference =
      parsed.data.reference || `PAY-${Date.now().toString().slice(-6)}`;

    const updatedInfo = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          user: true,
          items: true,
          invoices: true,
          equipments: {
            include: {
              inventoryItem: true,
            },
          },
        },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable en base de données.");
      }

      if (reservation.status === ReservationStatus.CANCELLED) {
        throw new Error(
          "Impossible d'enregistrer un paiement sur une réservation annulée."
        );
      }

      const wasPending = reservation.status === ReservationStatus.PENDING;

      let invoice = reservation.invoices[0];
      if (!invoice) {
        invoice = await tx.invoice.create({
          data: {
            invoiceNumber: `FAC-${reservation.reference.replace("PLZ-", "")}`,
            reservationId: reservation.id,
            userId: reservation.userId,
            amountDue: reservation.totalAmount,
            amountPaid: 0,
            paymentStatus: PaymentStatus.UNPAID,
          },
        });
      }

      await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount,
          paymentMethod,
          reference,
        },
      });

      const newAmountPaid = Number(invoice.amountPaid) + amount;
      const amountDueNum = Number(invoice.amountDue);

      const newPaymentStatus: PaymentStatus =
        newAmountPaid >= amountDueNum
          ? PaymentStatus.PAID
          : PaymentStatus.PARTIALLY_PAID;

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          amountPaid: newAmountPaid,
          paymentStatus: newPaymentStatus,
        },
      });

      if (wasPending && reservation.equipments.length > 0) {
        const period = getReservationPeriod(reservation.items);
        const equipmentIds = reservation.equipments
          .filter((e) => e.inventoryItem.category === "EQUIPMENT")
          .map((e) => e.inventoryItemId);

        const periodAvail =
          period && equipmentIds.length > 0
            ? await getEquipmentAvailabilityForPeriod(
                tx,
                period.startDate,
                period.endDate,
                {
                  excludeReservationId: reservation.id,
                  itemIds: equipmentIds,
                }
              )
            : {};

        for (const eq of reservation.equipments) {
          if (eq.inventoryItem.category === "EQUIPMENT") {
            const availOnDates =
              periodAvail[eq.inventoryItemId] ?? eq.inventoryItem.availableQty;
            if (availOnDates < eq.quantity) {
              throw new Error(
                `Disponibilité matériel insuffisante sur ces dates pour "${eq.inventoryItem.name}" (${availOnDates} disponible(s), ${eq.quantity} requis).`
              );
            }
          } else if (eq.inventoryItem.category === "CONSUMABLE") {
            if (eq.inventoryItem.availableQty < eq.quantity) {
              throw new Error(
                `Stock insuffisant pour "${eq.inventoryItem.name}" (${eq.inventoryItem.availableQty} disponibles, ${eq.quantity} requis).`
              );
            }

            await tx.inventoryItem.update({
              where: { id: eq.inventoryItemId },
              data: {
                availableQty: { decrement: eq.quantity },
                totalQuantity: { decrement: eq.quantity },
              },
            });

            await tx.stockMovement.create({
              data: {
                inventoryItemId: eq.inventoryItemId,
                type: StockMovementType.CONSUMPTION,
                quantity: -Math.abs(eq.quantity),
                description: `Sortie boissons réservation confirmée #${reservation.reference}`,
              },
            });
          }
        }
      }

      const nextStatus =
        reservation.status === ReservationStatus.PENDING
          ? ReservationStatus.CONFIRMED
          : reservation.status;

      const updatedReservation = await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          depositPaid: { increment: amount },
          status: nextStatus,
          ...(nextStatus === ReservationStatus.CONFIRMED
            ? { expiresAt: null }
            : {}),
        },
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "PAYMENT_RECORDED",
        entityType: "Reservation",
        entityId: reservation.id,
        summary: `Encaissement de ${amount.toLocaleString("fr-FR")} FCFA (${paymentMethod}) sur #${reservation.reference}`,
        metadata: { amount, paymentMethod, reference, nextStatus },
      });

      return {
        reference: updatedReservation.reference,
        status: updatedReservation.status,
        invoiceStatus: newPaymentStatus,
        clientEmail: reservation.user.email,
        clientName: `${reservation.user.firstName} ${reservation.user.lastName}`,
        totalDepositPaid: Number(updatedReservation.depositPaid),
        totalAmount: Number(reservation.totalAmount),
      };
    });

    await sendPaymentReceiptEmail({
      to: updatedInfo.clientEmail,
      clientName: updatedInfo.clientName,
      reference: updatedInfo.reference,
      amountPaidNow: amount,
      totalDepositPaid: updatedInfo.totalDepositPaid,
      totalAmount: updatedInfo.totalAmount,
      transactionId: reference,
    }).catch(() => undefined);

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/billing");
    revalidatePath("/admin");
    revalidatePath("/suivi");

    return {
      success: true,
      message: `Paiement enregistré. La réservation #${updatedInfo.reference} est désormais au statut ${updatedInfo.status} (Facture : ${updatedInfo.invoiceStatus}).`,
    };
  } catch (error: unknown) {
    console.error("Erreur recordDepositPayment:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer le paiement.",
    };
  }
}

/**
 * Permet de changer manuellement le statut d'une réservation en respectant la machine à états métier :
 * - Interdit les transitions illégales (ex: CANCELLED -> COMPLETED ou passage direct en COMPLETED sans état des lieux)
 * - Si une réservation CONFIRMED est annulée (CANCELLED), réintègre les boissons non consommées en stock
 * - Si une réservation PENDING passe manuellement en CONFIRMED, déduit les boissons du stock
 * - Si passage en IN_PROGRESS (Check-in), bascule automatiquement les chambres liées en OCCUPIED.
 */
export async function updateReservationStatusAction(
  reservationId: string,
  newStatus: ReservationStatus
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);
    const updated = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          items: {
            include: {
              resource: true,
            },
          },
          equipments: {
            include: {
              inventoryItem: true,
            },
          },
        },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      if (reservation.status === newStatus) {
        return reservation;
      }

      if (!canTransitionManually(reservation.status, newStatus)) {
        if (newStatus === ReservationStatus.COMPLETED) {
          throw new Error(
            "La clôture (COMPLETED) doit obligatoirement être validée depuis l'onglet « Clôture & État des lieux après événement »."
          );
        }
        throw new Error(
          `Transition de statut non autorisée : ${STATUS_LABELS_FR[reservation.status]} → ${STATUS_LABELS_FR[newStatus]}.`
        );
      }

      // Si passage manuel PENDING -> CONFIRMED, vérifier la disponibilité et déduire les consommables
      if (
        reservation.status === ReservationStatus.PENDING &&
        newStatus === ReservationStatus.CONFIRMED
      ) {
        const period = getReservationPeriod(reservation.items);
        const equipmentIds = reservation.equipments
          .filter((e) => e.inventoryItem.category === "EQUIPMENT")
          .map((e) => e.inventoryItemId);

        const periodAvail =
          period && equipmentIds.length > 0
            ? await getEquipmentAvailabilityForPeriod(
                tx,
                period.startDate,
                period.endDate,
                {
                  excludeReservationId: reservation.id,
                  itemIds: equipmentIds,
                }
              )
            : {};

        for (const eq of reservation.equipments) {
          if (eq.inventoryItem.category === "EQUIPMENT") {
            const availOnDates =
              periodAvail[eq.inventoryItemId] ?? eq.inventoryItem.availableQty;
            if (availOnDates < eq.quantity) {
              throw new Error(
                `Disponibilité matériel insuffisante sur ces dates pour "${eq.inventoryItem.name}" (${availOnDates} disponible(s), ${eq.quantity} requis).`
              );
            }
          } else if (eq.inventoryItem.category === "CONSUMABLE") {
            if (eq.inventoryItem.availableQty < eq.quantity) {
              throw new Error(
                `Stock insuffisant pour "${eq.inventoryItem.name}" (${eq.inventoryItem.availableQty} disponibles, ${eq.quantity} requis).`
              );
            }

            await tx.inventoryItem.update({
              where: { id: eq.inventoryItemId },
              data: {
                availableQty: { decrement: eq.quantity },
                totalQuantity: { decrement: eq.quantity },
              },
            });

            await tx.stockMovement.create({
              data: {
                inventoryItemId: eq.inventoryItemId,
                type: StockMovementType.CONSUMPTION,
                quantity: -Math.abs(eq.quantity),
                description: `Sortie boissons réservation confirmée #${reservation.reference}`,
              },
            });
          }
        }
      }

      // Si annulation d'une réservation CONFIRMED, réintégrer les consommables déjà déduits
      if (
        reservation.status === ReservationStatus.CONFIRMED &&
        newStatus === ReservationStatus.CANCELLED
      ) {
        for (const eq of reservation.equipments) {
          if (eq.inventoryItem.category === "CONSUMABLE" && eq.quantity > 0) {
            await tx.inventoryItem.update({
              where: { id: eq.inventoryItemId },
              data: {
                availableQty: { increment: eq.quantity },
                totalQuantity: { increment: eq.quantity },
              },
            });

            await tx.stockMovement.create({
              data: {
                inventoryItemId: eq.inventoryItemId,
                type: StockMovementType.CORRECTION,
                quantity: Math.abs(eq.quantity),
                description: `Réintégration boissons suite à l'annulation de la réservation #${reservation.reference}`,
              },
            });
          }
        }
      }

      // Synchronisation automatique Check-in (IN_PROGRESS) -> Chambres liées en OCCUPIED
      if (newStatus === ReservationStatus.IN_PROGRESS) {
        const roomIds = reservation.items
          .filter((item) => item.resource.type === "ROOM")
          .map((item) => item.resourceId);

        if (roomIds.length > 0) {
          await tx.resource.updateMany({
            where: { id: { in: roomIds } },
            data: { status: ResourceStatus.OCCUPIED },
          });
        }
      }

      const saved = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          status: newStatus,
          ...(newStatus === ReservationStatus.CONFIRMED
            ? { expiresAt: null }
            : {}),
        },
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "RESERVATION_STATUS_CHANGED",
        entityType: "Reservation",
        entityId: reservation.id,
        summary: `Statut #${reservation.reference} : ${reservation.status} → ${newStatus}`,
        metadata: { from: reservation.status, to: newStatus },
      });

      return saved;
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/resources");
    revalidatePath("/staff/rooms");
    revalidatePath("/staff");
    revalidatePath("/admin");

    return {
      success: true,
      message: `Statut de la réservation #${updated.reference} passé à ${newStatus}.`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateReservationStatusAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Erreur lors de la mise à jour du statut.",
    };
  }
}

/**
 * COMPTOIR EXPRESS : Ajoute des boissons/liqueurs supplémentaires consommées pendant la fête.
 * Exécuté dans `runSerializableTransaction` :
 * 1. Vérifie que la réservation est bien CONFIRMED ou IN_PROGRESS
 * 2. Met à jour ou crée l'entrée dans `ReservationEquipment`
 * 3. Déduit le stock de `InventoryItem.availableQty` et `totalQuantity` + crée un `StockMovement` (CONSUMPTION)
 * 4. Recalcule `Reservation.totalAmount` et met à jour la facture (`Invoice.amountDue` & `paymentStatus`).
 */
export async function addExpressBeverageAction(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]);
    const parsed = expressBeverageSchema.safeParse({
      reservationId: formData.get("reservationId"),
      inventoryItemId: formData.get("inventoryItemId"),
      quantity: formData.get("quantity"),
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { reservationId, inventoryItemId, quantity } = parsed.data;

    const info = await runSerializableTransaction(async (tx) => {
      const [reservation, item] = await Promise.all([
        tx.reservation.findUnique({
          where: { id: reservationId },
          include: { invoices: true },
        }),
        tx.inventoryItem.findUnique({
          where: { id: inventoryItemId },
        }),
      ]);

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      if (!canAdjustBeverages(reservation.status)) {
        throw new Error(
          `L'ajout de boissons au Comptoir Express n'est autorisé que pour une réservation Confirmée ou En cours (statut actuel : ${STATUS_LABELS_FR[reservation.status]}).`
        );
      }

      if (!item || item.category !== "CONSUMABLE") {
        throw new Error("Boisson / consommable introuvable.");
      }

      if (item.availableQty < quantity) {
        throw new Error(
          `Stock insuffisant pour "${item.name}" (${item.availableQty} disponibles, ${quantity} demandés).`
        );
      }

      const unitPriceNum = Number(item.unitPrice);
      const addedCost = unitPriceNum * quantity;

      // 1. Mise à jour ou création dans ReservationEquipment
      await tx.reservationEquipment.upsert({
        where: {
          reservationId_inventoryItemId: {
            reservationId: reservation.id,
            inventoryItemId: item.id,
          },
        },
        update: {
          quantity: { increment: quantity },
        },
        create: {
          reservationId: reservation.id,
          inventoryItemId: item.id,
          quantity,
          unitPrice: unitPriceNum,
        },
      });

      // 2. Déduction du stock réel et création du StockMovement négatif (CONSUMPTION)
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: {
          availableQty: { decrement: quantity },
          totalQuantity: { decrement: quantity },
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryItemId: item.id,
          type: StockMovementType.CONSUMPTION,
          quantity: -Math.abs(quantity),
          description: `Comptoir Express — Ajout pendant l'événement #${reservation.reference}`,
        },
      });

      // 3. Recalcul de Reservation.totalAmount et de la facture Invoice
      const newTotalAmount = Number(reservation.totalAmount) + addedCost;
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          totalAmount: newTotalAmount,
        },
      });

      const invoice = reservation.invoices[0];
      if (invoice) {
        const newAmountDue = Number(invoice.amountDue) + addedCost;
        const paid = Number(invoice.amountPaid);
        const newPaymentStatus: PaymentStatus =
          paid >= newAmountDue
            ? PaymentStatus.PAID
            : paid > 0
            ? PaymentStatus.PARTIALLY_PAID
            : PaymentStatus.UNPAID;

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            amountDue: newAmountDue,
            paymentStatus: newPaymentStatus,
          },
        });
      }

      return {
        itemName: item.name,
        quantity,
        addedCost,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/billing");

    return {
      success: true,
      message: `+${info.quantity} × "${info.itemName}" ajouté(s) au dossier (+${info.addedCost.toLocaleString("fr-FR")} FCFA). Stock et facture mis à jour.`,
    };
  } catch (error: unknown) {
    console.error("Erreur addExpressBeverageAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'ajouter les boissons supplémentaires.",
    };
  }
}

/**
 * RETOUR DE BOISSONS NON OUVERTES :
 * En fin d'événement, réintègre la quantité non consommée dans `InventoryItem.availableQty`
 * via un `StockMovement` de type `CORRECTION`, met à jour `ReservationEquipment` et déduit
 * le montant correspondant de `Reservation.totalAmount` et de la facture finale (`Invoice`).
 */
export async function returnUnopenedBeveragesAction(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]);
    const parsed = returnBeverageSchema.safeParse({
      reservationId: formData.get("reservationId"),
      inventoryItemId: formData.get("inventoryItemId"),
      returnedQty: formData.get("returnedQty"),
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { reservationId, inventoryItemId, returnedQty } = parsed.data;

    const info = await runSerializableTransaction(async (tx) => {
      const [reservation, existingLine, item] = await Promise.all([
        tx.reservation.findUnique({
          where: { id: reservationId },
          include: { invoices: true },
        }),
        tx.reservationEquipment.findUnique({
          where: {
            reservationId_inventoryItemId: {
              reservationId,
              inventoryItemId,
            },
          },
        }),
        tx.inventoryItem.findUnique({
          where: { id: inventoryItemId },
        }),
      ]);

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      if (!canAdjustBeverages(reservation.status)) {
        throw new Error(
          `Le retour de boissons non ouvertes n'est autorisé que pour une réservation Confirmée ou En cours (statut actuel : ${STATUS_LABELS_FR[reservation.status]}).`
        );
      }

      if (!existingLine || !item) {
        throw new Error("Ligne de boisson introuvable sur cette réservation.");
      }

      if (returnedQty > existingLine.quantity) {
        throw new Error(
          `Impossible de retourner ${returnedQty} unités (seulement ${existingLine.quantity} facturées sur ce dossier).`
        );
      }

      const unitPriceNum = Number(existingLine.unitPrice);
      const deductedCredit = unitPriceNum * returnedQty;

      // 1. Mise à jour ou suppression de la ligne dans ReservationEquipment
      if (returnedQty === existingLine.quantity) {
        await tx.reservationEquipment.delete({
          where: { id: existingLine.id },
        });
      } else {
        await tx.reservationEquipment.update({
          where: { id: existingLine.id },
          data: {
            quantity: { decrement: returnedQty },
          },
        });
      }

      // 2. Réintégration dans InventoryItem.availableQty et totalQuantity + StockMovement (CORRECTION)
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: {
          availableQty: { increment: returnedQty },
          totalQuantity: { increment: returnedQty },
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryItemId: item.id,
          type: StockMovementType.CORRECTION,
          quantity: Math.abs(returnedQty),
          description: `Retour de boissons non ouvertes — Fin d'événement #${reservation.reference}`,
        },
      });

      // 3. Déduction du montant sur Reservation.totalAmount et sur la facture finale Invoice
      const newTotalAmount = Math.max(
        0,
        Number(reservation.totalAmount) - deductedCredit
      );

      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          totalAmount: newTotalAmount,
        },
      });

      const invoice = reservation.invoices[0];
      if (invoice) {
        const newAmountDue = Math.max(
          0,
          Number(invoice.amountDue) - deductedCredit
        );
        const paid = Number(invoice.amountPaid);
        const newPaymentStatus: PaymentStatus =
          newAmountDue === 0
            ? paid > 0
              ? PaymentStatus.PAID
              : PaymentStatus.UNPAID
            : paid >= newAmountDue
            ? PaymentStatus.PAID
            : paid > 0
            ? PaymentStatus.PARTIALLY_PAID
            : PaymentStatus.UNPAID;

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            amountDue: newAmountDue,
            paymentStatus: newPaymentStatus,
          },
        });
      }

      return {
        itemName: item.name,
        returnedQty,
        deductedCredit,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/billing");

    return {
      success: true,
      message: `Retour validé : ${info.returnedQty} × "${info.itemName}" réintégré(s) en stock (StockMovement CORRECTION) et -${info.deductedCredit.toLocaleString("fr-FR")} FCFA déduits de la facture.`,
    };
  } catch (error: unknown) {
    console.error("Erreur returnUnopenedBeveragesAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer le retour de boissons.",
    };
  }
}

/**
 * Clôture l'événement après état des lieux contradictoire du matériel dans `runSerializableTransaction`.
 * Protégé contre toute double exécution (statut déjà COMPLETED ou rapports existants).
 */
export async function submitPostEventDamageReport(
  payload: SubmitDamageReportPayload
): Promise<SubmitDamageReportResult> {
  try {
    const session = await requireActiveStaffRole([
      "ADMIN",
      "RECEPTIONIST",
      "STOCK_MANAGER",
    ]);
    const parsed = damageReportPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }
    const validPayload = parsed.data;

    const settlement = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: validPayload.reservationId },
        include: {
          damageReports: true,
          items: {
            include: {
              resource: true,
            },
          },
          equipments: {
            include: {
              inventoryItem: true,
            },
          },
        },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable en base de données.");
      }

      if (
        reservation.status === ReservationStatus.COMPLETED ||
        reservation.damageReports.length > 0
      ) {
        throw new Error(
          `Cette réservation (#${reservation.reference}) a déjà fait l'objet d'une clôture et d'un état des lieux contradictoire.`
        );
      }

      if (!canCloseWithInspection(reservation.status)) {
        throw new Error(
          `Impossible de clôturer une réservation au statut « ${STATUS_LABELS_FR[reservation.status]} ». La réservation doit être Confirmée ou En cours.`
        );
      }

      const eqMap = new Map(
        reservation.equipments.map((e) => [e.inventoryItemId, e])
      );

      let totalDamageAmount = 0;

      for (const line of validPayload.lines) {
        const brokenQty = Math.max(0, Math.floor(Number(line.brokenQty) || 0));
        const lostQty = Math.max(0, Math.floor(Number(line.lostQty) || 0));
        const totalIncidentQty = brokenQty + lostQty;

        if (totalIncidentQty === 0) continue;

        const rentedEntry = eqMap.get(line.inventoryItemId);
        if (!rentedEntry) {
          throw new Error(
            "Un article du rapport d'état des lieux ne fait pas partie de cette réservation."
          );
        }

        if (totalIncidentQty > rentedEntry.quantity) {
          throw new Error(
            `La somme cassée + perdue (${totalIncidentQty}) pour "${rentedEntry.inventoryItem.name}" dépasse la quantité louée (${rentedEntry.quantity}).`
          );
        }

        const item = rentedEntry.inventoryItem;
        const nextTotalQty = Math.max(0, item.totalQuantity - totalIncidentQty);
        const nextAvailQty = Math.max(0, item.availableQty - totalIncidentQty);

        const replacementCostUnit = item.replacementCost
          ? Number(item.replacementCost)
          : Number(item.unitPrice) * 5;

        const deductedAmount = totalIncidentQty * replacementCostUnit;
        totalDamageAmount += deductedAmount;

        await tx.damageReport.create({
          data: {
            reservationId: reservation.id,
            inventoryItemId: item.id,
            brokenQty,
            lostQty,
            deductedAmount,
            notes:
              line.notes?.trim() ||
              validPayload.generalNotes?.trim() ||
              `État des lieux post-événement #${reservation.reference} : ${brokenQty} cassé(s), ${lostQty} perdu(s)`,
          },
        });

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            totalQuantity: nextTotalQty,
            availableQty: nextAvailQty,
          },
        });

        await tx.stockMovement.create({
          data: {
            inventoryItemId: item.id,
            type: StockMovementType.DAMAGE,
            quantity: -Math.abs(totalIncidentQty),
            description: `Rapport de casse/perte #${reservation.reference} (${brokenQty} cassé(s), ${lostQty} perdu(s))`,
          },
        });
      }

      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          status: ReservationStatus.COMPLETED,
        },
      });

      const roomIdsToClean = Array.from(
        new Set(
          reservation.items
            .filter(
              (item) =>
                item.resource.type === "ROOM" &&
                item.resource.status !== ResourceStatus.CLEANING &&
                item.resource.status !== ResourceStatus.MAINTENANCE
            )
            .map((item) => item.resourceId)
        )
      );

      if (roomIdsToClean.length > 0) {
        await tx.resource.updateMany({
          where: { id: { in: roomIdsToClean } },
          data: { status: ResourceStatus.CLEANING },
        });
      }

      const cautionPaid = Number(reservation.cautionPaid);
      const cautionToRefund = Math.max(0, cautionPaid - totalDamageAmount);
      const extraBalanceDue = Math.max(0, totalDamageAmount - cautionPaid);

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "DAMAGE_REPORT_SUBMITTED",
        entityType: "Reservation",
        entityId: reservation.id,
        summary: `Clôture & état des lieux #${reservation.reference} (casse/perte : ${totalDamageAmount.toLocaleString("fr-FR")} FCFA, caution restituable : ${cautionToRefund.toLocaleString("fr-FR")} FCFA).`,
        metadata: {
          totalDamageAmount,
          cautionToRefund,
          extraBalanceDue,
          roomsMovedToCleaning: roomIdsToClean.length,
        },
      });

      return {
        reference: reservation.reference,
        totalDamageAmount,
        cautionPaid,
        cautionToRefund,
        extraBalanceDue,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${validPayload.reservationId}`);
    revalidatePath(`/admin/reservations/${validPayload.reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/resources");
    revalidatePath("/admin/equipment-sheets");
    revalidatePath("/admin/billing");
    revalidatePath("/admin/calendar");
    revalidatePath("/admin");
    revalidatePath("/staff");
    revalidatePath("/staff/rooms");
    revalidatePath("/staff/inventory-check");
    revalidatePath(`/staff/inventory-check/${validPayload.reservationId}`);

    return {
      success: true,
      message: `Clôture et état des lieux validés pour #${settlement.reference}. Stock mis à jour et caution liquidée.`,
      totalDamageAmount: settlement.totalDamageAmount,
      cautionPaid: settlement.cautionPaid,
      cautionToRefund: settlement.cautionToRefund,
      extraBalanceDue: settlement.extraBalanceDue,
    };
  } catch (error: unknown) {
    console.error("Erreur submitPostEventDamageReport:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer le rapport de casse en base de données.",
    };
  }
}

export interface CreateStaffReservationInput {
  startDate: string;
  endDate: string;
  selectedResourceIds: string[];
  selectedInventory: Array<{ inventoryItemId: string; quantity: number }>;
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
  customTotalAmount?: number | null;
  customCautionAmount?: number | null;
}

export interface CreateStaffReservationResult {
  success: boolean;
  message: string;
  reservationId?: string;
  reference?: string;
}

/**
 * Crée une nouvelle réservation depuis le Back-Office (ADMIN ou RECEPTIONIST).
 * Seul le rôle ADMIN peut surcharger manuellement le prix total ou la caution ;
 * pour RECEPTIONIST, les montants sont strictement calculés depuis les tarifs de base.
 */
export async function createStaffReservationAction(
  input: CreateStaffReservationInput
): Promise<CreateStaffReservationResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);

    const hasCustomPricing =
      (input.customTotalAmount !== undefined &&
        input.customTotalAmount !== null) ||
      (input.customCautionAmount !== undefined &&
        input.customCautionAmount !== null);

    if (hasCustomPricing && session.role !== "ADMIN") {
      return {
        success: false,
        message:
          "Accès refusé : seul le rôle ADMIN peut modifier les tarifs de base ou ajuster manuellement une caution.",
      };
    }

    const parsed = staffReservationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const startDate = new Date(parsed.data.startDate);
    const endDate = new Date(parsed.data.endDate);

    const created = await runSerializableTransaction((tx) =>
      executeCreateReservationInTx(tx, {
        startDate,
        endDate,
        selectedResourceIds: parsed.data.selectedResourceIds,
        selectedInventory: parsed.data.selectedInventory,
        client: parsed.data.client,
        adminOverrides:
          session.role === "ADMIN"
            ? {
                customTotalAmount: parsed.data.customTotalAmount,
                customCautionAmount: parsed.data.customCautionAmount,
              }
            : undefined,
      })
    );

    revalidatePath("/admin");
    revalidatePath("/admin/calendar");
    revalidatePath("/admin/reservations");
    revalidatePath("/admin/billing");
    revalidatePath("/admin/equipment-sheets");
    revalidatePath("/staff");
    revalidatePath("/booking");

    return {
      success: true,
      message: `Réservation #${created.reference} créée avec succès.`,
      reservationId: created.reservationId,
      reference: created.reference,
    };
  } catch (error: unknown) {
    console.error("Erreur createStaffReservationAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de créer la réservation.",
    };
  }
}

/**
 * Supprime un paiement enregistré sur une facture et recalcule le dossier et le solde.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN (interdit au Réceptionniste).
 */
export async function deletePaymentAction(
  paymentId: string,
  reservationId: string
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN"]);
    if (!paymentId || !reservationId) {
      return {
        success: false,
        message: "Identifiant de paiement ou de réservation manquant.",
      };
    }

    const summary = await runSerializableTransaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          invoice: {
            include: {
              reservation: true,
            },
          },
        },
      });

      if (!payment || payment.invoice.reservationId !== reservationId) {
        throw new Error("Paiement introuvable sur cette réservation.");
      }

      const deletedAmount = Number(payment.amount);

      await tx.payment.delete({
        where: { id: payment.id },
      });

      const remainingPayments = await tx.payment.findMany({
        where: { invoiceId: payment.invoiceId },
      });
      const totalPaidOnInvoice = remainingPayments.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );
      const amountDue = Number(payment.invoice.amountDue);

      const nextPaymentStatus: PaymentStatus =
        totalPaidOnInvoice >= amountDue && amountDue > 0
          ? PaymentStatus.PAID
          : totalPaidOnInvoice > 0
          ? PaymentStatus.PARTIALLY_PAID
          : PaymentStatus.UNPAID;

      await tx.invoice.update({
        where: { id: payment.invoiceId },
        data: {
          amountPaid: totalPaidOnInvoice,
          paymentStatus: nextPaymentStatus,
        },
      });

      const allResInvoices = await tx.invoice.findMany({
        where: { reservationId },
        select: { amountPaid: true },
      });
      const totalDepositPaid = allResInvoices.reduce(
        (sum, inv) => sum + Number(inv.amountPaid),
        0
      );

      await tx.reservation.update({
        where: { id: reservationId },
        data: { depositPaid: totalDepositPaid },
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "PAYMENT_DELETED",
        entityType: "Reservation",
        entityId: reservationId,
        summary: `Suppression paiement de ${deletedAmount.toLocaleString("fr-FR")} FCFA sur #${payment.invoice.reservation.reference}.`,
        metadata: { paymentId, deletedAmount, totalDepositPaid },
      });

      return {
        reference: payment.invoice.reservation.reference,
        deletedAmount,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/billing");
    revalidatePath("/admin");

    return {
      success: true,
      message: `Paiement de ${summary.deletedAmount.toLocaleString("fr-FR")} FCFA supprimé du dossier #${summary.reference}. Soldes recalculés.`,
    };
  } catch (error: unknown) {
    console.error("Erreur deletePaymentAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de supprimer ce paiement.",
    };
  }
}

/**
 * Ajuste manuellement le montant de la caution matériel d'une réservation.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function adjustReservationCautionAction(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN"]);
    const parsed = adjustCautionSchema.safeParse({
      reservationId: formData.get("reservationId"),
      cautionPaid: formData.get("cautionPaid"),
      reason: (formData.get("reason") as string) || undefined,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { reservationId, cautionPaid: newCaution, reason } = parsed.data;

    const updated = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      const auditEntry = reason
        ? `[Caution ajustée à ${newCaution.toLocaleString("fr-FR")} FCFA : ${reason}]`
        : null;
      const nextNotes = auditEntry
        ? [reservation.notes, auditEntry].filter(Boolean).join(" | ")
        : reservation.notes;

      const nextCautionRecord = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          cautionPaid: newCaution,
          notes: nextNotes,
        },
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "CAUTION_ADJUSTED",
        entityType: "Reservation",
        entityId: reservationId,
        summary: `Ajustement manuel caution #${nextCautionRecord.reference} à ${newCaution.toLocaleString("fr-FR")} FCFA${reason ? ` (${reason})` : ""}.`,
        metadata: {
          previousCaution: Number(reservation.cautionPaid),
          newCaution,
          reason: reason ?? null,
        },
      });

      return nextCautionRecord;
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/billing");
    revalidatePath("/staff/inventory-check");
    revalidatePath(`/staff/inventory-check/${reservationId}`);

    return {
      success: true,
      message: `Caution du dossier #${updated.reference} ajustée à ${newCaution.toLocaleString("fr-FR")} FCFA.`,
    };
  } catch (error: unknown) {
    console.error("Erreur adjustReservationCautionAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'ajuster le montant de la caution.",
    };
  }
}

/**
 * Supprime une réservation annulée ou en attente sans encaissements actifs.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function deleteReservationAction(
  reservationId: string
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN"]);
    if (!reservationId) {
      return { success: false, message: "Identifiant de réservation manquant." };
    }

    const ref = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          invoices: { include: { payments: true } },
          equipments: { include: { inventoryItem: true } },
        },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      const hasPayments = reservation.invoices.some(
        (inv) => inv.payments.length > 0
      );
      if (hasPayments) {
        throw new Error(
          "Suppression impossible tant que des paiements sont enregistrés. Supprimez d'abord les paiements."
        );
      }

      if (
        reservation.status === ReservationStatus.IN_PROGRESS ||
        reservation.status === ReservationStatus.COMPLETED
      ) {
        throw new Error(
          "Impossible de supprimer un événement en cours (IN_PROGRESS) ou déjà clôturé (COMPLETED)."
        );
      }

      // Si le dossier était CONFIRMED (sans paiement), réintègre les boissons déduites à la confirmation
      if (reservation.status === ReservationStatus.CONFIRMED) {
        for (const eq of reservation.equipments) {
          if (eq.inventoryItem.category === "CONSUMABLE" && eq.quantity > 0) {
            await tx.inventoryItem.update({
              where: { id: eq.inventoryItemId },
              data: {
                availableQty: { increment: eq.quantity },
                totalQuantity: { increment: eq.quantity },
              },
            });

            await tx.stockMovement.create({
              data: {
                inventoryItemId: eq.inventoryItemId,
                type: StockMovementType.CORRECTION,
                quantity: Math.abs(eq.quantity),
                description: `Réintégration boissons suite à la suppression du dossier confirmé #${reservation.reference}`,
              },
            });
          }
        }
      }

      for (const inv of reservation.invoices) {
        await tx.invoice.delete({ where: { id: inv.id } });
      }
      await tx.damageReport.deleteMany({ where: { reservationId } });
      await tx.reservationEquipment.deleteMany({ where: { reservationId } });
      await tx.reservationItem.deleteMany({ where: { reservationId } });
      await tx.reservation.delete({ where: { id: reservationId } });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "RESERVATION_DELETED",
        entityType: "Reservation",
        entityId: reservationId,
        summary: `Suppression définitive du dossier #${reservation.reference}.`,
        metadata: { reference: reservation.reference },
      });

      return reservation.reference;
    });

    revalidatePath("/admin/reservations");
    revalidatePath("/admin/calendar");
    revalidatePath("/admin/billing");
    revalidatePath("/admin/equipment-sheets");
    revalidatePath("/admin");

    return {
      success: true,
      message: `Réservation #${ref} supprimée définitivement.`,
    };
  } catch (error: unknown) {
    console.error("Erreur deleteReservationAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de supprimer la réservation.",
    };
  }
}

export interface UpdateReservationActionInput {
  reservationId: string;
  startDate: string;
  endDate: string;
  selectedResourceIds: string[];
  selectedInventory: Array<{ inventoryItemId: string; quantity: number }>;
  notes?: string;
  customTotalAmount?: number | null;
  customCautionAmount?: number | null;
}

export interface RecordSettlementResult extends ReservationActionResult {
  settlement?: {
    id: string;
    reservationId: string;
    type: SettlementType;
    amount: number;
    paymentMethod: PaymentMethod;
    reference: string | null;
    notes: string | null;
    processedBy: string;
    settledAt: string;
  };
}

/**
 * Met à jour transactionnellement les dates, espaces, quantités et notes d'un dossier existant
 * (PENDING ou CONFIRMED), recalcule le total, la caution et la facture, et journalise l'audit.
 */
export async function updateReservationAction(
  input: UpdateReservationActionInput
): Promise<ReservationActionResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);

    const hasCustomPricing =
      (input.customTotalAmount !== undefined &&
        input.customTotalAmount !== null) ||
      (input.customCautionAmount !== undefined &&
        input.customCautionAmount !== null);

    if (hasCustomPricing && session.role !== "ADMIN") {
      return {
        success: false,
        message:
          "Accès refusé : seul le rôle ADMIN peut surcharger le montant total ou la caution.",
      };
    }

    const parsed = updateReservationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const startDate = new Date(parsed.data.startDate);
    const endDate = new Date(parsed.data.endDate);

    const updated = await runSerializableTransaction(async (tx) => {
      const result = await executeUpdateReservationInTx(tx, {
        reservationId: parsed.data.reservationId,
        startDate,
        endDate,
        selectedResourceIds: parsed.data.selectedResourceIds,
        selectedInventory: parsed.data.selectedInventory,
        notes: parsed.data.notes,
        adminOverrides:
          session.role === "ADMIN"
            ? {
                customTotalAmount: parsed.data.customTotalAmount,
                customCautionAmount: parsed.data.customCautionAmount,
              }
            : undefined,
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action: "RESERVATION_UPDATED",
        entityType: "Reservation",
        entityId: result.reservationId,
        summary: `Modification du dossier #${result.reference} (Total : ${result.totalAmount.toLocaleString("fr-FR")} FCFA, Caution : ${result.cautionAmount.toLocaleString("fr-FR")} FCFA).`,
        metadata: {
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          resourceCount: parsed.data.selectedResourceIds.length,
          inventoryCount: parsed.data.selectedInventory.length,
          totalAmount: result.totalAmount,
          cautionAmount: result.cautionAmount,
        },
      });

      return result;
    });

    revalidatePath("/admin");
    revalidatePath("/admin/calendar");
    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${updated.reservationId}`);
    revalidatePath(`/admin/reservations/${updated.reservationId}/edit`);
    revalidatePath(`/admin/reservations/${updated.reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/billing");
    revalidatePath("/admin/equipment-sheets");
    revalidatePath("/staff");
    revalidatePath("/booking");

    return {
      success: true,
      message: `Dossier #${updated.reference} mis à jour avec succès (Nouveau total : ${updated.totalAmount.toLocaleString("fr-FR")} FCFA).`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateReservationAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier la réservation.",
    };
  }
}

/**
 * Enregistre une restitution de caution (`CAUTION_REFUND` : ADMIN/RECEPTIONIST)
 * ou un remboursement d'acompte/paiement (`PAYMENT_REFUND` : ADMIN uniquement).
 */
export async function recordSettlementAction(
  formData: FormData
): Promise<RecordSettlementResult> {
  try {
    const session = await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);

    const parsed = recordSettlementSchema.safeParse({
      reservationId: formData.get("reservationId"),
      type: formData.get("type"),
      amount: formData.get("amount"),
      paymentMethod: formData.get("paymentMethod"),
      reference: (formData.get("reference") as string) || undefined,
      notes: (formData.get("notes") as string) || undefined,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { reservationId, type, amount, paymentMethod, reference, notes } =
      parsed.data;

    if (type === "PAYMENT_REFUND" && session.role !== "ADMIN") {
      return {
        success: false,
        message:
          "Accès refusé : seul un administrateur (ADMIN) peut enregistrer un remboursement d'acompte ou de paiement.",
      };
    }

    const result = await runSerializableTransaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
          damageReports: true,
          settlements: true,
          invoices: true,
        },
      });

      if (!reservation) {
        throw new Error("Réservation introuvable.");
      }

      if (type === "CAUTION_REFUND") {
        const cautionPaid = Number(reservation.cautionPaid);
        const totalDamages = reservation.damageReports.reduce(
          (sum, d) => sum + Number(d.deductedAmount),
          0
        );
        const netRefundable = Math.max(0, cautionPaid - totalDamages);
        const alreadyRefunded = reservation.settlements
          .filter((s) => s.type === SettlementType.CAUTION_REFUND)
          .reduce((sum, s) => sum + Number(s.amount), 0);
        const remaining = Math.max(0, netRefundable - alreadyRefunded);

        if (amount > remaining) {
          throw new Error(
            `Montant (${amount.toLocaleString("fr-FR")} FCFA) supérieur au solde de caution restituable (${remaining.toLocaleString("fr-FR")} FCFA).`
          );
        }
      } else {
        const depositPaid = Number(reservation.depositPaid);
        const alreadyRefunded = reservation.settlements
          .filter((s) => s.type === SettlementType.PAYMENT_REFUND)
          .reduce((sum, s) => sum + Number(s.amount), 0);
        const remaining = Math.max(0, depositPaid - alreadyRefunded);

        if (amount > remaining) {
          throw new Error(
            `Montant (${amount.toLocaleString("fr-FR")} FCFA) supérieur aux encaissements remboursables (${remaining.toLocaleString("fr-FR")} FCFA).`
          );
        }

        if (alreadyRefunded + amount >= depositPaid && depositPaid > 0) {
          const primaryInvoice = reservation.invoices[0];
          if (primaryInvoice) {
            await tx.invoice.update({
              where: { id: primaryInvoice.id },
              data: { paymentStatus: PaymentStatus.REFUNDED },
            });
          }
        }
      }

      const createdSettlement = await tx.cautionSettlement.create({
        data: {
          reservationId: reservation.id,
          type:
            type === "PAYMENT_REFUND"
              ? SettlementType.PAYMENT_REFUND
              : SettlementType.CAUTION_REFUND,
          amount,
          paymentMethod: paymentMethod as PaymentMethod,
          reference: reference || null,
          notes: notes || null,
          processedBy: session.name,
        },
      });

      await writeAuditLog(tx, {
        actorId: session.sub,
        actorEmail: session.email,
        actorName: session.name,
        actorRole: session.role,
        action:
          type === "PAYMENT_REFUND"
            ? "PAYMENT_REFUND_RECORDED"
            : "CAUTION_REFUND_RECORDED",
        entityType: "Reservation",
        entityId: reservation.id,
        summary: `${type === "PAYMENT_REFUND" ? "Remboursement paiement" : "Restitution caution"} de ${amount.toLocaleString("fr-FR")} FCFA sur #${reservation.reference} (${paymentMethod}).`,
        metadata: {
          settlementId: createdSettlement.id,
          type,
          amount,
          paymentMethod,
          reference: reference || null,
        },
      });

      return {
        reference: reservation.reference,
        createdSettlement,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/billing");
    revalidatePath("/admin");

    return {
      success: true,
      message: `${type === "PAYMENT_REFUND" ? "Remboursement client" : "Restitution de caution"} de ${amount.toLocaleString("fr-FR")} FCFA enregistré pour #${result.reference}.`,
      settlement: {
        id: result.createdSettlement.id,
        reservationId: result.createdSettlement.reservationId,
        type: result.createdSettlement.type,
        amount: Number(result.createdSettlement.amount),
        paymentMethod: result.createdSettlement.paymentMethod,
        reference: result.createdSettlement.reference,
        notes: result.createdSettlement.notes,
        processedBy: result.createdSettlement.processedBy,
        settledAt: result.createdSettlement.settledAt.toISOString(),
      },
    };
  } catch (error: unknown) {
    console.error("Erreur recordSettlementAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible d'enregistrer l'opération de remboursement / restitution.",
    };
  }
}
