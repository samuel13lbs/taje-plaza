"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Home,
  PackageCheck,
  BedDouble,
  Monitor,
  LogOut,
  WifiOff,
  SunMoon,
} from "lucide-react";
import { AdminSessionPayload } from "@/lib/auth";
import { logoutAdminAction } from "@/app/login/actions";
import { getDefaultHomeForRole, getRoleCapabilities } from "@/lib/rbac";
import { cn } from "@/lib/utils";

interface StaffMobileShellProps {
  session: AdminSessionPayload | null;
  children: React.ReactNode;
}

export function StaffMobileShell({
  session,
  children,
}: StaffMobileShellProps) {
  const pathname = usePathname();
  const caps = getRoleCapabilities(session?.role);
  const erpHomeHref = getDefaultHomeForRole(session?.role);
  const [isOffline, setIsOffline] = useState(false);
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    try {
      const savedContrast = window.localStorage.getItem(
        "plaza_staff_high_contrast"
      );
      if (savedContrast === "1") {
        setHighContrast(true);
      }
    } catch {
      // Ignore
    }

    const syncOnlineState = () => setIsOffline(!window.navigator.onLine);
    syncOnlineState();
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);

    if ("serviceWorker" in window.navigator) {
      window.navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
    };
  }, []);

  function toggleHighContrast() {
    setHighContrast((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "plaza_staff_high_contrast",
          next ? "1" : "0"
        );
      } catch {
        // Ignore
      }
      return next;
    });
  }

  // Masquer la barre de navigation générique sur l'écran de pointage détaillé
  // pour laisser toute la place à la barre collante de validation en 1 clic.
  const isDetailedCheckScreen =
    pathname.startsWith("/staff/inventory-check/") &&
    pathname !== "/staff/inventory-check";

  const navItems = [
    {
      label: "Accueil",
      href: "/staff",
      icon: Home,
      active: pathname === "/staff",
      visible: true,
    },
    {
      label: "Matériel",
      href: "/staff/inventory-check",
      icon: PackageCheck,
      active: pathname.startsWith("/staff/inventory-check"),
      visible: caps.canAccessStaffInventoryCheck,
    },
    {
      label: "Chambres",
      href: "/staff/rooms",
      icon: BedDouble,
      active: pathname.startsWith("/staff/rooms"),
      visible: caps.canAccessStaffRooms,
    },
  ].filter((item) => item.visible);

  return (
    <div
      className={cn(
        "min-h-screen flex justify-center",
        highContrast ? "bg-slate-950" : "bg-slate-200/70"
      )}
    >
      <div
        className={cn(
          "w-full max-w-lg min-h-screen flex flex-col shadow-xl border-x relative",
          highContrast
            ? "bg-white text-slate-950 border-slate-950 contrast-125"
            : "bg-slate-50 border-slate-200"
        )}
      >
        {/* En-tête mobile compact */}
        <header className="sticky top-0 z-30 bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 shadow-sm">
          <Link href="/staff" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400 leading-none">
                PLAZA Terrain • {session?.role || "STAFF"}
              </p>
              <p className="text-sm font-extrabold truncate leading-tight mt-0.5">
                {session?.name || "Personnel Terrain"}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleHighContrast}
              aria-pressed={highContrast}
              title="Basculer le mode contraste fort terrain"
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-colors",
                highContrast
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200"
              )}
            >
              <SunMoon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Contraste</span>
            </button>

            <Link
              href={erpHomeHref}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition-colors"
              title="Passer à l'ERP Bureau autorisé"
            >
              <Monitor className="w-3.5 h-3.5 text-amber-400" />
              <span>ERP</span>
            </Link>

            <form
              action={logoutAdminAction}
              onSubmit={() => {
                if (typeof window !== "undefined" && "caches" in window) {
                  window.caches
                    .keys()
                    .then((keys) =>
                      keys
                        .filter((k) => k.startsWith("plaza-staff-pwa"))
                        .forEach((k) => window.caches.delete(k))
                    )
                    .catch(() => undefined);
                }
              }}
            >
              <button
                type="submit"
                className="inline-flex items-center justify-center p-2 rounded-xl bg-slate-800 hover:bg-red-900/70 text-slate-300 hover:text-white transition-colors"
                title="Se déconnecter"
                aria-label="Se déconnecter"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </form>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-extrabold flex items-center gap-2 border-b border-amber-600">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Mode hors-ligne actif — vos saisies de pointage sont sauvegardées
              localement en attendant le réseau.
            </span>
          </div>
        )}

        {/* Contenu principal mobile */}
        <main
          className={cn(
            "flex-1 px-4 py-4",
            isDetailedCheckScreen ? "pb-44" : "pb-24"
          )}
        >
          {children}
        </main>

        {/* Navigation basse tactile (pouce) adaptée au rôle */}
        {!isDetailedCheckScreen && (
          <nav
            aria-label="Navigation Terrain"
            className={cn(
              "fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 grid gap-2 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]",
              navItems.length === 2 ? "grid-cols-2" : "grid-cols-3"
            )}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-2 rounded-2xl transition-all active:scale-95 min-h-[54px]",
                    item.active
                      ? "bg-slate-900 text-amber-400 font-bold shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 font-semibold"
                  )}
                >
                  <Icon className="w-5 h-5 mb-0.5" />
                  <span className="text-[11px] leading-tight">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
