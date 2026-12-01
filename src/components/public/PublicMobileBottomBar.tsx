"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, BedDouble, Search, CalendarCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function PublicMobileBottomBar() {
  const pathname = usePathname();

  // Masqué sur le tunnel /booking qui dispose déjà de sa barre flottante Devis en bas sur mobile
  if (pathname.startsWith("/booking")) {
    return null;
  }

  const isHome = pathname === "/";
  const isSuivi = pathname.startsWith("/suivi");

  return (
    <nav
      aria-label="Navigation mobile rapide"
      className="md:hidden no-print fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-4 gap-1.5">
        <Link
          href="/"
          className={cn(
            "flex flex-col items-center justify-center min-h-[52px] rounded-xl px-1 transition-colors active:scale-95",
            isHome
              ? "bg-slate-900 text-amber-400 font-bold"
              : "text-slate-600 hover:bg-slate-100 font-semibold"
          )}
        >
          <Home className="w-4 h-4 mb-0.5" />
          <span className="text-[11px] leading-tight">Accueil</span>
        </Link>

        <Link
          href="/#hebergements"
          className="flex flex-col items-center justify-center min-h-[52px] rounded-xl px-1 text-slate-600 hover:bg-slate-100 font-semibold transition-colors active:scale-95"
        >
          <BedDouble className="w-4 h-4 mb-0.5" />
          <span className="text-[11px] leading-tight">Suites</span>
        </Link>

        <Link
          href="/suivi"
          className={cn(
            "flex flex-col items-center justify-center min-h-[52px] rounded-xl px-1 transition-colors active:scale-95",
            isSuivi
              ? "bg-slate-900 text-amber-400 font-bold"
              : "text-slate-600 hover:bg-slate-100 font-semibold"
          )}
        >
          <Search className="w-4 h-4 mb-0.5" />
          <span className="text-[11px] leading-tight">Suivi</span>
        </Link>

        <Link
          href="/booking"
          className="flex flex-col items-center justify-center min-h-[52px] rounded-xl px-1 bg-amber-500 text-slate-950 font-extrabold shadow-sm active:bg-amber-600 transition-colors active:scale-95"
        >
          <CalendarCheck className="w-4 h-4 mb-0.5" />
          <span className="text-[11px] leading-tight">Réserver</span>
        </Link>
      </div>
    </nav>
  );
}
