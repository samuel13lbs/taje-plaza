"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ListFilter,
  Building2,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Search,
  Eye,
  Printer,
  Clock,
  CheckCircle2,
  PlayCircle,
  XCircle,
  Wrench,
  CreditCard,
  Plus,
} from "lucide-react";
import {
  SerializedReservation,
  SerializedResource,
} from "@/lib/fallback-data";
import { isPendingOptionExpired } from "@/lib/reservation-status";
import { cn, formatCurrency } from "@/lib/utils";

export interface ReservationsPaginationMeta {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  totalAllCount: number;
  pendingCount: number;
  confirmedCount: number;
  initialStatus?: string;
  initialQuery?: string;
}

interface ReservationsDashboardProps {
  reservations: SerializedReservation[];
  resources: SerializedResource[];
  usingFallbackData?: boolean;
  defaultView?: "CALENDAR" | "LIST";
  pagination?: ReservationsPaginationMeta;
}

const STATUS_BADGE: Record<
  SerializedReservation["status"],
  {
    label: string;
    className: string;
    cellClass: string;
    icon: typeof Clock;
  }
> = {
  PENDING: {
    label: "En attente d'acompte (PENDING)",
    className: "bg-amber-100 text-amber-900 border-amber-300",
    cellClass: "bg-amber-500 text-slate-950 border-amber-600",
    icon: Clock,
  },
  CONFIRMED: {
    label: "Confirmée (CONFIRMED)",
    className: "bg-emerald-100 text-emerald-900 border-emerald-300",
    cellClass: "bg-emerald-600 text-white border-emerald-700",
    icon: CheckCircle2,
  },
  IN_PROGRESS: {
    label: "En cours (IN_PROGRESS)",
    className: "bg-blue-100 text-blue-900 border-blue-300",
    cellClass: "bg-blue-600 text-white border-blue-700",
    icon: PlayCircle,
  },
  COMPLETED: {
    label: "Terminée (COMPLETED)",
    className: "bg-slate-200 text-slate-800 border-slate-300",
    cellClass: "bg-slate-600 text-white border-slate-700",
    icon: CheckCircle2,
  },
  CANCELLED: {
    label: "Annulée (CANCELLED)",
    className: "bg-red-100 text-red-800 border-red-200",
    cellClass: "bg-red-500 text-white border-red-600",
    icon: XCircle,
  },
};

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function ReservationsDashboard({
  reservations,
  resources,
  usingFallbackData = false,
  defaultView = "CALENDAR",
  pagination,
}: ReservationsDashboardProps) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"CALENDAR" | "LIST">(defaultView);
  const [statusFilter, setStatusFilter] = useState<string>(
    pagination?.initialStatus || "ALL"
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    pagination?.initialQuery || ""
  );
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (pagination) {
      setStatusFilter(pagination.initialStatus || "ALL");
      setSearchQuery(pagination.initialQuery || "");
    }
  }, [pagination]);

  function navigateWithPagination(next: {
    page?: number;
    status?: string;
    q?: string;
    view?: "CALENDAR" | "LIST";
  }) {
    if (!pagination) return;
    const params = new URLSearchParams();
    const targetPage = next.page ?? 1;
    const targetStatus = next.status ?? statusFilter;
    const targetQ = (next.q ?? searchQuery).trim();
    const targetView = next.view ?? viewMode;

    if (targetPage > 1) params.set("page", String(targetPage));
    if (targetStatus && targetStatus !== "ALL") {
      params.set("status", targetStatus);
    }
    if (targetQ) params.set("q", targetQ);
    if (targetView === "LIST") params.set("view", "LIST");

    const qs = params.toString();
    router.push(qs ? `/admin/reservations?${qs}` : "/admin/reservations");
  }

  // Helper YYYY-MM-DD local sans décalage de fuseau horaire
  function formatLocalYmd(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dayNum = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dayNum}`;
  }

  // Navigation par fenêtre de 14 ou 30 jours dans le planning
  const [windowSize, setWindowSize] = useState<14 | 30>(14);
  const [dayOffset, setDayOffset] = useState<number>(-1);

  const windowDays = useMemo(() => {
    const base = startOfDay(new Date());
    base.setDate(base.getDate() + dayOffset);

    return Array.from({ length: windowSize }, (_, idx) => {
      const d = new Date(base);
      d.setDate(base.getDate() + idx);
      return d;
    });
  }, [dayOffset, windowSize]);

  const filteredReservations = useMemo(() => {
    if (pagination) {
      return reservations;
    }
    return reservations
      .filter((r) => (statusFilter === "ALL" ? true : r.status === statusFilter))
      .filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        const fullName = `${r.user.firstName} ${r.user.lastName}`.toLowerCase();
        const company = (r.user.companyName || "").toLowerCase();
        return (
          r.reference.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          company.includes(q)
        );
      });
  }, [reservations, statusFilter, searchQuery, pagination]);

  // Recherche si une ressource est occupée un jour donné (date J) en UTC sans décalage de fuseau
  function getDayOccupancy(resource: SerializedResource, dayDate: Date) {
    const dayStartUtc = Date.UTC(
      dayDate.getFullYear(),
      dayDate.getMonth(),
      dayDate.getDate()
    );
    const dayEndUtc = Date.UTC(
      dayDate.getFullYear(),
      dayDate.getMonth(),
      dayDate.getDate() + 1
    );

    // 1. Vérifier les blocages de maintenance (même journée ou multi-jours)
    const block = resource.blocks.find((b) => {
      const bStart = new Date(b.startDate).getTime();
      const bEnd = new Date(b.endDate).getTime();
      return bStart < dayEndUtc && bEnd > dayStartUtc;
    });

    if (block) {
      return {
        type: "BLOCK" as const,
        reason: block.reason,
      };
    }

    // 2. Vérifier les réservations actives sur l'intervalle [startDate, endDate)
    for (const res of reservations) {
      if (res.status === "CANCELLED") continue;
      for (const item of res.items) {
        if (item.resourceId !== resource.id) continue;
        const iStart = new Date(item.startDate).getTime();
        const iEnd = new Date(item.endDate).getTime();
        if (iStart < dayEndUtc && iEnd > dayStartUtc) {
          return {
            type: "RESERVATION" as const,
            reservation: res,
          };
        }
      }
    }

    return null;
  }

  const pendingCount = pagination
    ? pagination.pendingCount
    : reservations.filter((r) => r.status === "PENDING").length;
  const confirmedCount = pagination
    ? pagination.confirmedCount
    : reservations.filter(
        (r) => r.status === "CONFIRMED" || r.status === "IN_PROGRESS"
      ).length;
  const totalDossiersCount = pagination
    ? pagination.totalAllCount
    : reservations.length;

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  return (
    <div className="space-y-6">
      {usingFallbackData && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <span className="font-semibold">Mode Aperçu (Données Démonstration) :</span>{" "}
          Vous pouvez explorer le planning, cliquer sur une réservation pour
          ouvrir son dossier détaillé et générer la{" "}
          <strong>Fiche de Sortie Logistique du Matériel</strong>.
        </div>
      )}

      {/* Barre supérieure : sélecteur de vue + compteurs rapides */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode("CALENDAR")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all",
              viewMode === "CALENDAR"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Planning &amp; Occupation (Salle &amp; Chambres)</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("LIST")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all",
              viewMode === "LIST"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
            )}
          >
            <ListFilter className="w-4 h-4" />
            <span>Liste des Dossiers ({totalDossiersCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            {pendingCount} En attente d&apos;acompte
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            {confirmedCount} Confirmée(s) / En cours
          </span>
          <Link
            href="/admin/reservations/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>+ Nouvelle Réservation</span>
          </Link>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 1. VUE CALENDRIER / PLANNING GANTT DES ÉVÉNEMENTS & CHAMBRES */}
      {/* ================================================================= */}
      {viewMode === "CALENDAR" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/70">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Calendrier d&apos;Occupation — Grande Salle &amp; Suites
              </h2>
              <p className="text-xs text-slate-500">
                Cliquez sur un créneau réservé pour ouvrir le dossier ou sur une
                cellule « Libre » pour créer une réservation pré-remplie.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 mr-1">
                <button
                  type="button"
                  onClick={() => setWindowSize(14)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                    windowSize === 14
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  14 jours
                </button>
                <button
                  type="button"
                  onClick={() => setWindowSize(30)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                    windowSize === 30
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  30 jours (Mois)
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setDayOffset((d) => d - (windowSize === 30 ? 15 : 7))
                }
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                title={
                  windowSize === 30 ? "15 jours précédents" : "7 jours précédents"
                }
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDayOffset(-1)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
              >
                Aujourd&apos;hui
              </button>
              <button
                type="button"
                onClick={() =>
                  setDayOffset((d) => d + (windowSize === 30 ? 15 : 7))
                }
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                title={
                  windowSize === 30 ? "15 jours suivants" : "7 jours suivants"
                }
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Grille Gantt 14 / 30 jours */}
          <div className="overflow-x-auto">
            <table
              className={cn(
                "w-full border-collapse",
                windowSize === 30 ? "min-w-[1860px]" : "min-w-[980px]"
              )}
            >
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="py-3 px-4 text-left text-xs font-bold uppercase tracking-wider text-slate-500 w-64 sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                    Espace / Hébergement
                  </th>
                  {windowDays.map((day) => {
                    const isToday =
                      startOfDay(day).getTime() ===
                      startOfDay(new Date()).getTime();
                    const dow = day.getDay();
                    const isWeekend = dow === 5 || dow === 6 || dow === 0;
                    return (
                      <th
                        key={day.toISOString()}
                        className={cn(
                          "py-2.5 px-1.5 text-center border-r border-slate-200/80 min-w-[56px]",
                          isToday
                            ? "bg-amber-50/90"
                            : isWeekend
                            ? "bg-amber-50/40"
                            : ""
                        )}
                      >
                        <span className="block text-[10px] font-semibold uppercase text-slate-400">
                          {day.toLocaleDateString("fr-FR", {
                            weekday: "short",
                          })}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mt-0.5",
                            isToday
                              ? "bg-amber-500 text-slate-950"
                              : "text-slate-800"
                          )}
                        >
                          {day.getDate()}
                        </span>
                        <span className="block text-[9px] text-slate-400">
                          {day.toLocaleDateString("fr-FR", { month: "short" })}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {resources.map((resource) => (
                  <tr key={resource.id} className="hover:bg-slate-50/50">
                    <td className="py-3.5 px-4 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          {resource.type === "VENUE" ? (
                            <Building2 className="w-4 h-4 text-amber-600" />
                          ) : (
                            <BedDouble className="w-4 h-4 text-slate-700" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">
                            {resource.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {resource.type === "VENUE"
                              ? `Salle (${resource.capacity} pl.)`
                              : `Suite (${resource.capacity} pers.)`}
                          </p>
                        </div>
                      </div>
                    </td>

                    {windowDays.map((day) => {
                      const occ = getDayOccupancy(resource, day);

                      if (!occ) {
                        const dateStr = formatLocalYmd(day);
                        return (
                          <td
                            key={day.toISOString()}
                            className="p-1 border-r border-slate-100 text-center"
                          >
                            <Link
                              href={`/admin/reservations/new?resourceId=${encodeURIComponent(
                                resource.id
                              )}&startDate=${dateStr}`}
                              title={`Créer une réservation pour ${resource.name} le ${dateStr}`}
                              className="h-11 rounded-lg bg-slate-50/60 hover:bg-amber-50 border border-dashed border-slate-200/70 hover:border-amber-400 flex items-center justify-center text-[10px] text-slate-300 hover:text-amber-700 font-semibold transition-colors"
                            >
                              Libre
                            </Link>
                          </td>
                        );
                      }

                      if (occ.type === "BLOCK") {
                        return (
                          <td
                            key={day.toISOString()}
                            className="p-1 border-r border-slate-100"
                          >
                            <div
                              title={`Maintenance : ${occ.reason}`}
                              className="h-11 px-1.5 rounded-lg bg-red-100 border border-red-300 text-red-900 flex flex-col items-center justify-center text-[10px] font-bold leading-tight"
                            >
                              <Wrench className="w-3 h-3 mb-0.5 text-red-600" />
                              <span className="truncate max-w-[54px]">
                                Maint.
                              </span>
                            </div>
                          </td>
                        );
                      }

                      const res = occ.reservation;
                      const badge = STATUS_BADGE[res.status];

                      return (
                        <td
                          key={day.toISOString()}
                          className="p-1 border-r border-slate-100"
                        >
                          <Link
                            href={`/admin/reservations/${res.id}`}
                            title={`${res.reference} — ${res.user.firstName} ${res.user.lastName} (${badge.label})`}
                            className={cn(
                              "h-11 px-1.5 rounded-lg border flex flex-col items-center justify-center text-[10px] font-bold transition-transform hover:scale-[1.03] shadow-sm",
                              badge.cellClass
                            )}
                          >
                            <span className="truncate max-w-[58px]">
                              {res.user.lastName}
                            </span>
                            <span className="text-[9px] opacity-85 font-mono truncate max-w-[58px]">
                              {res.reference.slice(-4)}
                            </span>
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Légende du planning */}
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-6 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Légende :</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-500 inline-block" />
              Option / En attente d&apos;acompte (PENDING)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-600 inline-block" />
              Confirmée par acompte (CONFIRMED)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-blue-600 inline-block" />
              Séjour / Événement en cours (IN_PROGRESS)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-red-200 border border-red-400 inline-block" />
              Blocage Maintenance (ResourceBlock)
            </span>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. LISTE & TABLEAU DE PILOTAGE DES RÉSERVATIONS */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Dossiers de Réservation &amp; Événements
            </h2>
            <p className="text-xs text-slate-500">
              Accédez au détail pour enregistrer un acompte (Mobile Money,
              Espèces, Virement) ou éditer la Fiche de Sortie du Matériel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (pagination) {
                    if (searchDebounceRef.current) {
                      clearTimeout(searchDebounceRef.current);
                    }
                    searchDebounceRef.current = setTimeout(() => {
                      navigateWithPagination({ page: 1, q: val });
                    }, 300);
                  }
                }}
                placeholder="Réf. PLZ, client, société..."
                className="pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value;
                setStatusFilter(nextStatus);
                if (pagination) {
                  navigateWithPagination({ page: 1, status: nextStatus });
                }
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Tous les statuts</option>
              <option value="PENDING">PENDING (En attente d&apos;acompte)</option>
              <option value="CONFIRMED">CONFIRMED (Confirmée)</option>
              <option value="IN_PROGRESS">IN_PROGRESS (En cours)</option>
              <option value="COMPLETED">COMPLETED (Terminée)</option>
              <option value="CANCELLED">CANCELLED (Annulée)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-6">Référence</th>
                <th className="py-3.5 px-4">Client / Organisation</th>
                <th className="py-3.5 px-4">Espaces &amp; Période</th>
                <th className="py-3.5 px-4">Logistique</th>
                <th className="py-3.5 px-4">Total &amp; Acompte</th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredReservations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    Aucune réservation ne correspond à vos critères.
                  </td>
                </tr>
              ) : (
                filteredReservations.map((res) => {
                  const statusCfg = STATUS_BADGE[res.status];
                  const StatusIcon = statusCfg.icon;
                  const firstItem = res.items[0];
                  const remaining = Math.max(
                    0,
                    res.totalAmount - res.depositPaid
                  );

                  return (
                    <tr
                      key={res.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-4 px-6">
                        <Link
                          href={`/admin/reservations/${res.id}`}
                          className="font-mono font-bold text-slate-900 hover:text-amber-600"
                        >
                          {res.reference}
                        </Link>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Créée le{" "}
                          {new Date(res.createdAt).toLocaleDateString("fr-FR")}
                        </p>
                      </td>

                      <td className="py-4 px-4">
                        <p className="font-semibold text-slate-900">
                          {res.user.firstName} {res.user.lastName}
                        </p>
                        {res.user.isCompany && res.user.companyName && (
                          <p className="text-xs font-medium text-amber-700">
                            {res.user.companyName}
                          </p>
                        )}
                        <p className="text-xs text-slate-500">
                          {res.user.phone}
                        </p>
                      </td>

                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          {res.items.map((i) => (
                            <span
                              key={i.id}
                              className="inline-block mr-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-xs font-medium"
                            >
                              {i.resourceName}
                            </span>
                          ))}
                          {firstItem && (
                            <p className="text-xs text-slate-500">
                              Du{" "}
                              {new Date(firstItem.startDate).toLocaleDateString(
                                "fr-FR"
                              )}{" "}
                              au{" "}
                              {new Date(firstItem.endDate).toLocaleDateString(
                                "fr-FR"
                              )}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4 text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">
                          {res.equipments.length}
                        </span>{" "}
                        réf. matériel/boissons
                        {res.cautionPaid > 0 && (
                          <p className="text-[11px] text-slate-500">
                            Caution : {formatCurrency(res.cautionPaid)}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        <p className="font-bold text-slate-900">
                          {formatCurrency(res.totalAmount)}
                        </p>
                        <p className="text-xs text-emerald-700 font-medium">
                          Payé : {formatCurrency(res.depositPaid)}
                        </p>
                        {remaining > 0 && (
                          <p className="text-[11px] text-amber-700">
                            Reste : {formatCurrency(remaining)}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border",
                            statusCfg.className
                          )}
                        >
                          <StatusIcon className="w-3.5 h-3.5" />
                          {res.status}
                        </span>
                        {res.status === "PENDING" && res.expiresAt && (
                          <p
                            className={cn(
                              "text-[11px] font-semibold mt-1",
                              isPendingOptionExpired(res.status, res.expiresAt)
                                ? "text-red-600"
                                : "text-amber-700"
                            )}
                          >
                            {isPendingOptionExpired(res.status, res.expiresAt)
                              ? "Option expirée"
                              : `Expire le ${new Date(
                                  res.expiresAt
                                ).toLocaleDateString("fr-FR")}`}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            href={`/admin/reservations/${res.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                          >
                            {res.status === "PENDING" ? (
                              <>
                                <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                                <span>Encaisser Acompte</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                <span>Détail</span>
                              </>
                            )}
                          </Link>

                          <Link
                            href={`/admin/reservations/${res.id}/print`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                            title="Contrat, Fiche de Sortie & Facture (Imprimable / PDF)"
                          >
                            <Printer className="w-3.5 h-3.5 text-slate-600" />
                            <span>Documents PDF</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {pagination && (
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> sur{" "}
              <strong>{pagination.totalPages}</strong> —{" "}
              <strong>{pagination.totalCount}</strong> dossier(s)
              {pagination.totalCount !== pagination.totalAllCount
                ? ` (sur ${pagination.totalAllCount} au total)`
                : ""}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() =>
                  navigateWithPagination({ page: pagination.page - 1 })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold text-slate-700"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Précédent</span>
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() =>
                  navigateWithPagination({ page: pagination.page + 1 })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold text-slate-700"
              >
                <span>Suivant</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
