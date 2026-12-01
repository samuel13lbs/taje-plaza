import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESERVATIONS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedReservation,
  SerializedResource,
} from "@/lib/fallback-data";
import { expireStalePendingReservationsIfDue } from "@/lib/reservation-expiry";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";

export interface SearchableReservationSummary {
  id: string;
  reference: string;
  clientName: string;
  companyName: string | null;
  phone: string;
  status: string;
  startDateLabel: string;
}

export interface PaginatedReservationsResult {
  reservations: SerializedReservation[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  totalAllCount: number;
  pendingCount: number;
  confirmedCount: number;
  usingFallbackData: boolean;
}

export const RESERVATION_FULL_INCLUDE = {
  user: true,
  items: {
    include: {
      resource: true,
    },
  },
  equipments: {
    include: {
      inventoryItem: true,
    },
  },
  invoices: {
    include: {
      payments: {
        orderBy: { paidAt: "desc" as const },
      },
    },
  },
  damageReports: {
    include: {
      inventoryItem: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  settlements: {
    orderBy: { settledAt: "desc" as const },
  },
};

type DbReservationFull = Prisma.ReservationGetPayload<{
  include: typeof RESERVATION_FULL_INCLUDE;
}>;

type DbResourceWithBlocks = Prisma.ResourceGetPayload<{
  include: { blocks: true };
}>;

export function serializeReservation(
  res: DbReservationFull
): SerializedReservation {
  return {
    id: res.id,
    reference: res.reference,
    status: res.status,
    totalAmount: Number(res.totalAmount),
    depositPaid: Number(res.depositPaid),
    cautionPaid: Number(res.cautionPaid),
    notes: res.notes,
    expiresAt: res.expiresAt ? res.expiresAt.toISOString() : null,
    createdAt: res.createdAt.toISOString(),
    user: {
      id: res.user.id,
      firstName: res.user.firstName,
      lastName: res.user.lastName,
      email: res.user.email,
      phone: res.user.phone,
      isCompany: res.user.isCompany,
      companyName: res.user.companyName,
      taxId: res.user.taxId,
    },
    items: res.items.map((item) => ({
      id: item.id,
      resourceId: item.resourceId,
      resourceName: item.resource.name,
      resourceType: item.resource.type,
      startDate: item.startDate.toISOString(),
      endDate: item.endDate.toISOString(),
      price: Number(item.price),
    })),
    equipments: res.equipments.map((eq) => ({
      id: eq.id,
      inventoryItemId: eq.inventoryItemId,
      name: eq.inventoryItem.name,
      category: eq.inventoryItem.category,
      quantity: eq.quantity,
      unitPrice: Number(eq.unitPrice),
      replacementCost: eq.inventoryItem.replacementCost
        ? Number(eq.inventoryItem.replacementCost)
        : null,
    })),
    invoices: res.invoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      amountDue: Number(inv.amountDue),
      amountPaid: Number(inv.amountPaid),
      paymentStatus: inv.paymentStatus,
      issuedAt: inv.issuedAt.toISOString(),
      payments: inv.payments.map((p) => ({
        id: p.id,
        invoiceId: p.invoiceId,
        amount: Number(p.amount),
        paymentMethod: p.paymentMethod,
        reference: p.reference,
        paidAt: p.paidAt.toISOString(),
      })),
    })),
    damageReports: res.damageReports.map((dr) => ({
      id: dr.id,
      reservationId: dr.reservationId,
      inventoryItemId: dr.inventoryItemId,
      itemName: dr.inventoryItem.name,
      brokenQty: dr.brokenQty,
      lostQty: dr.lostQty,
      deductedAmount: Number(dr.deductedAmount),
      notes: dr.notes,
      createdAt: dr.createdAt.toISOString(),
    })),
    settlements: res.settlements.map((s) => ({
      id: s.id,
      reservationId: s.reservationId,
      type: s.type,
      amount: Number(s.amount),
      paymentMethod: s.paymentMethod,
      reference: s.reference,
      notes: s.notes,
      processedBy: s.processedBy,
      settledAt: s.settledAt.toISOString(),
    })),
  };
}

export function serializeResource(r: DbResourceWithBlocks): SerializedResource {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    description: r.description,
    capacity: r.capacity,
    basePrice: Number(r.basePrice),
    weekendPrice: r.weekendPrice ? Number(r.weekendPrice) : null,
    status: r.status,
    images: r.images,
    blocks: r.blocks.map((b) => ({
      id: b.id,
      resourceId: b.resourceId,
      startDate: b.startDate.toISOString(),
      endDate: b.endDate.toISOString(),
      reason: b.reason,
    })),
  };
}

