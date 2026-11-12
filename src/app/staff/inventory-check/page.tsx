import Link from "next/link";
import { redirect } from "next/navigation";
import {
  PackageCheck,
  ChevronRight,
  CheckCircle2,
  Clock,
  PlayCircle,
  AlertCircle,
} from "lucide-react";
import { getAdminSession } from "@/lib/auth";
import { getRoleCapabilities } from "@/lib/rbac";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { cn, formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StaffInventoryCheckIndexPage() {
  const session = await getAdminSession();
  const caps = getRoleCapabilities(session?.role);
  if (!session || !caps.canAccessStaffInventoryCheck) {
    redirect("/forbidden?from=/staff/inventory-check");
  }

  const { reservations, usingFallbackData } =
    await getReservationsAndResources();

  const withEquipment = reservations.filter((r) =>
    r.equipments.some((e) => e.category === "EQUIPMENT")
  );

  const actionable = withEquipment.filter(
    (r) => r.status === "IN_PROGRESS" || r.status === "CONFIRMED"
  );
  const others = withEquipment.filter(
    (r) => r.status !== "IN_PROGRESS" && r.status !== "CONFIRMED"
  );

  return (
    <div className="space-y-5">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
          Outil Terrain #1
        </span>
        <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">
          Pointage Retour Matériel
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Sélectionnez un événement pour compter les chaises, assiettes, verres
          et couverts retournés avec le client.
        </p>
      </div>

      {usingFallbackData && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Démo :</strong> données d&apos;exemple chargées.
        </div>
      )}

      {/* Événements prêts pour le pointage retour */}
      <section className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          À pointer / En cours ({actionable.length})
        </h2>

        {actionable.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 text-center text-xs text-slate-500">
            Aucun événement confirmé ou en cours avec du matériel loué pour le
            moment.
          </div>
        ) : (
          <div className="space-y-3">
            {actionable.map((res) => {
              const equipmentCount = res.equipments
                .filter((e) => e.category === "EQUIPMENT")
                .reduce((sum, e) => sum + e.quantity, 0);
              const firstVenue = res.items[0];

              return (
                <Link
                  key={res.id}
                  href={`/staff/inventory-check/${res.id}`}
                  className="block bg-white rounded-3xl border-2 border-blue-200 hover:border-amber-500 p-4 shadow-sm active:scale-[0.99] transition-all space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono font-bold text-amber-700">
                        {res.reference}
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {res.user.firstName} {res.user.lastName}
                      </h3>
                      {firstVenue && (
                        <p className="text-xs text-slate-500">
                          {firstVenue.resourceName} •{" "}
                          {new Date(firstVenue.endDate).toLocaleDateString(
                            "fr-FR"
                          )}
                        </p>
                      )}
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold shrink-0",
                        res.status === "IN_PROGRESS"
                          ? "bg-blue-100 text-blue-900"
                          : "bg-emerald-100 text-emerald-900"
                      )}
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      <span>
                        {res.status === "IN_PROGRESS" ? "En cours" : "Confirmé"}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="text-xs text-slate-600">
                      <strong className="text-slate-900">
                        {equipmentCount} articles
                      </strong>{" "}
                      • Caution :{" "}
                      <strong className="text-slate-900">
                        {formatCurrency(res.cautionPaid)}
                      </strong>
                    </div>

                    <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-amber-400 text-xs font-extrabold">
                      <PackageCheck className="w-4 h-4" />
                      <span>Pointer</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Autres réservations (En attente / Clôturées) */}
      {others.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Clôturés ou En attente ({others.length})
          </h2>

          <div className="space-y-2.5">
            {others.map((res) => {
              const equipmentCount = res.equipments
                .filter((e) => e.category === "EQUIPMENT")
                .reduce((sum, e) => sum + e.quantity, 0);

              return (
                <Link
                  key={res.id}
                  href={`/staff/inventory-check/${res.id}`}
                  className="flex items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm active:scale-[0.99] transition-all"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono font-bold text-slate-500">
                      {res.reference}
                    </p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {res.user.firstName} {res.user.lastName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {equipmentCount} articles • Caution{" "}
                      {formatCurrency(res.cautionPaid)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold",
                        res.status === "COMPLETED"
                          ? "bg-slate-200 text-slate-800"
                          : res.status === "PENDING"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-red-100 text-red-800"
                      )}
                    >
                      {res.status === "COMPLETED" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : res.status === "PENDING" ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{res.status}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
