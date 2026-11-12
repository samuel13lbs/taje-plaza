import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESERVATIONS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedReservation,
  SerializedResource,
} from "@/lib/fallback-data";

export async function getReservationsAndResources(): Promise<{
  reservations: SerializedReservation[];
  resources: SerializedResource[];
  consumablesCatalog: SerializedInventoryItem[];
  usingFallbackData: boolean;
}> {
  try {
    const [dbReservations, dbResources, dbConsumables] = await Promise.all([
      prisma.reservation.findMany({
        include: {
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
                orderBy: { paidAt: "desc" },
              },
            },
          },
          damageReports: {
            include: {
              inventoryItem: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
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

    const reservations: SerializedReservation[] = dbReservations.map((res) => ({
      id: res.id,
      reference: res.reference,
      status: res.status,
      totalAmount: Number(res.totalAmount),
      depositPaid: Number(res.depositPaid),
      cautionPaid: Number(res.cautionPaid),
      notes: res.notes,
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
    }));

    const resources: SerializedResource[] = dbResources.map((r) => ({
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
    }));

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
  } catch {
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

export async function getReservationById(id: string): Promise<{
  reservation: SerializedReservation | null;
  consumablesCatalog: SerializedInventoryItem[];
  usingFallbackData: boolean;
}> {
  const { reservations, consumablesCatalog, usingFallbackData } =
    await getReservationsAndResources();
  const found =
    reservations.find((r) => r.id === id || r.reference === id) || null;
  return { reservation: found, consumablesCatalog, usingFallbackData };
}
