import prisma from "@/lib/prisma";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import { BookingMode } from "@/app/(public)/booking/actions";
import { BookingWizard } from "@/components/public/BookingWizard";

export const dynamic = "force-dynamic";

interface BookingPageProps {
  searchParams?: {
    mode?: string;
    resourceId?: string;
  };
}

export default async function PublicBookingPage({
  searchParams,
}: BookingPageProps) {
  let resources: SerializedResource[] = [];
  let inventory: SerializedInventoryItem[] = [];

  try {
    const [dbResources, dbInventory] = await Promise.all([
      prisma.resource.findMany({
        orderBy: [{ type: "asc" }, { name: "asc" }],
      }),
      prisma.inventoryItem.findMany({
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
    ]);

    resources = dbResources.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      description: r.description,
      capacity: r.capacity,
      basePrice: Number(r.basePrice),
      weekendPrice: r.weekendPrice ? Number(r.weekendPrice) : null,
      status: r.status,
      images: r.images,
      blocks: [],
    }));

    inventory = dbInventory.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      unitPrice: Number(i.unitPrice),
      replacementCost: i.replacementCost ? Number(i.replacementCost) : null,
      totalQuantity: i.totalQuantity,
      availableQty: i.availableQty,
      minStockAlert: i.minStockAlert,
      updatedAt: i.updatedAt.toISOString(),
      stockMovements: [],
    }));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    resources = FALLBACK_RESOURCES;
    inventory = FALLBACK_INVENTORY_ITEMS;
  }

  const rawMode = searchParams?.mode;
  const hasExplicitMode =
    rawMode === "EVENT_ONLY" ||
    rawMode === "STAY_ONLY" ||
    rawMode === "PACK_COMBINED";
  const initialMode: BookingMode = hasExplicitMode ? rawMode : "PACK_COMBINED";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="max-w-3xl">
        <span className="text-xs font-bold uppercase tracking-widest text-amber-600">
          Réservation &amp; Devis en Ligne
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-1">
          Configurez votre Événement ou votre Séjour
        </h1>
        <p className="text-slate-600 text-sm mt-2">
          Sélectionnez vos dates avec contrôle de disponibilité en temps réel,
          composez votre dotation en vaisselle et boissons, et obtenez
          immédiatement votre devis détaillé.
        </p>
      </div>

      <BookingWizard
        resources={resources}
        inventory={inventory}
        initialMode={initialMode}
        hasExplicitMode={hasExplicitMode}
        preselectedResourceId={searchParams?.resourceId}
      />
    </div>
  );
}
