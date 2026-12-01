"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarCheck,
  ShieldCheck,
  Menu,
  X,
  Phone,
  MessageCircle,
  Search,
  BedDouble,
  UtensilsCrossed,
} from "lucide-react";

export function PublicHeader() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  function closeMenu() {
    setMobileMenuOpen(false);
  }

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-sm group-hover:bg-amber-500 group-hover:text-slate-950 transition-colors shrink-0">
            <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-amber-600 block truncate">
              Réceptions &amp; Suites
            </span>
            <span className="text-base sm:text-xl font-extrabold tracking-tight text-slate-900 block truncate">
              Complexe PLAZA
            </span>
          </div>
        </Link>

        {/* Navigation Desktop */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <Link
            href="/#espace-mariage"
            className="hover:text-slate-900 transition-colors"
          >
            Grande Salle de Mariage
          </Link>
          <Link
            href="/#hebergements"
            className="hover:text-slate-900 transition-colors"
          >
            Suites (Chambre, Salon &amp; Douche)
          </Link>
          <Link
            href="/#services"
            className="hover:text-slate-900 transition-colors"
          >
            Vaisselle &amp; Boissons
          </Link>
          <Link
            href="/suivi"
            className="hover:text-slate-900 transition-colors font-semibold text-amber-700"
          >
            Suivi Dossier
          </Link>
        </nav>

        {/* Actions droite Desktop + Bouton Hamburger Mobile */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            href="/admin"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>Accès ERP</span>
          </Link>

          <Link
            href="/booking"
            className="hidden sm:inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold shadow-sm transition-all"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Réserver / Devis</span>
          </Link>

          <Link
            href="/booking"
            className="sm:hidden inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-amber-500 active:bg-amber-600 text-slate-950 text-xs font-extrabold shadow-sm"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Devis</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-slate-800 active:bg-slate-100 transition-colors"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Menu déroulant Mobile */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3 shadow-lg">
          <nav className="grid grid-cols-1 gap-1.5 text-sm font-semibold text-slate-800">
            <Link
              href="/#espace-mariage"
              onClick={closeMenu}
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 min-h-[44px]"
            >
              <Building2 className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Grande Salle de Mariage</span>
            </Link>
            <Link
              href="/#hebergements"
              onClick={closeMenu}
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 min-h-[44px]"
            >
              <BedDouble className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Suites (Chambre, Salon &amp; Douche)</span>
            </Link>
            <Link
              href="/#services"
              onClick={closeMenu}
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 min-h-[44px]"
            >
              <UtensilsCrossed className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Vaisselle &amp; Boissons</span>
            </Link>
            <Link
              href="/suivi"
              onClick={closeMenu}
              className="flex items-center gap-3 px-3.5 py-3 rounded-xl bg-amber-50/70 text-amber-900 border border-amber-200 min-h-[44px]"
            >
              <Search className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Suivi de Dossier &amp; Paiement en ligne</span>
            </Link>
          </nav>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            <a
              href="tel:+2250700000001"
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-bold"
            >
              <Phone className="w-4 h-4 text-amber-600" />
              <span>Appeler</span>
            </a>
            <a
              href="https://wa.me/2250700000001"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
          </div>

          <Link
            href="/admin"
            onClick={closeMenu}
            className="flex items-center justify-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>Accès Personnel / ERP</span>
          </Link>
        </div>
      )}
    </header>
  );
}
