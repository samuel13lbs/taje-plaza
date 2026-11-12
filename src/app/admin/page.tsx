import Link from "next/link";
import { redirect } from "next/navigation";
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
  Receipt,
  CalendarDays,
  PlusCircle,
} from "lucide-react";
import prisma from "@/lib/prisma";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import { getAdminSession } from "@/lib/auth";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { getRoleCapabilities } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login?callbackUrl=/admin");
  }
  if (session.role === "STOCK_MANAGER") {
    redirect("/admin/inventory");
  }

  const caps = getRoleCapabilities(session.role);

  let resources: SerializedResource[] = [];
  let inventory: SerializedInventoryItem[] = [];

  try {
    const [dbResources, dbInventory] = await Promise.all([
      prisma.resource.findMany({ include: { blocks: true } }),
      caps.canAccessInventory
        ? prisma.inventoryItem.findMany({ include: { stockMovements: true } })
        : Promise.resolve([]),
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
    inventory = caps.canAccessInventory ? FALLBACK_INVENTORY_ITEMS : [];
  }

  // Données financières chargées UNIQUEMENT pour le rôle ADMIN
  let financialSummary: {
    totalInvoiced: number;
    totalCollected: number;
    totalOutstanding: number;
    totalCautions: number;
    activeReservationsCount: number;
  } | null = null;

  const { reservations } = await getReservationsAndResources();
  const activeReservationsCount = reservations.filter(
    (r) =>
      r.status === "PENDING" ||
      r.status === "CONFIRMED" ||
      r.status === "IN_PROGRESS"
  ).length;

  if (caps.canViewFinancialDashboard) {
    const nonCancelled = reservations.filter((r) => r.status !== "CANCELLED");
    const totalInvoiced = nonCancelled.reduce((s, r) => s + r.totalAmount, 0);
    const totalCollected = nonCancelled.reduce((s, r) => s + r.depositPaid, 0);
    const totalCautions = nonCancelled.reduce((s, r) => s + r.cautionPaid, 0);
    financialSummary = {
      totalInvoiced,
      totalCollected,
      totalOutstanding: Math.max(0, totalInvoiced - totalCollected),
      totalCautions,
      activeReservationsCount,
    };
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
            Vue d&apos;ensemble ERP • Rôle {session.role}
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            {caps.canViewFinancialDashboard
              ? "Tableau de Bord Direction PLAZA"
              : "Accueil Réception & Opérations PLAZA"}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {caps.canViewFinancialDashboard
              ? "Supervision globale : finances, espaces, suites équipées, réservations et alertes de stock."
              : "Suivi opérationnel des chambres/salles, du calendrier et de l'accueil client."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/calendar"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-sm"
          >
            <CalendarDays className="w-4 h-4 text-amber-600" />
            <span>Calendrier</span>
          </Link>
          <Link
            href="/admin/reservations/new"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Nouvelle Réservation</span>
          </Link>
          {caps.canAccessInventory && (
            <Link
              href="/admin/inventory"
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm"
            >
              Gérer l&apos;Inventaire
            </Link>
          )}
        </div>
      </div>

      {/* Tableau de Bord Financier Synthétique — STRICTEMENT RÉSERVÉ ADMIN */}
      {caps.canViewFinancialDashboard && financialSummary && (
        <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Accès Direction (ADMIN uniquement)
              </span>
              <h2 className="text-lg font-extrabold">
                Synthèse Financière &amp; Trésorerie
              </h2>
            </div>
            <Link
              href="/admin/billing"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition-colors"
            >
              <Receipt className="w-4 h-4" />
              <span>Ouvrir le Tableau de Bord Financier</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/60">
              <span className="text-xs text-slate-400 block">
                Total Facturé
              </span>
              <span className="text-xl font-extrabold text-white mt-1 block">
                {formatCurrency(financialSummary.totalInvoiced)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/60">
              <span className="text-xs text-slate-400 block">
                Total Encaissé
              </span>
              <span className="text-xl font-extrabold text-emerald-400 mt-1 block">
                {formatCurrency(financialSummary.totalCollected)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/60">
              <span className="text-xs text-slate-400 block">
                Reste à Recouvrer
              </span>
              <span className="text-xl font-extrabold text-amber-400 mt-1 block">
                {formatCurrency(financialSummary.totalOutstanding)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/60">
              <span className="text-xs text-slate-400 block">
                Cautions Matériel Détenues
              </span>
              <span className="text-xl font-extrabold text-blue-300 mt-1 block">
                {formatCurrency(financialSummary.totalCautions)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* KPIs opérationnels */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          caps.canAccessInventory ? "lg:grid-cols-4" : "lg:grid-cols-3"
        } gap-5`}
      >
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

        {!caps.canAccessInventory && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-500">
                Dossiers Actifs
              </span>
              <CalendarDays className="w-5 h-5 text-amber-600" />
            </div>
            <p className="text-3xl font-bold text-slate-900">
              {activeReservationsCount}
            </p>
            <p className="text-xs text-slate-500">
              En attente, confirmés ou en cours
            </p>
          </div>
        )}

        {caps.canAccessInventory && (
          <>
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
                Articles ≤ seuil{" "}
                <code className="font-mono">minStockAlert</code>
              </p>
            </div>
          </>
        )}
      </div>

      {/* Section inférieure */}
      <div
        className={`grid grid-cols-1 ${
          caps.canAccessInventory ? "lg:grid-cols-2" : ""
        } gap-6`}
      >
        {caps.canAccessInventory && (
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
                Tous les stocks de matériel et de boissons sont au-dessus du
                seuil critique.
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
        )}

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
