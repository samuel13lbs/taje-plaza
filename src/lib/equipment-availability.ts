import { Prisma, ReservationStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { buildActiveReservationWhere } from "@/lib/reservation-expiry";

type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Statuts de réservation qui immobilisent le matériel sur leur période.
 * (Identique à la règle anti-surbooking appliquée aux salles et chambres.)
 */
export const EQUIPMENT_BLOCKING_STATUSES: ReservationStatus[] = [
  ReservationStatus.PENDING,
  ReservationStatus.CONFIRMED,
  ReservationStatus.IN_PROGRESS,
];

export interface EquipmentPeriodAvailability {
  inventoryItemId: string;
  name: string;
  /** Parc physique possédé (diminue uniquement avec les casses / pertes / sorties) */
  ownedQuantity: number;
  /** Quantité déjà réservée par d'autres dossiers sur une période qui chevauche */
  reservedQuantity: number;
  /** Quantité réellement louable sur la période demandée */
  availableQuantity: number;
}

/**
 * Règle métier n°2 — Disponibilité du matériel NON-CONSOMMABLE par période.
 *
 * Le matériel (chaises, assiettes, verres, couverts) n'est pas « consommé » : il est
 * immobilisé pendant la durée de l'événement puis revient. La quantité louable sur
 * [startDate, endDate[ est donc :
 *
 *   parc possédé (totalQuantity) − quantités des réservations actives qui chevauchent la période
 *
 * Deux mariages le même jour ne peuvent ainsi plus réserver chacun la totalité du parc.
 */
export async function getEquipmentAvailabilityForPeriod(
  db: DbClient,
  startDate: Date,
  endDate: Date,
  options: { excludeReservationId?: string; itemIds?: string[] } = {}
): Promise<Record<string, number>> {
  const items = await db.inventoryItem.findMany({
    where: {
      category: "EQUIPMENT",
      ...(options.itemIds ? { id: { in: options.itemIds } } : {}),
    },
    select: { id: true, name: true, totalQuantity: true },
  });

  const result: Record<string, number> = {};
  if (items.length === 0) return result;

  const overlappingLines = await db.reservationEquipment.findMany({
    where: {
      inventoryItemId: { in: items.map((i) => i.id) },
      reservation: {
        ...buildActiveReservationWhere(new Date()),
        ...(options.excludeReservationId
          ? { id: { not: options.excludeReservationId } }
          : {}),
        items: {
          some: {
            startDate: { lt: endDate },
            endDate: { gt: startDate },
          },
        },
      },
    },
    select: { inventoryItemId: true, quantity: true },
  });

  const reservedByItem = new Map<string, number>();
  for (const line of overlappingLines) {
    reservedByItem.set(
      line.inventoryItemId,
      (reservedByItem.get(line.inventoryItemId) ?? 0) + line.quantity
    );
  }

  for (const item of items) {
    const reserved = reservedByItem.get(item.id) ?? 0;
    result[item.id] = Math.max(0, item.totalQuantity - reserved);
  }

  return result;
}

/**
 * Période globale d'une réservation (du début du premier espace à la fin du dernier).
 */
export function getReservationPeriod(
  items: Array<{ startDate: Date; endDate: Date }>
): { startDate: Date; endDate: Date } | null {
  if (items.length === 0) return null;
  let start = items[0].startDate;
  let end = items[0].endDate;
  for (const item of items) {
    if (item.startDate < start) start = item.startDate;
    if (item.endDate > end) end = item.endDate;
  }
  return { startDate: start, endDate: end };
}
