import crypto from "node:crypto";
import {
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  StockMovementType,
} from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import {
  getEquipmentAvailabilityForPeriod,
  getReservationPeriod,
} from "@/lib/equipment-availability";
import { sendPaymentReceiptEmail } from "@/lib/notifications";
import { runSerializableTransaction } from "@/lib/transactions";

export class PaymentWebhookBusinessError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = "PaymentWebhookBusinessError";
    this.statusCode = statusCode;
  }
}

export interface PaymentGatewayConfig {
  provider: string;
  checkoutBaseUrl: string;
  isSimulation: boolean;
}

export function getPaymentProviderConfig(): PaymentGatewayConfig {
  const provider = (process.env.PAYMENT_PROVIDER?.trim() || "SIMULATION").toUpperCase();
  const checkoutBaseUrl = process.env.PAYMENT_CHECKOUT_BASE_URL?.trim() || "";
  const isSimulation = provider === "SIMULATION" || !checkoutBaseUrl;
  return { provider, checkoutBaseUrl, isSimulation };
}

function getWebhookSecret(explicitSecret?: string): string {
  if (explicitSecret?.trim()) {
    return explicitSecret.trim();
  }
  return (
    process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    "plaza_dev_webhook_secret_only"
  );
}

export function signPaymentWebhookPayload(
  rawBody: string,
  secret?: string
): string {
  const key = getWebhookSecret(secret);
  return crypto.createHmac("sha256", key).update(rawBody).digest("hex");
}

