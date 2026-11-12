/**
 * Utilitaires purs de tarification Semaine vs Week-end (Complexe PLAZA).
 * Sans dépendance Prisma runtime : utilisables côté Client, Server Component et Server Action.
 *
 * Règle métier :
 * Les vendredis (5), samedis (6) et dimanches (0) appliquent `weekendPrice`
 * lorsqu'il est défini sur la ressource, en remplacement de `basePrice`.
 */

export interface ResourcePricingBreakdown {
  totalPrice: number;
  durationDays: number;
  weekdayCount: number;
  weekendDayCount: number;
  basePrice: number;
  weekendPrice: number | null;
  hasWeekendRateApplied: boolean;
  averageDailyPrice: number;
}

/**
 * Calcule le nombre de jours / nuitées facturés entre deux dates (minimum 1).
 */
export function computeDurationDays(start: Date, end: Date): number {
  const diffMs = end.getTime() - start.getTime();
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(1, days);
}

/**
 * Retourne true si la date (en UTC) tombe un vendredi (5), samedi (6) ou dimanche (0).
 */
export function isWeekendDayUtc(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 5 || day === 6 || day === 0;
}

/**
 * Parse une date ISO / YYYY-MM-DD / Date en objet Date valide (ou null si invalide).
 */
function toValidDate(value: Date | string): Date | null {
  const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Calcule le tarif d'une salle ou chambre sur une période donnée [startDate, endDate),
 * en appliquant automatiquement `weekendPrice` sur les vendredis, samedis et dimanches.
 */
export function calculateResourceStayPricing(params: {
  startDate: Date | string;
  endDate: Date | string;
  basePrice: number;
  weekendPrice?: number | null;
}): ResourcePricingBreakdown {
  const { startDate, endDate, basePrice } = params;
  const rawWeekend =
    params.weekendPrice !== undefined && params.weekendPrice !== null
      ? Number(params.weekendPrice)
      : null;
  const effectiveWeekendPrice =
    rawWeekend !== null && !isNaN(rawWeekend) && rawWeekend >= 0
      ? rawWeekend
      : null;

  const start = toValidDate(startDate);
  const end = toValidDate(endDate);

  if (!start || !end) {
    return {
      totalPrice: basePrice,
      durationDays: 1,
      weekdayCount: 1,
      weekendDayCount: 0,
      basePrice,
      weekendPrice: effectiveWeekendPrice,
      hasWeekendRateApplied: false,
      averageDailyPrice: basePrice,
    };
  }

  const durationDays = computeDurationDays(start, end);
  let totalPrice = 0;
  let weekdayCount = 0;
  let weekendDayCount = 0;

  for (let i = 0; i < durationDays; i++) {
    const dayUtc = new Date(
      Date.UTC(
        start.getUTCFullYear(),
        start.getUTCMonth(),
        start.getUTCDate() + i
      )
    );

    if (effectiveWeekendPrice !== null && isWeekendDayUtc(dayUtc)) {
      totalPrice += effectiveWeekendPrice;
      weekendDayCount++;
    } else {
      totalPrice += basePrice;
      weekdayCount++;
    }
  }

  return {
    totalPrice,
    durationDays,
    weekdayCount,
    weekendDayCount,
    basePrice,
    weekendPrice: effectiveWeekendPrice,
    hasWeekendRateApplied:
      effectiveWeekendPrice !== null && weekendDayCount > 0,
    averageDailyPrice: Math.round(totalPrice / durationDays),
  };
}
