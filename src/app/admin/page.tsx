import Link from "next/link";
import {
  Building2,
  BedDouble,
  Package,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Wrench,
  DoorClosed,
} from "lucide-react";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  let resources: SerializedResource[] = [];
  let inventory: SerializedInventoryItem[] = [];

  try {
    const [dbResources, dbInventory] = await Promise.all([
      prisma.resource.findMany({ include: { blocks: true } }),
      prisma.inventoryItem.findMany({ include: { stockMovements: true } }),
    ]);

    resources = dbResources.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      description: r.description,
      capacity: r.capacity,
      basePrice: Number(r.basePrice),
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
  } catch {
    resources = FALLBACK_RESOURCES;
    inventory = FALLBACK_INVENTORY_ITEMS;
  }

  const availableResources = resources.filter(
    (r) => r.status === "AVAILABLE"
  ).length;
  const occupiedResources = resources.filter(
    (r) => r.status === "OCCUPIED"
  ).length;
  const cleaningOrMaint = resources.filter(
    (r) => r.status === "CLEANING" || r.status === "MAINTENANCE"
  ).length;

  const lowStockItems = inventory.filter(
    (i) => i.availableQty <= i.minStockAlert
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
            Vue d&apos;ensemble ERP
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Tableau de Bord Opérationnel PLAZA
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Supervision en temps réel des espaces, suites équipées, vaisselle et
            stocks de boissons.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/resources"
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-sm"
          >
            Gérer Salles &amp; Chambres
          </Link>
          <Link
            href="/admin/inventory"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold shadow-sm"
          >
            Gérer l&apos;Inventaire
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">
              Espaces Disponibles
            </span>
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {availableResources}{" "}
            <span className="text-sm font-normal text-slate-400">
              / {resources.length}
            </span>
          </p>
          <p className="text-xs text-slate-500">
            Prêts pour location ou check-in
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">
              Occupés Actuellement
            </span>
            <DoorClosed className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {occupiedResources}
          </p>
          <p className="text-xs text-slate-500">
            {cleaningOrMaint} en nettoyage ou maintenance
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">
              Références Inventaire
            </span>
            <Package className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {inventory.length}
          </p>
          <p className="text-xs text-slate-500">
            Matériel de réception &amp; Boissons
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-red-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-red-600">
              Alertes Stock Critique
            </span>
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <p className="text-3xl font-bold text-red-600">
            {lowStockItems.length}
          </p>
          <p className="text-xs text-red-700">
            Articles ≤ seuil <code className="font-mono">minStockAlert</code>
          </p>
        </div>
      </div>

      {/* Section Alertes Stock + État rapide des ressources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Articles en Alerte de Stock
              </h2>
              <p className="text-xs text-slate-500">
                Vérification automatique (availableQty ≤ minStockAlert)
              </p>
            </div>
            <Link
              href="/admin/inventory"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
            >
              <span>Réapprovisionner</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center text-sm text-emerald-800">
              Tous les stocks de matériel et de boissons sont au-dessus du seuil
              critique.
            </div>
          ) : (
            <div className="space-y-3">
              {lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Seuil minimal : {item.minStockAlert} • Prix unitaire :{" "}
                      {formatCurrency(item.unitPrice)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-600 text-white shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {item.availableQty} restants
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* État des Salles & Suites */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Statut des Hébergements &amp; Salles
              </h2>
              <p className="text-xs text-slate-500">
                1 Grande Salle de Mariage &amp; 3 Suites équipées
              </p>
            </div>
            <Link
              href="/admin/resources"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
            >
              <span>Modifier les statuts</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-3">
            {resources.map((res) => (
              <div
                key={res.id}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                    {res.type === "VENUE" ? (
                      <Building2 className="w-4 h-4" />
                    ) : (
                      <BedDouble className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {res.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Capacité {res.capacity} pers. •{" "}
                      {formatCurrency(res.basePrice)}
                    </p>
                  </div>
                </div>

                {res.status === "AVAILABLE" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Disponible
                  </span>
                )}
                {res.status === "OCCUPIED" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                    <DoorClosed className="w-3.5 h-3.5" />
                    Occupée
                  </span>
                )}
                {res.status === "CLEANING" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    <Sparkles className="w-3.5 h-3.5" />
                    En nettoyage
                  </span>
                )}
                {res.status === "MAINTENANCE" && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">
                    <Wrench className="w-3.5 h-3.5" />
                    En maintenance
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