export function verifyPaymentWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret?: string
): boolean {
  if (!signatureHeader || !signatureHeader.trim()) {
    return false;
  }
  const normalized = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = signPaymentWebhookPayload(rawBody, secret);

  const a = Buffer.from(normalized, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Vérifie qu'un client détient bien l'email ou le numéro de téléphone (ou 4+ derniers chiffres)
 * associé à la réservation avant d'exposer le dossier ou initier un paiement.
 */
export function verifyClientIdentityForReservation(
  user: { email: string; phone: string },
  verifier: string
): boolean {
  const trimmed = verifier.trim();
  if (trimmed.length < 4) return false;

  const emailNorm = user.email.trim().toLowerCase();
  if (trimmed.toLowerCase() === emailNorm) {
    return true;
  }

  const userDigits = user.phone.replace(/\D/g, "");
  const inputDigits = trimmed.replace(/\D/g, "");
  if (inputDigits.length >= 4 && userDigits.length >= 4) {
    return userDigits === inputDigits || userDigits.endsWith(inputDigits);
  }

  return false;
}

export interface ProcessWebhookInput {
  eventId?: string;
  transactionId: string;
  reservationReference: string;
  amount: number;
  paymentMethod: "MOBILE_MONEY" | "CREDIT_CARD" | "BANK_TRANSFER" | "CASH";
  provider: string;
  status: "SUCCEEDED" | "FAILED";
}

export interface ProcessWebhookResult {
  processed: boolean;
  alreadyProcessed: boolean;
  message: string;
  reservationId?: string;
  reference?: string;
  newDepositPaid?: number;
  newStatus?: ReservationStatus;
}

/**
 * Traite un événement webhook de paiement vérifié de manière idempotente et sérialisable.
 */
export async function processPaymentWebhookPayload(
  payload: ProcessWebhookInput
): Promise<ProcessWebhookResult> {
  if (payload.status !== "SUCCEEDED") {
    return {
      processed: false,
      alreadyProcessed: false,
      message: "Paiement signalé comme échoué par le prestataire.",
    };
  }

  const txResult = await runSerializableTransaction(async (tx) => {
    const existingPayment = await tx.payment.findFirst({
      where: { reference: payload.transactionId },
      include: {
        invoice: {
          include: {
            reservation: true,
          },
        },
      },
    });

    if (existingPayment) {
      return {
        alreadyProcessed: true,
        reservationId: existingPayment.invoice.reservationId,
        reference: existingPayment.invoice.reservation.reference,
        newDepositPaid: Number(existingPayment.invoice.reservation.depositPaid),
        newStatus: existingPayment.invoice.reservation.status,
        clientEmail: null as string | null,
        clientName: "",
        totalAmount: Number(existingPayment.invoice.reservation.totalAmount),
      };
    }

    const reservation = await tx.reservation.findUnique({
      where: { reference: payload.reservationReference },
      include: {
        user: true,
        items: true,
        invoices: { orderBy: { issuedAt: "asc" } },
        equipments: {
          include: { inventoryItem: true },
        },
      },
    });

    if (!reservation) {
      throw new PaymentWebhookBusinessError(
        `Réservation introuvable pour la référence ${payload.reservationReference}.`,
        404
      );
    }

    if (
      reservation.status === ReservationStatus.CANCELLED ||
      reservation.status === ReservationStatus.COMPLETED
    ) {
      throw new PaymentWebhookBusinessError(
        `Paiement rejeté : le dossier #${reservation.reference} est au statut ${reservation.status}.`,
        409
      );
    }

    let primaryInvoice = reservation.invoices[0];
    if (!primaryInvoice) {
      primaryInvoice = await tx.invoice.create({
        data: {
          invoiceNumber: `FAC-${reservation.reference.replace("PLZ-", "")}`,
          reservationId: reservation.id,
          userId: reservation.userId,
          amountDue: Number(reservation.totalAmount),
          amountPaid: 0,
          paymentStatus: PaymentStatus.UNPAID,
        },
      });
    }

    const currentPaid = Number(primaryInvoice.amountPaid);
    const amountDue = Number(primaryInvoice.amountDue);
    const remaining = Math.max(0, amountDue - currentPaid);
    if (remaining <= 0) {
      throw new PaymentWebhookBusinessError(
        `La facture du dossier #${reservation.reference} est déjà intégralement soldée.`,
        409
      );
    }
    const appliedAmount = Math.min(payload.amount, remaining);

    await tx.payment.create({
      data: {
        invoiceId: primaryInvoice.id,
        amount: appliedAmount,
        paymentMethod: payload.paymentMethod as PaymentMethod,
        reference: payload.transactionId,
      },
    });

    const newAmountPaid = currentPaid + appliedAmount;
    const nextPaymentStatus: PaymentStatus =
      newAmountPaid >= amountDue
        ? PaymentStatus.PAID
        : PaymentStatus.PARTIALLY_PAID;

    await tx.invoice.update({
      where: { id: primaryInvoice.id },
      data: {
        amountPaid: newAmountPaid,
        paymentStatus: nextPaymentStatus,
      },
    });

    const allInvoices = await tx.invoice.findMany({
      where: { reservationId: reservation.id },
      select: { amountPaid: true },
    });
    const newTotalDeposit = allInvoices.reduce(
      (sum, inv) => sum + Number(inv.amountPaid),
      0
    );

    const becameConfirmed = reservation.status === ReservationStatus.PENDING;
    const nextStatus = becameConfirmed
      ? ReservationStatus.CONFIRMED
      : reservation.status;

    await tx.reservation.update({
      where: { id: reservation.id },
      data: {
        depositPaid: newTotalDeposit,
        status: nextStatus,
        ...(becameConfirmed ? { expiresAt: null } : {}),
      },
    });

    if (becameConfirmed) {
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
            throw new PaymentWebhookBusinessError(
              `Disponibilité matériel insuffisante sur ces dates pour "${eq.inventoryItem.name}" (${availOnDates} disponible(s), ${eq.quantity} requis).`,
              409
            );
          }
        } else if (
          eq.inventoryItem.category === "CONSUMABLE" &&
          eq.quantity > 0
        ) {
          if (eq.inventoryItem.availableQty < eq.quantity) {
            throw new PaymentWebhookBusinessError(
              `Stock boissons insuffisant pour "${eq.inventoryItem.name}" lors de la confirmation webhook.`,
              409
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
              description: `Confirmation paiement en ligne #${reservation.reference} (${payload.provider})`,
            },
          });
        }
      }
    }

    await writeAuditLog(tx, {
      actorId: null,
      actorEmail: `webhook@${payload.provider.toLowerCase()}.gateway`,
      actorName: `Passerelle ${payload.provider}`,
      actorRole: "PAYMENT_GATEWAY",
      action: "PAYMENT_WEBHOOK_CONFIRMED",
      entityType: "Reservation",
      entityId: reservation.id,
      summary: `Paiement en ligne de ${appliedAmount.toLocaleString("fr-FR")} FCFA validé via ${payload.provider} (${payload.transactionId}) sur #${reservation.reference}.`,
      metadata: {
        transactionId: payload.transactionId,
        eventId: payload.eventId || null,
        provider: payload.provider,
        paymentMethod: payload.paymentMethod,
        appliedAmount,
        becameConfirmed,
      },
    });

    return {
      alreadyProcessed: false,
      reservationId: reservation.id,
      reference: reservation.reference,
      newDepositPaid: newTotalDeposit,
      newStatus: nextStatus,
      clientEmail: reservation.user.email,
      clientName: `${reservation.user.firstName} ${reservation.user.lastName}`,
      totalAmount: Number(reservation.totalAmount),
      appliedAmount,
    };
  });

  if (!txResult.alreadyProcessed && txResult.clientEmail) {
    await sendPaymentReceiptEmail({
      to: txResult.clientEmail,
      clientName: txResult.clientName,
      reference: txResult.reference,
      amountPaidNow: txResult.appliedAmount ?? payload.amount,
      totalDepositPaid: txResult.newDepositPaid,
      totalAmount: txResult.totalAmount,
      transactionId: payload.transactionId,
    }).catch(() => undefined);
  }

  return {
    processed: true,
    alreadyProcessed: txResult.alreadyProcessed,
    message: txResult.alreadyProcessed
      ? `Transaction ${payload.transactionId} déjà traitée (idempotence).`
      : `Paiement confirmé pour #${txResult.reference} (${txResult.newStatus}).`,
    reservationId: txResult.reservationId,
    reference: txResult.reference,
    newDepositPaid: txResult.newDepositPaid,
    newStatus: txResult.newStatus,
  };
}
