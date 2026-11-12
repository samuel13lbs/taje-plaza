"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  X,
  ArrowRight,
  Phone,
  Calendar,
  Hash,
  User,
} from "lucide-react";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminToastProvider } from "@/components/admin/AdminToastContext";
import { AdminSessionPayload } from "@/lib/auth";
import { cn } from "@/lib/utils";

export interface SearchableReservationSummary {
  id: string;
  reference: string;
  clientName: string;
  companyName: string | null;
  phone: string;
  status: string;
  startDateLabel: string;
}

const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: "En attente",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
  },
  CONFIRMED: {
    label: "Confirmée",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  IN_PROGRESS: {
    label: "En cours",
    cls: "bg-blue-100 text-blue-800 border-blue-200",
  },
  COMPLETED: {
    label: "Clôturée",
    cls: "bg-slate-200 text-slate-700 border-slate-300",
  },
  CANCELLED: {
    label: "Annulée",
    cls: "bg-red-100 text-red-700 border-red-200",
  },
};

export function AdminShell({
  session,
  searchableReservations = [],
  children,
}: {
  session: AdminSessionPayload | null;
  searchableReservations?: SearchableReservationSummary[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const canSearchReservations =
    session?.role === "ADMIN" || session?.role === "RECEPTIONIST";

  // Raccourci clavier Ctrl + K / Cmd + K & Escape
  useEffect(() => {
    if (!canSearchReservations || pathname === "/admin/login") return;

    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [canSearchReservations, pathname]);

  // Focus automatique du champ de recherche à l'ouverture
  useEffect(() => {
    if (searchOpen) {
      const id = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
      return () => clearTimeout(id);
    }
  }, [searchOpen]);

  const filteredResults = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return searchableReservations.slice(0, 8);
    }
    const cleanPhoneQuery = trimmed.replace(/[\s\-().+]/g, "");

    return searchableReservations
      .filter((r) => {
        const refLower = r.reference.toLowerCase();
        const refWithResAlias = refLower.replace(/^plz-/, "res-");
        const nameLower = r.clientName.toLowerCase();
        const companyLower = (r.companyName || "").toLowerCase();
        const phoneLower = r.phone.toLowerCase();
        const cleanPhone = r.phone.replace(/[\s\-().+]/g, "").toLowerCase();

        return (
          refLower.includes(trimmed) ||
          refWithResAlias.includes(trimmed) ||
          nameLower.includes(trimmed) ||
          companyLower.includes(trimmed) ||
          phoneLower.includes(trimmed) ||
          (cleanPhoneQuery.length > 0 && cleanPhone.includes(cleanPhoneQuery))
        );
      })
      .slice(0, 8);
  }, [query, searchableReservations]);

  function openReservation(id: string) {
    setSearchOpen(false);
    setQuery("");
    router.push(`/admin/reservations/${id}`);
  }

  if (pathname === "/admin/login") {
    return <AdminToastProvider>{children}</AdminToastProvider>;
  }

  return (
    <AdminToastProvider>
      <div className="min-h-screen flex bg-slate-50 text-slate-900">
        <AdminSidebar session={session} />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
            <div className="min-w-0 hidden md:block">
              <p className="text-xs font-medium text-slate-500">
                Back-Office de Gestion Intégrée
              </p>
              <h2 className="text-sm font-semibold text-slate-800 truncate">
                Événementiel • Hébergement • Location Matériel • Cave &amp;
                Boissons
              </h2>
            </div>

            <div className="flex items-center gap-3 flex-1 md:flex-initial justify-end">
              {canSearchReservations && (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-xs text-slate-600 transition-colors w-full sm:w-72 md:w-80 shadow-xs"
                  aria-label="Recherche instantanée de dossier (Ctrl + K)"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">
                      Rechercher client, tél ou RES-...
                    </span>
                  </span>
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-bold text-slate-500 shrink-0">
                    Ctrl+K
                  </kbd>
                </button>
              )}

              {session && (
                <span className="hidden lg:inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200 shrink-0">
                  <span>{session.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold">
                    {session.role}
                  </span>
                </span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Système Opérationnel
              </span>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>

      {/* Modale de recherche instantanée Ctrl + K */}
      {searchOpen && canSearchReservations && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center p-4 sm:pt-20"
          onClick={() => setSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Recherche rapide de réservation"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="p-4 border-b border-slate-200 flex items-center gap-3 bg-slate-50">
              <Search className="w-5 h-5 text-amber-600 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredResults.length > 0) {
                    e.preventDefault();
                    openReservation(filteredResults[0].id);
                  }
                }}
                placeholder="Tapez un nom de client, téléphone (+225...) ou référence (RES-... / PLZ-...)"
                className="flex-1 bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1"
                >
                  Effacer
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Fermer la recherche"
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {filteredResults.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Aucun dossier correspondant à{" "}
                  <strong className="text-slate-800">&laquo; {query} &raquo;</strong>.
                </div>
              ) : (
                filteredResults.map((r) => {
                  const statusCfg = STATUS_BADGE_MAP[r.status] || {
                    label: r.status,
                    cls: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openReservation(r.id)}
                      className="w-full p-4 text-left hover:bg-amber-50/70 transition-colors flex items-center justify-between gap-4 group"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                            <Hash className="w-3 h-3 text-amber-600" />
                            {r.reference}
                          </span>
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold border",
                              statusCfg.cls
                            )}
                          >
                            {statusCfg.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            {r.clientName}
                            {r.companyName ? ` (${r.companyName})` : ""}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {r.phone}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {r.startDateLabel}
                          </span>
                        </div>
                      </div>

                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                {filteredResults.length} dossier(s) affiché(s) sur{" "}
                {searchableReservations.length}
              </span>
              <span>Entrée pour ouvrir • Échap pour fermer</span>
            </div>
          </div>
        </div>
      )}
    </AdminToastProvider>
  );
}
