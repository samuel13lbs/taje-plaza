import Link from "next/link";
import { Building2, Phone, Mail, MapPin } from "lucide-react";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicMobileBottomBar } from "@/components/public/PublicMobileBottomBar";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Barre de navigation publique responsive (desktop + drawer mobile) */}
      <PublicHeader />

      {/* Contenu principal */}
      <main className="flex-1">{children}</main>

      {/* Pied de page vitrine */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800 pb-20 md:pb-0 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 grid grid-cols-1 md:grid-cols-4 gap-8 sm:gap-10">
          <div className="space-y-3 md:col-span-2">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                <Building2 className="w-5 h-5" />
              </div>
              <span className="text-lg font-bold text-white">
                Complexe PLAZA
              </span>
            </div>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed">
              Le lieu de référence pour vos mariages, galas et séjours haut
              standing. Grande salle de réception climatisée, suites meublées
              avec salon et douche privative, location de vaisselle raffinée et
              service de boissons clé en main.
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Nos Prestations
            </h3>
            <ul className="space-y-2 text-slate-400">
              <li>
                <Link href="/booking?mode=EVENT_ONLY" className="hover:text-white">
                  Location Grande Salle de Mariage
                </Link>
              </li>
              <li>
                <Link href="/booking?mode=STAY_ONLY" className="hover:text-white">
                  Séjours Suites (Chambre + Salon + Douche)
                </Link>
              </li>
              <li>
                <Link
                  href="/booking?mode=PACK_COMBINED"
                  className="hover:text-white"
                >
                  Pack Mariage + Hébergement Invités
                </Link>
              </li>
              <li>
                <Link href="/booking" className="hover:text-white">
                  Location Matériel &amp; Cave à Boissons
                </Link>
              </li>
              <li>
                <Link
                  href="/suivi"
                  className="hover:text-amber-400 text-slate-300 font-semibold"
                >
                  Suivi de Dossier &amp; Paiement en Ligne
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Contact &amp; Réservation
            </h3>
            <ul className="space-y-2.5 text-slate-400">
              <li>
                <a
                  href="tel:+2250700000001"
                  className="inline-flex items-center gap-2 hover:text-white transition-colors"
                >
                  <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>+225 07 00 00 00 01</span>
                </a>
              </li>
              <li>
                <a
                  href="mailto:contact@complexe-plaza.com"
                  className="inline-flex items-center gap-2 hover:text-white transition-colors"
                >
                  <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>contact@complexe-plaza.com</span>
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Boulevard Principal, Quartier Résidentiel</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-900 py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} Complexe PLAZA — Tous droits réservés.
        </div>
      </footer>

      {/* Barre d'action fixe tactile pour mobile */}
      <PublicMobileBottomBar />
    </div>
  );
}
