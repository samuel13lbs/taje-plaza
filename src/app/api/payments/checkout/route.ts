import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { FALLBACK_RESERVATIONS } from "@/lib/fallback-data";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  getPaymentProviderConfig,
  signPaymentWebhookPayload,
  verifyClientIdentityForReservation,
} from "@/lib/payment-gateway";
import { checkoutPaymentSchema, formatZodError } from "@/lib/validation";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Corps JSON invalide." },
      { status: 400 }
    );
  }

  const parsed = checkoutPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: formatZodError(parsed.error) },
      { status: 400 }
    );
  }

  const { reference, verifier, amount, paymentMethod } = parsed.data;
  const config = getPaymentProviderConfig();

  try {
    let target: {
      reference: string;
      status: string;
      totalAmount: number;
      depositPaid: number;
      user: { email: string; phone: string };
    } | null = null;
    let usingFallback = false;

    try {
      const dbRes = await prisma.reservation.findUnique({
        where: { reference },
        include: { user: { select: { email: true, phone: true } } },
      });
      if (dbRes) {
        target = {
          reference: dbRes.reference,
          status: dbRes.status,
          totalAmount: Number(dbRes.totalAmount),
          depositPaid: Number(dbRes.depositPaid),
          user: dbRes.user,
        };
      }
    } catch {
      if (isDemoFallbackEnabled()) {
        const fb = FALLBACK_RESERVATIONS.find(
          (r) => r.reference.toUpperCase() === reference
        );
        if (fb) {
          usingFallback = true;
          target = {
            reference: fb.reference,
            status: fb.status,
            totalAmount: fb.totalAmount,
            depositPaid: fb.depositPaid,
            user: fb.user,
          };
        }
      } else {
        throw new Error("Base de données indisponible.");
      }
    }

    if (!target) {
      return NextResponse.json(
        {
          success: false,
          message: `Aucun dossier trouvé pour la référence ${reference}.`,
        },
        { status: 404 }
      );
    }

    if (!verifyClientIdentityForReservation(target.user, verifier)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Vérification refusée : l'email ou le numéro saisi ne correspond pas au dossier.",
        },
        { status: 403 }
      );
    }

    if (target.status === "CANCELLED" || target.status === "COMPLETED") {
      return NextResponse.json(
        {
          success: false,
          message: `Impossible de régler en ligne un dossier au statut ${target.status}.`,
        },
        { status: 409 }
      );
    }

    const remaining = Math.max(0, target.totalAmount - target.depositPaid);
    if (remaining <= 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Ce dossier est déjà intégralement soldé.",
        },
        { status: 409 }
      );
    }

    const payableAmount = Math.min(amount, remaining);
    const transactionId = `TXN-${target.reference}-${Date.now()}`;

    if (!config.isSimulation && config.checkoutBaseUrl) {
      const separator = config.checkoutBaseUrl.includes("?") ? "&" : "?";
      const checkoutUrl = `${config.checkoutBaseUrl}${separator}ref=${encodeURIComponent(
        target.reference
      )}&amount=${payableAmount}&tx=${encodeURIComponent(transactionId)}&method=${paymentMethod}`;

      return NextResponse.json({
        success: true,
        mode: "REDIRECT" as const,
        provider: config.provider,
        transactionId,
        amount: payableAmount,
        checkoutUrl,
        usingFallback,
      });
    }

    const webhookPayload = {
      eventId: `evt-${Date.now()}`,
      transactionId,
      reservationReference: target.reference,
      amount: payableAmount,
      paymentMethod,
      provider: "SIMULATION",
      status: "SUCCEEDED" as const,
    };
    const rawBody = JSON.stringify(webhookPayload);
    const signature = signPaymentWebhookPayload(rawBody);

    return NextResponse.json({
      success: true,
      mode: "SIMULATION" as const,
      provider: "SIMULATION",
      transactionId,
      amount: payableAmount,
      webhookPayload,
      signature,
      usingFallback,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Impossible d'initier le paiement en ligne.",
      },
      { status: 500 }
    );
  }
}
