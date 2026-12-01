import { describe, expect, it } from "vitest";
import { ReservationStatus } from "@prisma/client";
import {
  buildActiveReservationWhere,
  computePendingExpiryDate,
  DEFAULT_PENDING_TTL_HOURS,
  isPendingOptionExpired,
} from "@/lib/reservation-expiry";

describe("reservation-expiry.ts", () => {
  it("calcule une date d'expiration par défaut à +48h", () => {
    const base = new Date("2026-12-01T10:00:00.000Z");
    const expiry = computePendingExpiryDate(base);

    expect(DEFAULT_PENDING_TTL_HOURS).toBe(48);
    expect(expiry.toISOString()).toBe("2026-12-03T10:00:00.000Z");

    const custom = computePendingExpiryDate(base, 12);
    expect(custom.toISOString()).toBe("2026-12-01T22:00:00.000Z");
  });

  it("détecte uniquement l'expiration des options PENDING avec échéance dépassée", () => {
    const now = new Date("2026-12-03T10:00:00.000Z");

    expect(
      isPendingOptionExpired("PENDING", "2026-12-03T09:59:59.000Z", now)
    ).toBe(true);
    expect(
      isPendingOptionExpired("PENDING", "2026-12-03T10:00:00.000Z", now)
    ).toBe(true);
    expect(
      isPendingOptionExpired("PENDING", "2026-12-03T10:00:01.000Z", now)
    ).toBe(false);
    expect(isPendingOptionExpired("PENDING", null, now)).toBe(false);
    expect(
      isPendingOptionExpired("CONFIRMED", "2026-12-01T00:00:00.000Z", now)
    ).toBe(false);
  });

  it("construit le prédicat Prisma excluant les options PENDING expirées", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const where = buildActiveReservationWhere(now);

    expect(where).toEqual({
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
    });
  });
});
