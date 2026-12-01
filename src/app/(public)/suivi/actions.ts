"use server";

import prisma from "@/lib/prisma";
import {
  FALLBACK_RESERVATIONS,
  SerializedReservation,
} from "@/lib/fallback-data";
import { verifyClientIdentityForReservation } from "@/lib/payment-gateway";
import { expireStalePendingReservationsIfDue } from "@/lib/reservation-expiry";
import {
  RESERVATION_FULL_INCLUDE,
  serializeReservation,
} from "@/lib/reservations-queries";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import { clientTrackingLookupSchema, formatZodError } from "@/lib/validation";

const LOOKUP_ATTEMPTS = new Map<string, { count: number; resetAt: number }>();

function checkLookupRateLimit(key: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const entry = LOOKUP_ATTEMPTS.get(key);
  if (!entry || entry.resetAt <= now) {
    LOOKUP_ATTEMPTS.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

export interface ClientTrackingLookupResult {
  success: boolean;
  message?: string;
  reservation?: SerializedReservation;
  usingFallbackData?: boolean;
}

export async function lookupClientReservationAction(input: {
  reference: string;
  verifier: string;
}): Promise<ClientTrackingLookupResult> {
  const parsed = clientTrackingLookupSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: formatZodError(parsed.error),
    };
  }

  const { reference, verifier } = parsed.data;
  if (!checkLookupRateLimit(reference)) {
    return {
      success: false,
      message:
        "Trop de tentatives de vérification pour cette référence. Réessayez dans quelques minutes.",
    };
  }

  try {
    await expireStalePendingReservationsIfDue();
    const dbRes = await prisma.reservation.findUnique({
      where: { reference },
      include: RESERVATION_FULL_INCLUDE,
    });

    if (!dbRes) {
      return {
        success: false,
        message: `Aucun dossier trouvé avec la référence ${reference}.`,
      };
    }

    if (!verifyClientIdentityForReservation(dbRes.user, verifier)) {
      return {
        success: false,
        message:
          "Email ou numéro de téléphone non concordant avec cette référence.",
      };
    }

    const serialized = serializeReservation(dbRes);
    // Masque les notes internes éventuelles de la fiche publique
    serialized.notes = null;

    return {
      success: true,
      reservation: serialized,
      usingFallbackData: false,
    };
  } catch {
    if (!isDemoFallbackEnabled()) {
      return {
        success: false,
        message: "Service de consultation momentanément indisponible.",
      };
    }

    const fb = FALLBACK_RESERVATIONS.find(
      (r) => r.reference.toUpperCase() === reference
    );
    if (!fb) {
      return {
        success: false,
        message: `Aucun dossier trouvé avec la référence ${reference}.`,
      };
    }

    if (!verifyClientIdentityForReservation(fb.user, verifier)) {
      return {
        success: false,
        message:
          "Email ou numéro de téléphone non concordant avec cette référence.",
      };
    }

    return {
      success: true,
      reservation: { ...fb, notes: null },
      usingFallbackData: true,
    };
  }
}
