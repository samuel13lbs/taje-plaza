/**
 * Contrôle d'accès par rôle (RBAC) centralisé pour le Complexe PLAZA.
 * Ce module reste strictement pur TypeScript (sans import Prisma runtime ni next/headers)
 * afin d'être pleinement compatible avec Next.js Edge Runtime (middleware.ts),
 * les Server Components, les Client Components et les Server Actions.
 */

export type AppRole = "ADMIN" | "RECEPTIONIST" | "STOCK_MANAGER" | "CLIENT";
export type StaffRole = "ADMIN" | "RECEPTIONIST" | "STOCK_MANAGER";

export const ALL_APP_ROLES: AppRole[] = [
  "ADMIN",
  "RECEPTIONIST",
  "STOCK_MANAGER",
  "CLIENT",
];

export const STAFF_ROLES: StaffRole[] = [
  "ADMIN",
  "RECEPTIONIST",
  "STOCK_MANAGER",
];

export interface RoleMetadata {
  label: string;
  shortLabel: string;
  badgeClass: string;
  summary: string;
  defaultHome: string;
}

export const ROLE_METADATA: Record<AppRole, RoleMetadata> = {
  ADMIN: {
    label: "Administrateur / Direction",
    shortLabel: "ADMIN",
    badgeClass: "bg-amber-500 text-slate-950",
    summary:
      "Accès total : tarifs, suppressions, tableau de bord financier, ajustement des cautions, stocks et mobile.",
    defaultHome: "/admin",
  },
  RECEPTIONIST: {
    label: "Réceptionniste",
    shortLabel: "RÉCEPTION",
    badgeClass: "bg-blue-600 text-white",
    summary:
      "Calendrier, création de réservations, encaissement d'acomptes et statut des chambres (sans modification des tarifs de base ni suppression de paiements).",
    defaultHome: "/admin/calendar",
  },
  STOCK_MANAGER: {
    label: "Gestionnaire de Stock",
    shortLabel: "STOCK",
    badgeClass: "bg-emerald-600 text-white",
    summary:
      "Accès uniquement à l'inventaire (vaisselle, chaises, boissons), aux fiches de sortie matériel et à l'interface mobile /staff.",
    defaultHome: "/admin/inventory",
  },
  CLIENT: {
    label: "Client Public",
    shortLabel: "CLIENT",
    badgeClass: "bg-slate-200 text-slate-800",
    summary:
      "Accès réservé à la vitrine publique et au tunnel de réservation en ligne (/booking).",
    defaultHome: "/booking",
  },
};

export function isStaffRole(role: unknown): role is StaffRole {
  return (
    role === "ADMIN" || role === "RECEPTIONIST" || role === "STOCK_MANAGER"
  );
}

export function getDefaultHomeForRole(role?: AppRole | null): string {
  if (!role || !(role in ROLE_METADATA)) {
    return "/login";
  }
  return ROLE_METADATA[role].defaultHome;
}

export interface RoleCapabilities {
  canManagePricing: boolean;
  canDeleteRecords: boolean;
  canViewFinancialDashboard: boolean;
  canAdjustCaution: boolean;
  canAccessCalendar: boolean;
  canCreateReservations: boolean;
  canRecordPayments: boolean;
  canManageRoomStatus: boolean;
  canAccessInventory: boolean;
  canAccessEquipmentSheets: boolean;
  canAccessStaffMobile: boolean;
  canAccessStaffInventoryCheck: boolean;
  canAccessStaffRooms: boolean;
}

export function getRoleCapabilities(role?: AppRole | null): RoleCapabilities {
  return {
    canManagePricing: role === "ADMIN",
    canDeleteRecords: role === "ADMIN",
    canViewFinancialDashboard: role === "ADMIN",
    canAdjustCaution: role === "ADMIN",
    canAccessCalendar: role === "ADMIN" || role === "RECEPTIONIST",
    canCreateReservations: role === "ADMIN" || role === "RECEPTIONIST",
    canRecordPayments: role === "ADMIN" || role === "RECEPTIONIST",
    canManageRoomStatus: role === "ADMIN" || role === "RECEPTIONIST",
    canAccessInventory: role === "ADMIN" || role === "STOCK_MANAGER",
    canAccessEquipmentSheets: role === "ADMIN" || role === "STOCK_MANAGER",
    canAccessStaffMobile:
      role === "ADMIN" || role === "RECEPTIONIST" || role === "STOCK_MANAGER",
    canAccessStaffInventoryCheck:
      role === "ADMIN" || role === "STOCK_MANAGER",
    canAccessStaffRooms:
      role === "ADMIN" || role === "RECEPTIONIST" || role === "STOCK_MANAGER",
  };
}

