import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  PaymentWebhookBusinessError,
  processPaymentWebhookPayload,
  verifyPaymentWebhookSignature,
} from "@/lib/payment-gateway";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import { formatZodError, paymentWebhookSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { success: false, message: "Lecture du corps webhook impossible." },
      { status: 400 }
    );
  }

  const signature = request.headers.get("x-plaza-signature");
  if (!verifyPaymentWebhookSignature(rawBody, signature)) {
    return NextResponse.json(
      { success: false, message: "Signature HMAC webhook invalide." },
      { status: 401 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { success: false, message: "Charge utile JSON webhook invalide." },
      { status: 400 }
    );
  }

  const parsed = paymentWebhookSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: formatZodError(parsed.error) },
      { status: 400 }
    );
  }

  try {
    const result = await processPaymentWebhookPayload(parsed.data);

    revalidatePath("/admin");
    revalidatePath("/admin/reservations");
    revalidatePath("/admin/billing");
    revalidatePath("/admin/calendar");
    revalidatePath("/suivi");
    if (result.reservationId) {
      revalidatePath(`/admin/reservations/${result.reservationId}`);
      revalidatePath(`/admin/reservations/${result.reservationId}/print`);
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    if (error instanceof PaymentWebhookBusinessError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode }
      );
    }

    if (isDemoFallbackEnabled()) {
      return NextResponse.json({
        success: true,
        processed: true,
        alreadyProcessed: false,
        simulatedDemo: true,
        reference: parsed.data.reservationReference,
        newDepositPaid: parsed.data.amount,
        newStatus: "CONFIRMED",
        message: `Webhook HMAC validé (Mode Démo) pour #${parsed.data.reservationReference}.`,
      });
    }

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Échec du traitement webhook paiement.",
      },
      { status: 500 }
    );
  }
}
