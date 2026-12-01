import Link from "next/link";
import {
  Sparkles,
  Building2,
  BedDouble,
  UtensilsCrossed,
  Wine,
  Users,
  CheckCircle2,
  ArrowRight,
  CalendarCheck,
  ShieldCheck,
  Tv,
  Bath,
  Sofa,
  Phone,
  Search,
} from "lucide-react";
import prisma from "@/lib/prisma";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import {
  FALLBACK_INVENTORY_ITEMS,
  FALLBACK_RESOURCES,
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import { ResourceImageCarousel } from "@/components/public/ResourceImageCarousel";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PublicHomePage() {
  let resources: SerializedResource[] = [];
  let inventory: SerializedInventoryItem[] = [];

  try {
    const [dbResources, dbInventory] = await Promise.all([
      prisma.resource.findMany({
        orderBy: [{ type: "asc" }, { basePrice: "desc" }],
      }),
      prisma.inventoryItem.findMany({
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
    ]);

    resources = dbResources.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      description: r.description,
      capacity: r.capacity,
      basePrice: Number(r.basePrice),
      weekendPrice: r.weekendPrice ? Number(r.weekendPrice) : null,
      status: r.status,
      images: r.images,
      blocks: [],
    }));

    inventory = dbInventory.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      unitPrice: Number(i.unitPrice),
      replacementCost: i.replacementCost ? Number(i.replacementCost) : null,
      totalQuantity: i.totalQuantity,
      availableQty: i.availableQty,
      minStockAlert: i.minStockAlert,
      updatedAt: i.updatedAt.toISOString(),
      stockMovements: [],
    }));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    resources = FALLBACK_RESOURCES;
    inventory = FALLBACK_INVENTORY_ITEMS;
  }

  const venues = resources.filter((r) => r.type === "VENUE");
  const rooms = resources.filter((r) => r.type === "ROOM");
  const equipmentList = inventory.filter((i) => i.category === "EQUIPMENT");
  const consumablesList = inventory.filter((i) => i.category === "CONSUMABLE");

  return (
    <div className="space-y-14 sm:space-y-20 lg:space-y-24 pb-16 md:pb-24">
      {/* ================================================================= */}
      {/* 1. HERO SECTION */}
      {/* ================================================================= */}
      <section className="relative bg-slate-950 text-white overflow-hidden">
        <div
          className="absolute inset-0 opacity-35 bg-cover bg-center"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1800&q=80')",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/60" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20 lg:py-28">
          <div className="max-w-3xl space-y-5 sm:space-y-6">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Mariages • Célébrations • Suites Hôtelières
            </span>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.15]">
              Célébrez vos plus beaux instants et séjournez dans l&apos;élégance au{" "}
              <span className="text-amber-400">Complexe PLAZA</span>.
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              Une Grande Salle de Mariage prestigieuse de 500 places, des
              appartements-suites équipés (chambre climatisée, salon privé et
              douche moderne), ainsi qu&apos;un service complet de location de
              vaisselle et de boissons en temps réel.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4 pt-2">
              <Link
                href="/booking"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 min-h-[48px] py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm sm:text-base shadow-lg transition-all"
              >
                <CalendarCheck className="w-5 h-5 shrink-0" />
                <span>Composer ma Réservation / Devis</span>
                <ArrowRight className="w-5 h-5 shrink-0" />
              </Link>

              <Link
                href="#hebergements"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 min-h-[48px] py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm sm:text-base backdrop-blur-sm border border-white/15 transition-all"
              >
                <span>Découvrir nos Suites &amp; Espaces</span>
              </Link>
            </div>

            {/* Raccourcis rapides sur mobile (Suivi & Appel) */}
            <div className="sm:hidden grid grid-cols-2 gap-2.5 pt-1">
              <Link
                href="/suivi"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-amber-300"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Suivre un dossier</span>
              </Link>
              <a
                href="tel:+2250700000001"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
              >
                <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Appeler réception</span>
              </a>
            </div>

            {/* Piliers clés */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 pt-6 sm:pt-8 border-t border-white/10">
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-amber-400">
                  500 pl.
                </p>
                <p className="text-[11px] sm:text-xs text-slate-300">
                  Grande Salle de Mariage climatisée
                </p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-amber-400">
                  3 Suites
                </p>
                <p className="text-[11px] sm:text-xs text-slate-300">
                  Chambre, Salon privé &amp; Douche
                </p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-amber-400">
                  100%
                </p>
                <p className="text-[11px] sm:text-xs text-slate-300">
                  Vaisselle, Chaises &amp; Couverts sur place
                </p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-amber-400">
                  Temps Réel
                </p>
                <p className="text-[11px] sm:text-xs text-slate-300">
                  Disponibilité garantie sans surbooking
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Raccourcis ancres défilables au doigt sur mobile */}
      <div className="md:hidden -mt-8 px-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <a
            href="#espace-mariage"
            className="shrink-0 px-3.5 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold text-slate-800"
          >
            Grande Salle
          </a>
          <a
            href="#hebergements"
            className="shrink-0 px-3.5 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold text-slate-800"
          >
            Suites Équipées
          </a>
          <a
            href="#services"
            className="shrink-0 px-3.5 py-2 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-bold text-slate-800"
          >
            Vaisselle &amp; Boissons
          </a>
          <Link
            href="/suivi"
            className="shrink-0 px-3.5 py-2 rounded-full bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900"
          >
            Suivi &amp; Paiement
          </Link>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. L'ESPACE MARIAGE & CÉLÉBRATIONS */}
      {/* ================================================================= */}
      <section
        id="espace-mariage"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-20 sm:scroll-mt-24"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-10">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-600">
              Événementiel &amp; Galas
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
              L&apos;Espace de Mariage &amp; Célébrations
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-2xl">
              Un cadre majestueux pensé pour sublimer vos mariages, réceptions
              privées et événements d&apos;entreprise.
            </p>
          </div>
          <Link
            href="/booking?mode=EVENT_ONLY"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[44px] py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shrink-0"
          >
            <span>Vérifier les dates disponibles</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {venues.map((venue) => (
          <div
            key={venue.id}
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12"
          >
            <ResourceImageCarousel
              images={venue.images}
              alt={venue.name}
              priority
              className="lg:col-span-7 h-60 sm:h-72 lg:h-auto lg:min-h-[360px]"
            >
              <div className="absolute top-3 left-3 sm:top-4 sm:left-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold bg-slate-950/85 text-amber-400 backdrop-blur-sm">
                  <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  Capacité jusqu&apos;à {venue.capacity} convives assis
                </span>
              </div>
            </ResourceImageCarousel>

            <div className="lg:col-span-5 p-5 sm:p-8 lg:p-10 flex flex-col justify-between space-y-5 sm:space-y-6">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3">
                  <span className="inline-flex self-start text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                    Réservation directe en ligne
                  </span>
                  <div className="sm:text-right">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {formatCurrency(venue.basePrice)}
                      <span className="text-xs font-normal text-slate-500">
                        {" "}
                        / jour
                      </span>
                    </span>
                    {venue.weekendPrice !== null && (
                      <span className="block text-[11px] font-semibold text-amber-700">
                        Week-end (Ven–Dim) : {formatCurrency(venue.weekendPrice)}
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {venue.name}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {venue.description}
                </p>

                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs font-medium text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Climatisation industrielle silencieuse</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Loge privée pour les mariés</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Estrade d&apos;honneur &amp; éclairage LED</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Office traiteur &amp; groupe électrogène</span>
                  </li>
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
                <Link
                  href="/booking?mode=EVENT_ONLY"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 min-h-[46px] py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition-colors"
                >
                  <span>Réserver la Salle</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/booking?mode=PACK_COMBINED"
                  className="inline-flex items-center justify-center px-4 min-h-[46px] py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
                >
                  Pack Salle + Suites
                </Link>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* ================================================================= */}
      {/* 3. HÉBERGEMENT : CHAMBRES AVEC SALON & DOUCHE */}
      {/* ================================================================= */}
      <section
        id="hebergements"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-20 sm:scroll-mt-24"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-10">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-600">
              Courts &amp; Moyens Séjours
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
              Appartements &amp; Suites Équipées (Chambre, Salon &amp; Douche)
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-2xl">
              Chaque hébergement du Complexe PLAZA est conçu comme un véritable
              appartement indépendant réunissant une chambre climatisée, un
              salon privé convivial et une salle de douche moderne.
            </p>
          </div>
          <Link
            href="/booking?mode=STAY_ONLY"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[44px] py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shrink-0"
          >
            <span>Réserver un séjour</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {rooms.map((room) => (
            <div
              key={room.id}
              className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow"
            >
              <div>
                <ResourceImageCarousel
                  images={room.images}
                  alt={room.name}
                  className="h-52 sm:h-56"
                >
                  <div className="absolute top-3 left-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-950/80 text-white backdrop-blur-sm">
                      <Users className="w-3.5 h-3.5 text-amber-400" />
                      Jusqu&apos;à {room.capacity} pers.
                    </span>
                  </div>
                </ResourceImageCarousel>

                <div className="p-5 sm:p-6 space-y-3.5 sm:space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {room.name}
                    </h3>
                  </div>

                  {/* Badges d'aménagement : Chambre + Salon + Douche */}
                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200">
                      <BedDouble className="w-3.5 h-3.5 text-amber-600" />
                      Chambre King Size
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-slate-100 text-slate-700">
                      <Sofa className="w-3.5 h-3.5 text-slate-600" />
                      Salon Privé
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-slate-100 text-slate-700">
                      <Bath className="w-3.5 h-3.5 text-slate-600" />
                      Douche Eau Chaude
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold bg-slate-100 text-slate-700">
                      <Tv className="w-3.5 h-3.5 text-slate-600" />
                      Smart TV &amp; Wi-Fi
                    </span>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">
                    {room.description}
                  </p>
                </div>
              </div>

              <div className="p-5 sm:p-6 pt-4 border-t border-slate-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
                    Tarif par nuitée
                  </span>
                  <span className="text-xl font-extrabold text-slate-900">
                    {formatCurrency(room.basePrice)}
                  </span>
                  {room.weekendPrice !== null && (
                    <span className="block text-[11px] font-semibold text-amber-700">
                      Ven–Dim : {formatCurrency(room.weekendPrice)}
                    </span>
                  )}
                </div>

                <Link
                  href={`/booking?mode=STAY_ONLY&resourceId=${room.id}`}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] py-2.5 rounded-xl bg-slate-900 hover:bg-amber-500 hover:text-slate-950 text-white text-xs font-bold transition-colors shrink-0"
                >
                  <span>Sélectionner</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 4. LOCATION DE MATÉRIEL & CAVE À BOISSONS */}
      {/* ================================================================= */}
      <section
        id="services"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-20 sm:scroll-mt-24"
      >
        <div className="bg-slate-900 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 lg:p-12 space-y-8 sm:space-y-10">
          <div className="max-w-3xl space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-amber-400">
              Logistique Intégrée Sans Intermédiaire
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Location de Vaisselle, Mobilier &amp; Boissons Fraîches à la Carte
            </h2>
            <p className="text-slate-300 text-sm leading-relaxed">
              Lors de votre réservation en ligne, composez directement votre
              dotation en chaises, assiettes, verres, couverts et boissons. Nos
              stocks disponibles sont réservés en temps réel pour votre
              événement.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
            {/* Matériel */}
            <div className="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <UtensilsCrossed className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold">
                    Matériel de Réception (Non-Consommable)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Caution transparente calculée automatiquement au devis
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-700/60 text-xs sm:text-sm">
                {equipmentList.slice(0, 6).map((eq) => (
                  <div
                    key={eq.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-200 font-medium min-w-0">
                      {eq.name}
                    </span>
                    <div className="text-right shrink-0">
                      <span className="text-amber-400 font-bold block sm:inline">
                        {formatCurrency(eq.unitPrice)}
                      </span>
                      <span className="text-[11px] sm:text-xs text-slate-400">
                        {" "}
                        / u. ({eq.availableQty} disp.)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Boissons */}
            <div className="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Wine className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold">
                    Cave, Eaux, Sodas &amp; Liqueurs
                  </h3>
                  <p className="text-xs text-slate-400">
                    Approvisionnement direct depuis notre réserve réfrigérée
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-700/60 text-xs sm:text-sm">
                {consumablesList.slice(0, 6).map((cons) => (
                  <div
                    key={cons.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-200 font-medium min-w-0">
                      {cons.name}
                    </span>
                    <div className="text-right shrink-0">
                      <span className="text-amber-400 font-bold block sm:inline">
                        {formatCurrency(cons.unitPrice)}
                      </span>
                      <span className="text-[11px] sm:text-xs text-slate-400">
                        {" "}
                        / u. ({cons.availableQty} en stock)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Devis instantané en 4 étapes • Paiement échelonné possible
                (Mobile Money, Espèces, Virement)
              </span>
            </div>
            <Link
              href="/booking"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 min-h-[48px] py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors shrink-0"
            >
              <span>Démarrer mon Devis &amp; Réservation</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