export interface RouteAccessDecision {
  allowed: boolean;
  reason?: string;
  redirectTo?: string;
}

/**
 * Évalue si un rôle authentifié est autorisé à accéder à une route donnée.
 * Utilisé à la fois dans `src/middleware.ts` et lors de la validation de `callbackUrl`.
 */
export function evaluateRouteAccess(
  role: AppRole,
  pathname: string,
  searchParams?: URLSearchParams
): RouteAccessDecision {
  // Le rôle CLIENT n'a jamais accès au Back-Office /admin ni à /staff
  if (role === "CLIENT") {
    return {
      allowed: false,
      reason:
        "Les comptes CLIENT sont limités à la vitrine publique (/booking) et n'ont pas accès à l'administration.",
    };
  }

  // L'ADMIN dispose d'un accès total sans restriction
  if (role === "ADMIN") {
    return { allowed: true };
  }

  const isPrintRoute = /^\/admin\/reservations\/[^/]+\/print$/.test(pathname);

  // Règles strictes pour RECEPTIONIST
  if (role === "RECEPTIONIST") {
    if (pathname === "/admin/billing" || pathname.startsWith("/admin/billing/")) {
      return {
        allowed: false,
        reason:
          "Le tableau de bord financier (/admin/billing) est strictement réservé à l'Administrateur.",
      };
    }

    if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) {
      return {
        allowed: false,
        reason:
          "La gestion des comptes utilisateurs et du journal d'audit est réservée à l'Administrateur.",
      };
    }

    if (
      pathname === "/admin/inventory" ||
      pathname.startsWith("/admin/inventory/")
    ) {
      return {
        allowed: false,
        reason:
          "La gestion directe du catalogue d'inventaire et des prix de stock est réservée aux rôles ADMIN et STOCK_MANAGER.",
      };
    }

    if (
      pathname === "/admin/equipment-sheets" ||
      pathname.startsWith("/admin/equipment-sheets/")
    ) {
      return {
        allowed: false,
        reason:
          "L'espace dédié aux fiches logistiques est réservé aux rôles ADMIN et STOCK_MANAGER (imprimez vos fiches depuis le dossier de réservation).",
      };
    }

    if (
      pathname === "/staff/inventory-check" ||
      pathname.startsWith("/staff/inventory-check/")
    ) {
      return {
        allowed: false,
        reason:
          "Le pointage matériel mobile (/staff/inventory-check) est réservé aux rôles ADMIN et STOCK_MANAGER.",
      };
    }

    // Autorisé pour RECEPTIONIST :
    // /admin, /admin/calendar, /admin/resources, /admin/reservations/*, /staff, /staff/rooms
    if (
      pathname === "/admin" ||
      pathname.startsWith("/admin/calendar") ||
      pathname.startsWith("/admin/resources") ||
      pathname.startsWith("/admin/reservations") ||
      pathname === "/staff" ||
      pathname.startsWith("/staff/rooms")
    ) {
      return { allowed: true };
    }

    return {
      allowed: false,
      reason: "Cette section n'est pas autorisée pour le rôle RECEPTIONIST.",
    };
  }

  // Règles strictes pour STOCK_MANAGER :
  // Accès UNIQUEMENT à l'inventaire, aux fiches de sortie matériel et à l'interface mobile /staff
  if (role === "STOCK_MANAGER") {
    if (
      pathname === "/admin/inventory" ||
      pathname.startsWith("/admin/inventory/") ||
      pathname === "/admin/equipment-sheets" ||
      pathname.startsWith("/admin/equipment-sheets/") ||
      pathname === "/staff" ||
      pathname.startsWith("/staff/")
    ) {
      return { allowed: true };
    }

    if (isPrintRoute) {
      const requestedDoc = searchParams?.get("doc");
      if (!requestedDoc) {
        return {
          allowed: true,
          redirectTo: `${pathname}?doc=inventory`,
        };
      }
      if (requestedDoc === "inventory") {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason:
          "Le gestionnaire de stock (STOCK_MANAGER) n'a accès qu'à la Fiche de Sortie Matériel (?doc=inventory), pas au contrat ni à la facture.",
      };
    }

    return {
      allowed: false,
      reason:
        "Le rôle STOCK_MANAGER a accès uniquement à l'inventaire (/admin/inventory), aux fiches de sortie matériel (/admin/equipment-sheets) et à l'interface mobile (/staff).",
    };
  }

  return {
    allowed: false,
    reason: "Rôle non reconnu.",
  };
}
