import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  FALLBACK_INVENTORY_ITEMS,
  SerializedInventoryItem,
} from "@/lib/fallback-data";
import { InventoryManager } from "@/components/admin/InventoryManager";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage() {
  const session = await getAdminSession();
  if (
    !session ||
    (session.role !== "ADMIN" && session.role !== "STOCK_MANAGER")
  ) {
    redirect("/forbidden?from=/admin/inventory");
  }

  let items: SerializedInventoryItem[] = [];
  let usingFallbackData = false;

  try {
    const dbItems = await prisma.inventoryItem.findMany({
      include: {
        stockMovements: {
          orderBy: { createdAt: "desc" },
          take: 15,
        },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    items = dbItems.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      unitPrice: Number(item.unitPrice),
      replacementCost:
        item.replacementCost !== null ? Number(item.replacementCost) : null,
      totalQuantity: item.totalQuantity,
      availableQty: item.availableQty,
      minStockAlert: item.minStockAlert,
      updatedAt: item.updatedAt.toISOString(),
      stockMovements: item.stockMovements.map((m) => ({
        id: m.id,
        inventoryItemId: m.inventoryItemId,
        type: m.type,
        quantity: m.quantity,
        description: m.description,
        createdAt: m.createdAt.toISOString(),
      })),
    }));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    items = FALLBACK_INVENTORY_ITEMS;
    usingFallbackData = true;
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
          Logistique &amp; Stocks Temps Réel
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
          Inventaire du Matériel &amp; Cave à Boissons
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Gérez le parc de vaisselle/mobilier réutilisable et les stocks de
          boissons consommables avec traçabilité complète des mouvements (
          <code className="font-mono text-xs">StockMovement</code>).
        </p>
      </div>

      <InventoryManager
        initialItems={items}
        usingFallbackData={usingFallbackData}
        userRole={session.role}
      />
    </div>
  );
}
