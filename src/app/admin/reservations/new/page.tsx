import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { ROLE_METADATA } from "@/lib/rbac";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import { StaffBookingFormClient } from "@/components/admin/StaffBookingFormClient";

export const dynamic = "force-dynamic";

export default async function NewStaffReservationPage(props: {
  searchParams?:
    | Promise<{ resourceId?: string; startDate?: string }>
    | { resourceId?: string; startDate?: string };
}) {
  const session = await getAdminSession();
  if (
    !session ||
    (session.role !== "ADMIN" && session.role !== "RECEPTIONIST")
  ) {
    redirect("/forbidden?from=/admin/reservations/new");
  }

  const sp = (await props.searchParams) ?? {};
  const rawResourceId =
    typeof sp.resourceId === "string" ? sp.resourceId.trim() : "";
  const rawStartDate =
    typeof sp.startDate === "string" ? sp.startDate.trim() : "";
  const preselectedStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate)
    ? rawStartDate
    : undefined;

  let resources: SerializedResource[] = [];
  let inventory: SerializedInventoryItem[] = [];
  let usingFallbackData = false;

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
    console.warn(
      "Mode Démo sur /admin/reservations/new (PostgreSQL indisponible) :",
      error
    );
    usingFallbackData = true;
    resources = FALLBACK_RESOURCES;
    inventory = FALLBACK_INVENTORY_ITEMS;
  }

  const meta = ROLE_METADATA[session.role];
  const preselectedResourceId =
    rawResourceId && resources.some((r) => r.id === rawResourceId)
      ? rawResourceId
      : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/reservations"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Dossiers</span>
          </Link>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Nouvelle Réservation Back-Office
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Création directe d&apos;un dossier client (statut initial PENDING
              avant encaissement de l&apos;acompte).
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-bold self-start sm:self-center ${meta.badgeClass}`}
        >
          {meta.shortLabel}
        </span>
      </div>

      <StaffBookingFormClient
        resources={resources}
        inventory={inventory}
        userRole={session.role}
        usingFallbackData={usingFallbackData}
        preselectedResourceId={preselectedResourceId}
        preselectedStartDate={preselectedStartDate}
      />
    </div>
  );
}
