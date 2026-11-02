"use server";

import { revalidatePath } from "next/cache";
import {
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  StockMovementType,
} from "@prisma/client";
import prisma from "@/lib/prisma";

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
 * dans `prisma.$transaction`.
 */
export async function recordDepositPayment(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    const reservationId = formData.get("reservationId") as string;
    const amount = parseFloat(formData.get("amount") as string);
    const paymentMethod = formData.get("paymentMethod") as PaymentMethod;
    const reference =
      (formData.get("reference") as string)?.trim() ||
      `PAY-${Date.now().toString().slice(-6)}`;

    if (!reservationId) {
      return {
        success: false,
        message: "Identifiant de réservation manquant.",
      };
    }

    if (isNaN(amount) || amount <= 0) {
      return {
        success: false,
        message: "Le montant du paiement doit être supérieur à 0.",
      };
    }

    const validMethods: PaymentMethod[] = [
      PaymentMethod.MOBILE_MONEY,
      PaymentMethod.CASH,
      PaymentMethod.BANK_TRANSFER,
      PaymentMethod.CREDIT_CARD,
    ];

    if (!validMethods.includes(paymentMethod)) {
      return {
        success: false,
        message: "Mode de paiement invalide.",
      };
    }

    const updatedInfo = await prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: {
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

      if (wasPending) {
        for (const eq of reservation.equipments) {
          if (eq.inventoryItem.availableQty < eq.quantity) {
            throw new Error(
              `Stock insuffisant pour "${eq.inventoryItem.name}" (${eq.inventoryItem.availableQty} disponibles, ${eq.quantity} requis).`
            );
          }

          if (eq.inventoryItem.category === "CONSUMABLE") {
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
        },
      });

      return {
        reference: updatedReservation.reference,
        status: updatedReservation.status,
        invoiceStatus: newPaymentStatus,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin");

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
 * Permet de changer manuellement le statut d'une réservation.
 */
export async function updateReservationStatusAction(
  reservationId: string,
  newStatus: ReservationStatus
): Promise<ReservationActionResult> {
  try {
    const updated = await prisma.reservation.update({
      where: { id: reservationId },
      data: { status: newStatus },
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${reservationId}`);
    revalidatePath(`/admin/reservations/${reservationId}/print`);
    revalidatePath("/admin");

    return {
      success: true,
      message: `Statut de la réservation #${updated.reference} passé à ${newStatus}.`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateReservationStatusAction:", error);
    return {
      success: false,
      message: "Erreur lors de la mise à jour du statut.",
    };
  }
}

/**
 * COMPTOIR EXPRESS : Ajoute des boissons/liqueurs supplémentaires consommées pendant la fête.
 * Exécuté dans `prisma.$transaction` :
 * 1. Met à jour ou crée l'entrée dans `ReservationEquipment`
 * 2. Déduit le stock de `InventoryItem.availableQty` et `totalQuantity` + crée un `StockMovement` (CONSUMPTION)
 * 3. Recalcule `Reservation.totalAmount` et met à jour la facture (`Invoice.amountDue` & `paymentStatus`).
 */
export async function addExpressBeverageAction(
  formData: FormData
): Promise<ReservationActionResult> {
  try {
    const reservationId = formData.get("reservationId") as string;
    const inventoryItemId = formData.get("inventoryItemId") as string;
    const quantity = parseInt(formData.get("quantity") as string, 10);

    if (!reservationId || !inventoryItemId) {
      return {
        success: false,
        message: "Réservation ou boisson non spécifiée.",
      };
    }

    if (isNaN(quantity) || quantity <= 0) {
      return {
        success: false,
        message: "Veuillez saisir une quantité supérieure à 0.",
      };
    }

    const info = await prisma.$transaction(async (tx) => {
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
    const reservationId = formData.get("reservationId") as string;
    const inventoryItemId = formData.get("inventoryItemId") as string;
    const returnedQty = parseInt(formData.get("returnedQty") as string, 10);

    if (!reservationId || !inventoryItemId) {
      return {
        success: false,
        message: "Paramètres de retour manquants.",
      };
    }

    if (isNaN(returnedQty) || returnedQty <= 0) {
      return {
        success: false,
        message: "La quantité retournée doit être supérieure à 0.",
      };
    }

    const info = await prisma.$transaction(async (tx) => {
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

      if (!reservation || !existingLine || !item) {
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
          paid >= newAmountDue && newAmountDue > 0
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
 * Clôture l'événement après état des lieux contradictoire du matériel dans `prisma.$transaction`.
 */
export async function submitPostEventDamageReport(
  payload: SubmitDamageReportPayload
): Promise<SubmitDamageReportResult> {
  try {
    if (!payload.reservationId) {
      return {
        success: false,
        message: "Identifiant de réservation manquant.",
      };
    }

    const settlement = await prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: payload.reservationId },
        include: {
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

      const eqMap = new Map(
        reservation.equipments.map((e) => [e.inventoryItemId, e])
      );

      let totalDamageAmount = 0;

      for (const line of payload.lines) {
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
              payload.generalNotes?.trim() ||
              `État des lieux post-événement #${reservation.reference} : ${brokenQty} cassé(s), ${lostQty} perdu(s)`,
          },
        });

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            totalQuantity: { decrement: totalIncidentQty },
            availableQty: { decrement: totalIncidentQty },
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

      const cautionPaid = Number(reservation.cautionPaid);
      const cautionToRefund = Math.max(0, cautionPaid - totalDamageAmount);
      const extraBalanceDue = Math.max(0, totalDamageAmount - cautionPaid);

      return {
        reference: reservation.reference,
        totalDamageAmount,
        cautionPaid,
        cautionToRefund,
        extraBalanceDue,
      };
    });

    revalidatePath("/admin/reservations");
    revalidatePath(`/admin/reservations/${payload.reservationId}`);
    revalidatePath(`/admin/reservations/${payload.reservationId}/print`);
    revalidatePath("/admin/inventory");
    revalidatePath("/admin");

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
