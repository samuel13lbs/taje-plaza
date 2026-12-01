import { Prisma, ReservationStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isPendingOptionExpired } from "@/lib/reservation-status";
import {
  DEFAULT_PENDING_OPTION_TTL_HOURS,
  isDemoFallbackEnabled,
} from "@/lib/runtime-config";

export const DEFAULT_PENDING_TTL_HOURS = DEFAULT_PENDING_OPTION_TTL_HOURS;
export { isPendingOptionExpired };

const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
let lastSweepAt = 0;

/**
 * Calcule la date d'expiration d'une option `PENDING` (48h par défaut).
 */
export function computePendingExpiryDate(
  fromDate: Date = new Date(),
  ttlHours: number = DEFAULT_PENDING_TTL_HOURS
): Date {
  const safeHours = Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours : DEFAULT_PENDING_TTL_HOURS;
  return new Date(fromDate.getTime() + safeHours * 60 * 60 * 1000);
}

/**
 * Prédicat Prisma partagé désignant les réservations qui bloquent activement
 * les espaces et le matériel : CONFIRMED, IN_PROGRESS, ou PENDING non expirées.
 */
export function buildActiveReservationWhere(
  now: Date = new Date()
): Prisma.ReservationWhereInput {
  return {
    OR: [
      {
        status: {
          in: [ReservationStatus.CONFIRMED, ReservationStatus.IN_PROGRESS],
        },
      },
      {
        status: ReservationStatus.PENDING,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    ],
  };
}

/**
 * Passe automatiquement en CANCELLED les options PENDING sans acompte dont `expiresAt <= now`.
 */
export async function expireStalePendingReservations(
  now: Date = new Date()
): Promise<{ expiredCount: number; references: string[] }> {
  try {
    const staleOptions = await prisma.reservation.findMany({
      where: {
        status: ReservationStatus.PENDING,
        depositPaid: { lte: 0 },
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        reference: true,
        notes: true,
      },
    });

    if (staleOptions.length === 0) {
      return { expiredCount: 0, references: [] };
    }

    const expiryTag = "[Option expirée automatiquement sans acompte]";

    await prisma.$transaction(
      staleOptions.map((opt) => {
        const nextNotes = opt.notes?.includes(expiryTag)
          ? opt.notes
          : [opt.notes, expiryTag].filter(Boolean).join(" | ");

        return prisma.reservation.update({
          where: { id: opt.id },
          data: {
            status: ReservationStatus.CANCELLED,
            notes: nextNotes,
          },
        });
      })
    );

    return {
      expiredCount: staleOptions.length,
      references: staleOptions.map((o) => o.reference),
    };
  } catch (error) {
    if (isDemoFallbackEnabled()) {
      return { expiredCount: 0, references: [] };
    }
    throw error;
  }
}

/**
 * Nettoie les options PENDING expirées au plus une fois toutes les 5 minutes.
 */
export async function expireStalePendingReservationsIfDue(): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastSweepAt < SWEEP_INTERVAL_MS) {
    return;
  }
  lastSweepAt = nowMs;
  try {
    await expireStalePendingReservations(new Date(nowMs));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      console.error("Erreur sweep expiration options PENDING :", error);
    }
  }
}
