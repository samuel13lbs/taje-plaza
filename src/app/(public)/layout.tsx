import Link from "next/link";
import {
  Building2,
  Phone,
  Mail,
  MapPin,
  CalendarCheck,
  ShieldCheck,
} from "lucide-react";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Barre de navigation publique */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-sm group-hover:bg-amber-500 group-hover:text-slate-950 transition-colors">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-600 block">
                Réceptions &amp; Suites
              </span>
              <span className="text-xl font-extrabold tracking-tight text-slate-900">
                Complexe PLAZA
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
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
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>Accès ERP</span>
            </Link>

            <Link
              href="/booking"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-bold shadow-sm transition-all"
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Réserver / Devis</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="flex-1">{children}</main>

      {/* Pied de page vitrine */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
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
            </ul>
          </div>

          <div className="space-y-2.5 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Contact &amp; Réservation
            </h3>
            <ul className="space-y-2 text-slate-400">
              <li className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                <span>+225 07 00 00 00 01</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                <span>contact@complexe-plaza.com</span>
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
    </div>
  );
}
