import Link from "next/link";
import { redirect } from "next/navigation";
import {
  PackageCheck,
  BedDouble,
  ChevronRight,
  Sparkles,
  PlayCircle,
  Wrench,
  CheckCircle2,
} from "lucide-react";
import { getReservationsAndResources } from "@/lib/reservations-queries";
import { getAdminSession } from "@/lib/auth";
import { getRoleCapabilities } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StaffMobileHomePage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login?callbackUrl=/staff");
  }
  const data = await getReservationsAndResources();
  const caps = getRoleCapabilities(session.role);

  const rooms = data.resources.filter((r) => r.type === "ROOM");
  const cleaningRooms = rooms.filter((r) => r.status === "CLEANING");
  const maintenanceRooms = rooms.filter((r) => r.status === "MAINTENANCE");

  const activeEquipmentEvents = data.reservations.filter(
    (r) =>
      (r.status === "IN_PROGRESS" || r.status === "CONFIRMED") &&
      r.equipments.some((e) => e.category === "EQUIPMENT")
  );

  return (
    <div className="space-y-6">
      {/* Bannière d'accueil mobile */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 shadow-sm space-y-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
            Espace Mobile Terrain
          </span>
          <h1 className="text-xl font-extrabold mt-0.5">
            Bonjour {session?.name?.split(" ")[0] || "Équipe PLAZA"} 👋
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Interface tactile simplifiée pour les retours de matériel sur place
            et le suivi ménage des suites.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="p-3 rounded-2xl bg-slate-800/90 border border-slate-700/70">
            <span className="text-[11px] text-slate-400 block">
              Retours matériel actifs
            </span>
            <span className="text-2xl font-extrabold text-amber-400">
              {activeEquipmentEvents.length}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-slate-800/90 border border-slate-700/70">
            <span className="text-[11px] text-slate-400 block">
              Chambres à nettoyer
            </span>
            <span className="text-2xl font-extrabold text-emerald-400">
              {cleaningRooms.length}
            </span>
          </div>
        </div>
      </div>

      {/* Raccourci direct vers les 2 outils */}
      <section className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Outils Rapides
        </h2>

        {/* Outil 1 (ADMIN & STOCK_MANAGER uniquement) */}
        {caps.canAccessStaffInventoryCheck && (
          <Link
            href="/staff/inventory-check"
            className="flex items-center justify-between gap-4 p-4 rounded-3xl bg-white border-2 border-slate-200 hover:border-amber-500 shadow-sm active:scale-[0.99] transition-all"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-13 h-13 p-3.5 rounded-2xl bg-amber-100 text-amber-700 shrink-0">
                <PackageCheck className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-slate-900">
                  Pointage Retour Matériel
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chaises, assiettes, verres &amp; couverts (-10/-1/+1/+10)
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </Link>
        )}

        {/* Outil 2 */}
        <Link
          href="/staff/rooms"
          className="flex items-center justify-between gap-4 p-4 rounded-3xl bg-white border-2 border-slate-200 hover:border-amber-500 shadow-sm active:scale-[0.99] transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-13 h-13 p-3.5 rounded-2xl bg-emerald-100 text-emerald-700 shrink-0">
              <BedDouble className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900">
                Gestion Ménage &amp; Chambres
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {cleaningRooms.length} en ménage • {maintenanceRooms.length} en
                maintenance
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
        </Link>
      </section>

      {/* Événements prioritaires à pointer directement en 1 clic */}
      {caps.canAccessStaffInventoryCheck && activeEquipmentEvents.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Pointage Express Prioritaire
          </h2>
          <div className="space-y-2.5">
            {activeEquipmentEvents.map((ev) => {
              const totalEq = ev.equipments
                .filter((e) => e.category === "EQUIPMENT")
                .reduce((s, e) => s + e.quantity, 0);
              return (
                <Link
                  key={ev.id}
                  href={`/staff/inventory-check/${ev.id}`}
                  className="block p-4 rounded-3xl bg-blue-50/70 border-2 border-blue-200 active:scale-[0.99] transition-all space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-blue-900">
                      {ev.reference}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-600 text-white">
                      <PlayCircle className="w-3 h-3" />
                      <span>
                        {ev.status === "IN_PROGRESS" ? "En cours" : "Confirmé"}
                      </span>
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">
                    {ev.user.firstName} {ev.user.lastName}
                  </p>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      <strong>{totalEq}</strong> unités louées • Caution{" "}
                      <strong>{formatCurrency(ev.cautionPaid)}</strong>
                    </span>
                    <span className="font-extrabold text-blue-700 flex items-center gap-0.5">
                      Pointer <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Aperçu rapide statut chambres */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          État Rapide des Suites
        </h2>
        <div className="grid grid-cols-1 gap-2">
          {rooms.map((room) => (
            <Link
              key={room.id}
              href="/staff/rooms"
              className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-slate-200 active:scale-[0.99] transition-all"
            >
              <span className="text-xs font-extrabold text-slate-900 truncate">
                {room.name}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold shrink-0">
                {room.status === "CLEANING" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900">
                    <Sparkles className="w-3 h-3" /> Ménage
                  </span>
                ) : room.status === "MAINTENANCE" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-red-100 text-red-900">
                    <Wrench className="w-3 h-3" /> Maint.
                  </span>
                ) : room.status === "OCCUPIED" ? (
                  <span className="px-2.5 py-1 rounded-xl bg-blue-100 text-blue-900">
                    Occupée
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-900">
                    <CheckCircle2 className="w-3 h-3" /> Dispo
                  </span>
                )}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
