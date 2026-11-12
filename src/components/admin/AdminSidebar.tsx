"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  BedDouble,
  Package,
  ClipboardList,
  Receipt,
  Building2,
  ExternalLink,
  ShieldCheck,
  LogOut,
  Smartphone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AdminSessionPayload } from "@/lib/auth";
import { logoutAdminAction } from "@/app/admin/login/actions";

const NAV_ITEMS = [
  {
    label: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    label: "Calendrier",
    href: "/admin/calendar",
    icon: CalendarDays,
    exact: false,
  },
  {
    label: "Hébergements & Salles",
    href: "/admin/resources",
    icon: BedDouble,
    exact: false,
  },
  {
    label: "Inventaire & Boissons",
    href: "/admin/inventory",
    icon: Package,
    exact: false,
  },
  {
    label: "Réservations",
    href: "/admin/reservations",
    icon: ClipboardList,
    exact: false,
  },
  {
    label: "Facturation",
    href: "/admin/billing",
    icon: Receipt,
    exact: false,
  },
];

export function AdminSidebar({
  session,
}: {
  session?: AdminSessionPayload | null;
}) {
  const pathname = usePathname();

  if (pathname === "/admin/login") {
    return null;
  }

  return (
    <aside className="no-print w-72 bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 shrink-0 min-h-screen">
      {/* En-tête de marque */}
      <div className="p-6 border-b border-slate-800 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
          <Building2 className="w-6 h-6" />
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
            ERP Interne
          </span>
          <h1 className="text-lg font-bold tracking-tight text-white leading-tight">
            Complexe PLAZA
          </h1>
        </div>
      </div>

      {/* Menu principal */}
      <div className="px-4 py-5 flex-1 space-y-1">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Pilotage &amp; Opérations
        </p>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all",
                  isActive
                    ? "bg-amber-500 text-slate-950 font-semibold shadow-sm"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                )}
              >
                <Icon
                  className={cn(
                    "w-5 h-5 shrink-0",
                    isActive ? "text-slate-950" : "text-slate-400"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Pied de barre latérale */}
      <div className="p-4 border-t border-slate-800 space-y-2.5">
        <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700/60 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {session?.name || "Administration PLAZA"}
            </p>
            <p className="text-[11px] text-amber-400 font-mono truncate">
              {session?.role || "STAFF"}
            </p>
          </div>
        </div>

        <form action={logoutAdminAction}>
          <button
            type="submit"
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-semibold text-red-300 hover:text-white hover:bg-red-950/60 border border-transparent hover:border-red-800/50 transition-colors"
          >
            <span>Se déconnecter</span>
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </form>

        <Link
          href="/staff"
          className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-semibold text-amber-300 hover:text-white bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-colors"
        >
          <span>Mode Mobile Terrain</span>
          <Smartphone className="w-3.5 h-3.5" />
        </Link>

        <Link
          href="/"
          className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <span>Voir le Site Vitrine</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    </aside>
  );
}
