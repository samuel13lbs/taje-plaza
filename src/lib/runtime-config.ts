/**
 * Configuration d'exécution centralisée du Complexe PLAZA.
 * Permet de contrôler strictement le comportement en production
 * (désactivation des données de secours démo, durée de blocage des options PENDING).
 */

export const DEFAULT_PENDING_OPTION_TTL_HOURS = 48;

export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Contrôle si les données de démonstration de secours (`FALLBACK_*`)
 * peuvent être utilisées lorsqu'une erreur PostgreSQL survient.
 * - `ENABLE_DEMO_FALLBACK="false"` => toujours désactivé
 * - `ENABLE_DEMO_FALLBACK="true"`  => explicitement activé
 * - Non défini                     => activé uniquement hors production
 */
export function isDemoFallbackEnabled(): boolean {
  const raw = process.env.ENABLE_DEMO_FALLBACK?.trim().toLowerCase();
  if (raw === "false" || raw === "0") return false;
  if (raw === "true" || raw === "1") return true;
  return !isProductionEnv();
}

/**
 * Durée de validité d'une option `PENDING` avant libération automatique (en heures).
 * Défaut : 48h, borné entre 1h et 720h (30 jours).
 */
export function getPendingOptionTtlHours(): number {
  const raw = Number(process.env.PENDING_OPTION_TTL_HOURS);
  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_PENDING_OPTION_TTL_HOURS;
  }
  return Math.min(720, Math.max(1, Math.floor(raw)));
}
