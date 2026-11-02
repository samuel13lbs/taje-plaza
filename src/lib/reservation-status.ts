/**
 * Machine à états des réservations (module pur, utilisable côté client ET serveur).
 *
 *   PENDING ──(acompte / confirmation)──► CONFIRMED ──(check-in)──► IN_PROGRESS
 *      │                                     │                          │
 *      └──────────► CANCELLED ◄──────────────┘                          │
 *                                            └──(état des lieux)──► COMPLETED ◄┘
 *
 * COMPLETED et CANCELLED sont des états finaux.
 * Le passage à COMPLETED se fait uniquement via la validation de l'état des lieux
 * (rapport de casse), jamais par un simple changement manuel de statut.
 */
export type ReservationStatusValue =
  | "PENDING"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export const MANUAL_STATUS_TRANSITIONS: Record<
  ReservationStatusValue,
  ReservationStatusValue[]
> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: [],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionManually(
  from: ReservationStatusValue,
  to: ReservationStatusValue
): boolean {
  return MANUAL_STATUS_TRANSITIONS[from].includes(to);
}

/** Statuts pendant lesquels on peut ajuster les boissons (Comptoir Express / retours). */
export function canAdjustBeverages(status: ReservationStatusValue): boolean {
  return status === "CONFIRMED" || status === "IN_PROGRESS";
}

/** Statuts pendant lesquels l'état des lieux / la clôture peut être validé. */
export function canCloseWithInspection(status: ReservationStatusValue): boolean {
  return status === "CONFIRMED" || status === "IN_PROGRESS";
}

export const STATUS_LABELS_FR: Record<ReservationStatusValue, string> = {
  PENDING: "En attente d'acompte",
  CONFIRMED: "Confirmée",
  IN_PROGRESS: "En cours",
  COMPLETED: "Terminée",
  CANCELLED: "Annulée",
};