export async function getResourcesWithActiveBlocks(): Promise<{
  resources: SerializedResource[];
  usingFallbackData: boolean;
}> {
  try {
    const dbResources = await prisma.resource.findMany({
      include: {
        blocks: {
          where: {
            endDate: { gte: new Date() },
          },
          orderBy: { startDate: "asc" },
        },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    return {
      resources: dbResources.map(serializeResource),
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    return {
      resources: FALLBACK_RESOURCES,
      usingFallbackData: true,
    };
  }
}

export async function getReservationsAndResources(): Promise<{
  reservations: SerializedReservation[];
  resources: SerializedResource[];
  consumablesCatalog: SerializedInventoryItem[];
  usingFallbackData: boolean;
}> {
  try {
    await expireStalePendingReservationsIfDue();

    const [dbReservations, dbResources, dbConsumables] = await Promise.all([
      prisma.reservation.findMany({
        include: RESERVATION_FULL_INCLUDE,
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.resource.findMany({
        include: {
          blocks: true,
        },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
      prisma.inventoryItem.findMany({
        where: { category: "CONSUMABLE" },
        orderBy: { name: "asc" },
      }),
    ]);

    const reservations = dbReservations.map(serializeReservation);
    const resources = dbResources.map(serializeResource);
    const consumablesCatalog: SerializedInventoryItem[] = dbConsumables.map(
      (c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        unitPrice: Number(c.unitPrice),
        replacementCost: null,
        totalQuantity: c.totalQuantity,
        availableQty: c.availableQty,
        minStockAlert: c.minStockAlert,
        updatedAt: c.updatedAt.toISOString(),
        stockMovements: [],
      })
    );

    return {
      reservations,
      resources,
      consumablesCatalog,
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    return {
      reservations: FALLBACK_RESERVATIONS,
      resources: FALLBACK_RESOURCES,
      consumablesCatalog: FALLBACK_INVENTORY_ITEMS.filter(
        (i) => i.category === "CONSUMABLE"
      ),
      usingFallbackData: true,
    };
  }
}

/**
 * Requête ciblée sur une seule réservation par ID ou référence.
 */
export async function getReservationById(
  id: string,
  options: { includeConsumables?: boolean } = {}
): Promise<{
  reservation: SerializedReservation | null;
  consumablesCatalog: SerializedInventoryItem[];
  usingFallbackData: boolean;
}> {
  const includeConsumables = options.includeConsumables !== false;

  try {
    const [dbReservation, dbConsumables] = await Promise.all([
      prisma.reservation.findFirst({
        where: {
          OR: [{ id }, { reference: id }],
        },
        include: RESERVATION_FULL_INCLUDE,
      }),
      includeConsumables
        ? prisma.inventoryItem.findMany({
            where: { category: "CONSUMABLE" },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
    ]);

    const consumablesCatalog: SerializedInventoryItem[] = dbConsumables.map(
      (c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        unitPrice: Number(c.unitPrice),
        replacementCost: null,
        totalQuantity: c.totalQuantity,
        availableQty: c.availableQty,
        minStockAlert: c.minStockAlert,
        updatedAt: c.updatedAt.toISOString(),
        stockMovements: [],
      })
    );

    return {
      reservation: dbReservation ? serializeReservation(dbReservation) : null,
      consumablesCatalog,
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    const found =
      FALLBACK_RESERVATIONS.find((r) => r.id === id || r.reference === id) ||
      null;
    return {
      reservation: found,
      consumablesCatalog: includeConsumables
        ? FALLBACK_INVENTORY_ITEMS.filter((i) => i.category === "CONSUMABLE")
        : [],
      usingFallbackData: true,
    };
  }
}

const VALID_STATUS_FILTER = new Set([
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

function buildReservationSearchFilter(
  rawSearch: string
): Prisma.ReservationWhereInput | undefined {
  const trimmed = rawSearch.trim();
  if (!trimmed) return undefined;

  const normalizedRefAlias = trimmed.toUpperCase().startsWith("RES-")
    ? `PLZ-${trimmed.slice(4)}`
    : trimmed;
  const cleanPhoneQuery = trimmed.replace(/[\s\-().+]/g, "");

  const orConditions: Prisma.ReservationWhereInput[] = [
    { reference: { contains: trimmed, mode: "insensitive" } },
    {
      user: {
        firstName: { contains: trimmed, mode: "insensitive" },
      },
    },
    {
      user: {
        lastName: { contains: trimmed, mode: "insensitive" },
      },
    },
    {
      user: {
        companyName: { contains: trimmed, mode: "insensitive" },
      },
    },
    {
      user: {
        phone: { contains: trimmed, mode: "insensitive" },
      },
    },
  ];

  if (normalizedRefAlias !== trimmed) {
    orConditions.push({
      reference: { contains: normalizedRefAlias, mode: "insensitive" },
    });
  }

  if (cleanPhoneQuery && cleanPhoneQuery !== trimmed) {
    orConditions.push({
      user: {
        phone: { contains: cleanPhoneQuery, mode: "insensitive" },
      },
    });
  }

  return { OR: orConditions };
}

/**
 * Liste paginée côté serveur des réservations (évite de charger tout l'historique en mémoire).
 */
export async function getPaginatedReservations(params: {
  page?: number;
  pageSize?: number;
  status?: string;
  search?: string;
}): Promise<PaginatedReservationsResult> {
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
  const requestedPage = Math.max(1, Math.floor(params.page ?? 1));
  const statusFilter =
    params.status && VALID_STATUS_FILTER.has(params.status)
      ? params.status
      : "ALL";
  const search = (params.search || "").trim();

  try {
    await expireStalePendingReservationsIfDue();

    const searchWhere = buildReservationSearchFilter(search);
    const where: Prisma.ReservationWhereInput = {
      ...(statusFilter !== "ALL"
        ? { status: statusFilter as DbReservationFull["status"] }
        : {}),
      ...(searchWhere ? searchWhere : {}),
    };

    const [
      totalCount,
      totalAllCount,
      pendingCount,
      confirmedCount,
    ] = await Promise.all([
      prisma.reservation.count({ where }),
      prisma.reservation.count(),
      prisma.reservation.count({ where: { status: "PENDING" } }),
      prisma.reservation.count({
        where: { status: { in: ["CONFIRMED", "IN_PROGRESS"] } },
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(requestedPage, totalPages);

    const dbReservations = await prisma.reservation.findMany({
      where,
      include: RESERVATION_FULL_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * pageSize,
      take: pageSize,
    });

    return {
      reservations: dbReservations.map(serializeReservation),
      page: safePage,
      pageSize,
      totalCount,
      totalPages,
      totalAllCount,
      pendingCount,
      confirmedCount,
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }

    const q = search.toLowerCase();
    const filtered = FALLBACK_RESERVATIONS.filter((r) =>
      statusFilter === "ALL" ? true : r.status === statusFilter
    ).filter((r) => {
      if (!q) return true;
      const fullName = `${r.user.firstName} ${r.user.lastName}`.toLowerCase();
      const company = (r.user.companyName || "").toLowerCase();
      const refLower = r.reference.toLowerCase();
      const refAlias = refLower.replace(/^plz-/, "res-");
      return (
        refLower.includes(q) ||
        refAlias.includes(q) ||
        fullName.includes(q) ||
        company.includes(q) ||
        r.user.phone.toLowerCase().includes(q)
      );
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const paged = filtered.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );

    return {
      reservations: paged,
      page: safePage,
      pageSize,
      totalCount,
      totalPages,
      totalAllCount: FALLBACK_RESERVATIONS.length,
      pendingCount: FALLBACK_RESERVATIONS.filter((r) => r.status === "PENDING")
        .length,
      confirmedCount: FALLBACK_RESERVATIONS.filter(
        (r) => r.status === "CONFIRMED" || r.status === "IN_PROGRESS"
      ).length,
      usingFallbackData: true,
    };
  }
}

/**
 * Charge uniquement les réservations et blocages qui intersectent la fenêtre calendrier donnée.
 */
export async function getCalendarWindowData(
  windowStart: Date,
  windowEnd: Date
): Promise<{
  reservations: SerializedReservation[];
  resources: SerializedResource[];
  usingFallbackData: boolean;
}> {
  try {
    await expireStalePendingReservationsIfDue();

    const [dbReservations, dbResources] = await Promise.all([
      prisma.reservation.findMany({
        where: {
          status: { not: "CANCELLED" },
          items: {
            some: {
              startDate: { lt: windowEnd },
              endDate: { gt: windowStart },
            },
          },
        },
        include: RESERVATION_FULL_INCLUDE,
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.resource.findMany({
        include: {
          blocks: {
            where: {
              startDate: { lt: windowEnd },
              endDate: { gt: windowStart },
            },
          },
        },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
    ]);

    return {
      reservations: dbReservations.map(serializeReservation),
      resources: dbResources.map(serializeResource),
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    return {
      reservations: FALLBACK_RESERVATIONS,
      resources: FALLBACK_RESOURCES,
      usingFallbackData: true,
    };
  }
}

/**
 * Recherche légère pour la modale Ctrl + K (projection minimale sans relations lourdes).
 */
export async function searchReservationsQuick(
  rawQuery: string,
  limit: number = 8
): Promise<SearchableReservationSummary[]> {
  const trimmed = rawQuery.trim();
  const safeLimit = Math.min(20, Math.max(1, limit));

  try {
    const where = buildReservationSearchFilter(trimmed);

    const rows = await prisma.reservation.findMany({
      where,
      select: {
        id: true,
        reference: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            firstName: true,
            lastName: true,
            companyName: true,
            phone: true,
          },
        },
        items: {
          take: 1,
          orderBy: { startDate: "asc" },
          select: { startDate: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: safeLimit,
    });

    return rows.map((r) => {
      const firstDate = r.items[0]?.startDate || r.createdAt;
      return {
        id: r.id,
        reference: r.reference,
        clientName: `${r.user.firstName} ${r.user.lastName}`.trim(),
        companyName: r.user.companyName,
        phone: r.user.phone,
        status: r.status,
        startDateLabel: new Date(firstDate).toLocaleDateString("fr-FR"),
      };
    });
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }

    const q = trimmed.toLowerCase();
    const cleanPhoneQuery = q.replace(/[\s\-().+]/g, "");

    return FALLBACK_RESERVATIONS.filter((r) => {
      if (!q) return true;
      const refLower = r.reference.toLowerCase();
      const refWithResAlias = refLower.replace(/^plz-/, "res-");
      const clientName = `${r.user.firstName} ${r.user.lastName}`.toLowerCase();
      const company = (r.user.companyName || "").toLowerCase();
      const phoneLower = r.user.phone.toLowerCase();
      const cleanPhone = r.user.phone.replace(/[\s\-().+]/g, "").toLowerCase();

      return (
        refLower.includes(q) ||
        refWithResAlias.includes(q) ||
        clientName.includes(q) ||
        company.includes(q) ||
        phoneLower.includes(q) ||
        (cleanPhoneQuery.length > 0 && cleanPhone.includes(cleanPhoneQuery))
      );
    })
      .slice(0, safeLimit)
      .map((r) => {
        const firstDate = r.items[0]?.startDate || r.createdAt;
        return {
          id: r.id,
          reference: r.reference,
          clientName: `${r.user.firstName} ${r.user.lastName}`.trim(),
          companyName: r.user.companyName,
          phone: r.user.phone,
          status: r.status,
          startDateLabel: new Date(firstDate).toLocaleDateString("fr-FR"),
        };
      });
  }
}

/**
 * Agrégations légères pour le tableau de bord Admin (/admin).
 */
export async function getAdminDashboardStats(
  includeFinancials: boolean
): Promise<{
  activeReservationsCount: number;
  financialSummary: {
    totalInvoiced: number;
    totalCollected: number;
    totalOutstanding: number;
    totalCautions: number;
    activeReservationsCount: number;
  } | null;
}> {
  try {
    await expireStalePendingReservationsIfDue();

    const activeReservationsCount = await prisma.reservation.count({
      where: {
        status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] },
      },
    });

    if (!includeFinancials) {
      return { activeReservationsCount, financialSummary: null };
    }

    const agg = await prisma.reservation.aggregate({
      where: {
        status: { not: "CANCELLED" },
      },
      _sum: {
        totalAmount: true,
        depositPaid: true,
        cautionPaid: true,
      },
    });

    const totalInvoiced = Number(agg._sum.totalAmount ?? 0);
    const totalCollected = Number(agg._sum.depositPaid ?? 0);
    const totalCautions = Number(agg._sum.cautionPaid ?? 0);

    return {
      activeReservationsCount,
      financialSummary: {
        totalInvoiced,
        totalCollected,
        totalOutstanding: Math.max(0, totalInvoiced - totalCollected),
        totalCautions,
        activeReservationsCount,
      },
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }

    const activeReservationsCount = FALLBACK_RESERVATIONS.filter(
      (r) =>
        r.status === "PENDING" ||
        r.status === "CONFIRMED" ||
        r.status === "IN_PROGRESS"
    ).length;

    if (!includeFinancials) {
      return { activeReservationsCount, financialSummary: null };
    }

    const nonCancelled = FALLBACK_RESERVATIONS.filter(
      (r) => r.status !== "CANCELLED"
    );
    const totalInvoiced = nonCancelled.reduce((s, r) => s + r.totalAmount, 0);
    const totalCollected = nonCancelled.reduce((s, r) => s + r.depositPaid, 0);
    const totalCautions = nonCancelled.reduce((s, r) => s + r.cautionPaid, 0);

    return {
      activeReservationsCount,
      financialSummary: {
        totalInvoiced,
        totalCollected,
        totalOutstanding: Math.max(0, totalInvoiced - totalCollected),
        totalCautions,
        activeReservationsCount,
      },
    };
  }
}
