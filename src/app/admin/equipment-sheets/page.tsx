import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ClipboardCheck,
  Printer,
  Smartphone,
  Package,
  CalendarDays,
  CheckCircle2,
  PlayCircle,
  Clock,
  UtensilsCrossed,
  Wine,
} from "lucide-react";
import { getAdminSession } from "@/lib/auth";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Vue logistique des Fiches de Sortie Matériel :
 * Accessible aux rôles ADMIN et STOCK_MANAGER uniquement.
 * N'expose aucune donnée financière sensible (factures / CA / paiements) au Gestionnaire de Stock.
 */
export default async function AdminEquipmentSheetsPage() {
  const session = await getAdminSession();
  if (
    !session ||
    (session.role !== "ADMIN" && session.role !== "STOCK_MANAGER")
  ) {
    redirect("/forbidden?from=/admin/equipment-sheets");
  }

  const { reservations, usingFallbackData } =
    await getReservationsAndResources();

  const logisticsReservations = reservations.filter(
    (r) => r.status !== "CANCELLED" && r.equipments.length > 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Logistique &amp; Sorties Matériel
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Fiches de Sortie &amp; Contrôle Matériel
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Consultez les dotations en chaises, vaisselle, couverts et boissons
            à préparer par événement, imprimez la fiche officielle ou lancez le
            pointage mobile.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/admin/inventory"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-sm"
          >
            <Package className="w-4 h-4 text-amber-600" />
            <span>Catalogue Inventaire</span>
          </Link>
          <Link
            href="/staff/inventory-check"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm"
          >
            <Smartphone className="w-4 h-4" />
            <span>Pointage Mobile (/staff)</span>
          </Link>
        </div>
      </div>

      {usingFallbackData && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Aperçu (Données Seed) :</strong> Fiches logistiques issues
          du jeu de démonstration.
        </div>
      )}

      {logisticsReservations.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Aucune fiche de sortie matériel active pour le moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {logisticsReservations.map((res) => {
            const firstItem = res.items[0];
            const equipmentOnly = res.equipments.filter(
              (e) => e.category === "EQUIPMENT"
            );
            const drinksOnly = res.equipments.filter(
              (e) => e.category === "CONSUMABLE"
            );
            const totalUnits = equipmentOnly.reduce(
              (s, e) => s + e.quantity,
              0
            );

            return (
              <div
                key={res.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-mono font-bold text-slate-500">
                        {res.reference}
                      </span>
                      <h2 className="text-lg font-bold text-slate-900">
                        {res.user.firstName} {res.user.lastName}
                        {res.user.companyName ? ` (${res.user.companyName})` : ""}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Tél : {res.user.phone}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shrink-0",
                        res.status === "IN_PROGRESS"
                          ? "bg-blue-100 text-blue-900"
                          : res.status === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-900"
                          : res.status === "COMPLETED"
                          ? "bg-slate-200 text-slate-800"
                          : "bg-amber-100 text-amber-900"
                      )}
                    >
                      {res.status === "IN_PROGRESS" ? (
                        <PlayCircle className="w-3.5 h-3.5" />
                      ) : res.status === "CONFIRMED" ||
                        res.status === "COMPLETED" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {res.status}
                    </span>
                  </div>

                  {firstItem && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <CalendarDays className="w-4 h-4 text-amber-600" />
                        Sortie :{" "}
                        {new Date(firstItem.startDate).toLocaleDateString(
                          "fr-FR"
                        )}{" "}
                        → Retour :{" "}
                        {new Date(firstItem.endDate).toLocaleDateString("fr-FR")}
                      </span>
                      <span className="text-slate-600 font-medium">
                        {res.items.map((i) => i.resourceName).join(", ")}
                      </span>
                    </div>
                  )}

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-4 text-slate-700 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-amber-600" />
                        {equipmentOnly.length} réf. matériel ({totalUnits} u.)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Wine className="w-3.5 h-3.5 text-blue-600" />
                        {drinksOnly.length} réf. boissons
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {res.equipments.slice(0, 6).map((eq) => (
                        <span
                          key={eq.id}
                          className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium"
                        >
                          {eq.quantity}× {eq.name.split(" (")[0]}
                        </span>
                      ))}
                      {res.equipments.length > 6 && (
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500">
                          +{res.equipments.length - 6} autres
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/admin/reservations/${res.id}/print?doc=inventory`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                  >
                    <Printer className="w-4 h-4 text-amber-400" />
                    <span>Fiche de Sortie Imprimable</span>
                  </Link>

                  {(res.status === "CONFIRMED" ||
                    res.status === "IN_PROGRESS") && (
                    <Link
                      href={`/staff/inventory-check/${res.id}`}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>Pointer Retour</span>
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
