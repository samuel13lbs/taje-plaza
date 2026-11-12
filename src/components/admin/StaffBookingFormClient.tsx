"use client";

import { useState, useEffect, useMemo, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Building2,
  BedDouble,
  UtensilsCrossed,
  Wine,
  User,
  Users,
  Wand2,
  Plus,
  Minus,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ShieldAlert,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import {
  checkResourcesAvailability,
  ResourceAvailabilityResult,
} from "@/app/(public)/booking/actions";
import { createStaffReservationAction } from "@/app/admin/reservations/actions";
import { getRoleCapabilities, StaffRole } from "@/lib/rbac";
import { calculateResourceStayPricing } from "@/lib/pricing";
import { cn, formatCurrency } from "@/lib/utils";

interface StaffBookingFormClientProps {
  resources: SerializedResource[];
  inventory: SerializedInventoryItem[];
  userRole: StaffRole;
  usingFallbackData?: boolean;
}

function getDefaultDates() {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 2);
  return {
    start: start.toISOString().split("T")[0],
    end: end.toISOString().split("T")[0],
  };
}

function isSecurityRejection(msg?: string): boolean {
  if (!msg) return false;
  return (
    msg.startsWith("Accès refusé") || msg.startsWith("Session expirée")
  );
}

const PACK_KEYWORDS = [
  "chaise",
  "assiette",
  "verre",
  "fourchette",
  "cuill",
  "couteau",
];

export function StaffBookingFormClient({
  resources,
  inventory,
  userRole,
  usingFallbackData = false,
}: StaffBookingFormClientProps) {
  const router = useRouter();
  const caps = getRoleCapabilities(userRole);
  const defaults = getDefaultDates();

  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [durationDays, setDurationDays] = useState<number>(1);
  const [availabilities, setAvailabilities] = useState<
    Record<string, ResourceAvailabilityResult>
  >({});
  const [equipmentAvailability, setEquipmentAvailability] = useState<
    Record<string, number>
  >({});
  const [isCheckingAvail, setIsCheckingAvail] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);

  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);
  const [selectedQuantities, setSelectedQuantities] = useState<
    Record<string, number>
  >({});
  const [guestCount, setGuestCount] = useState<number>(100);

  // Coordonnées client
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [isCompany, setIsCompany] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");

  // Surcharges financières (réservées ADMIN)
  const [customTotalOverride, setCustomTotalOverride] = useState<string>("");
  const [customCautionOverride, setCustomCautionOverride] =
    useState<string>("");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [demoCreatedRef, setDemoCreatedRef] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    async function check() {
      setIsCheckingAvail(true);
      setAvailError(null);
      const res = await checkResourcesAvailability(startDate, endDate);
      if (!active) return;

      setIsCheckingAvail(false);
      if (!res.success) {
        setAvailError(res.message || "Dates invalides.");
        return;
      }

      setDurationDays(res.durationDays);
      setAvailabilities(res.availabilities);
      setEquipmentAvailability(res.equipmentAvailability || {});

      // Retirer automatiquement les ressources indisponibles sur les nouvelles dates
      setSelectedResourceIds((prev) =>
        prev.filter((id) => res.availabilities[id]?.isAvailable !== false)
      );
    }
    check();
    return () => {
      active = false;
    };
  }, [startDate, endDate]);

  const venues = useMemo(
    () => resources.filter((r) => r.type === "VENUE"),
    [resources]
  );
  const rooms = useMemo(
    () => resources.filter((r) => r.type === "ROOM"),
    [resources]
  );
  const equipmentItems = useMemo(
    () => inventory.filter((i) => i.category === "EQUIPMENT"),
    [inventory]
  );
  const consumableItems = useMemo(
    () => inventory.filter((i) => i.category === "CONSUMABLE"),
    [inventory]
  );

  function toggleResource(resourceId: string) {
    const avail = availabilities[resourceId];
    if (avail && !avail.isAvailable) return;
    setSelectedResourceIds((prev) =>
      prev.includes(resourceId)
        ? prev.filter((id) => id !== resourceId)
        : [...prev, resourceId]
    );
  }

  function getMaxAvailableQty(item: SerializedInventoryItem): number {
    if (item.category === "EQUIPMENT") {
      return equipmentAvailability[item.id] ?? item.availableQty;
    }
    return item.availableQty;
  }

  function setItemQuantity(item: SerializedInventoryItem, qty: number) {
    const maxQty = getMaxAvailableQty(item);
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(qty) || 0));
    setSelectedQuantities((prev) => {
      const next = { ...prev };
      if (clamped === 0) {
        delete next[item.id];
      } else {
        next[item.id] = clamped;
      }
      return next;
    });
  }

  function applyGuestPack() {
    const count = Math.max(1, guestCount || 1);
    const next = { ...selectedQuantities };
    let applied = 0;

    for (const item of equipmentItems) {
      const lower = item.name.toLowerCase();
      if (PACK_KEYWORDS.some((kw) => lower.includes(kw))) {
        const maxQty = getMaxAvailableQty(item);
        const qty = Math.min(count, maxQty);
        if (qty > 0) {
          next[item.id] = qty;
          applied++;
        }
      }
    }

    setSelectedQuantities(next);
    setFeedback({
      type: "success",
      text: `Pack table (${count} invités) appliqué sur ${applied} article(s) dans la limite du stock disponible.`,
    });
  }

  const financials = useMemo(() => {
    const resourcesTotal = selectedResourceIds.reduce((sum, id) => {
      const res = resources.find((r) => r.id === id);
      if (!res) return sum;
      return (
        sum +
        calculateResourceStayPricing({
          startDate,
          endDate,
          basePrice: res.basePrice,
          weekendPrice: res.weekendPrice,
        }).totalPrice
      );
    }, 0);

    let equipmentTotal = 0;
    let consumablesTotal = 0;
    let computedCaution = 0;

    for (const [id, qty] of Object.entries(selectedQuantities)) {
      if (!qty || qty <= 0) continue;
      const item = inventory.find((i) => i.id === id);
      if (!item) continue;

      if (item.category === "EQUIPMENT") {
        equipmentTotal += item.unitPrice * qty * durationDays;
        const baseReplacement =
          item.replacementCost && item.replacementCost > 0
            ? item.replacementCost
            : item.unitPrice * 5;
        computedCaution += Math.round(qty * baseReplacement * 0.25);
      } else {
        consumablesTotal += item.unitPrice * qty;
      }
    }

    const computedTotal = resourcesTotal + equipmentTotal + consumablesTotal;

    const parsedTotalOverride =
      caps.canManagePricing && customTotalOverride.trim() !== ""
        ? Number(customTotalOverride)
        : null;
    const parsedCautionOverride =
      caps.canManagePricing && customCautionOverride.trim() !== ""
        ? Number(customCautionOverride)
        : null;

    return {
      resourcesTotal,
      equipmentTotal,
      consumablesTotal,
      computedTotal,
      computedCaution,
      effectiveTotal:
        parsedTotalOverride !== null &&
        !isNaN(parsedTotalOverride) &&
        parsedTotalOverride >= 0
          ? parsedTotalOverride
          : computedTotal,
      effectiveCaution:
        parsedCautionOverride !== null &&
        !isNaN(parsedCautionOverride) &&
        parsedCautionOverride >= 0
          ? parsedCautionOverride
          : computedCaution,
      parsedTotalOverride,
      parsedCautionOverride,
    };
  }, [
    selectedResourceIds,
    selectedQuantities,
    resources,
    inventory,
    durationDays,
    caps.canManagePricing,
    customTotalOverride,
    customCautionOverride,
  ]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (availError) {
      setFeedback({ type: "error", text: availError });
      return;
    }
    if (selectedResourceIds.length === 0) {
      setFeedback({
        type: "error",
        text: "Veuillez sélectionner au moins une salle ou une chambre.",
      });
      return;
    }

    const selectedInventoryList = Object.entries(selectedQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([inventoryItemId, quantity]) => ({ inventoryItemId, quantity }));

    startTransition(async () => {
      const result = await createStaffReservationAction({
        startDate,
        endDate,
        selectedResourceIds,
        selectedInventory: selectedInventoryList,
        client: {
          firstName,
          lastName,
          email,
          phone,
          isCompany,
          companyName: isCompany ? companyName : undefined,
          taxId: isCompany ? taxId : undefined,
          notes: notes || undefined,
        },
        customTotalAmount: caps.canManagePricing
          ? financials.parsedTotalOverride
          : null,
        customCautionAmount: caps.canManagePricing
          ? financials.parsedCautionOverride
          : null,
      });

      if (result.success && result.reservationId) {
        router.push(`/admin/reservations/${result.reservationId}`);
        router.refresh();
        return;
      }

      if (usingFallbackData && !isSecurityRejection(result.message)) {
        const fakeRef = `PLZ-DEMO-${Date.now().toString().slice(-4)}`;
        setDemoCreatedRef(fakeRef);
        setFeedback({
          type: "success",
          text: `Réservation #${fakeRef} simulée avec succès (Mode Démo hors base PostgreSQL) — Montant : ${formatCurrency(financials.effectiveTotal)}.`,
        });
        return;
      }

      setFeedback({ type: "error", text: result.message });
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {usingFallbackData && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Démo actif :</strong> catalogue exemple chargé. La
          validation simulera la création tant que PostgreSQL est hors ligne.
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            "p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          {demoCreatedRef && (
            <Link
              href="/admin/reservations"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shrink-0"
            >
              Retour aux dossiers
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Colonne principale (Dates, Espaces, Matériel, Client) */}
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Période & Disponibilité */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                <span>1. Période de l&apos;événement / séjour</span>
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                {isCheckingAvail ? (
                  <span className="inline-flex items-center gap-1 text-amber-600">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Vérification...
                  </span>
                ) : (
                  `${durationDays} jour(s) / nuit(s)`
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date de début / arrivée *
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date de fin / départ *
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {availError && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 px-3 py-2 rounded-xl border border-red-200">
                {availError}
              </p>
            )}
          </section>

          {/* 2. Salles & Chambres */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-500" />
              <span>2. Salles &amp; Chambres disponibles</span>
            </h2>

            {[
              { title: "Salles de réception", list: venues, icon: Building2 },
              { title: "Chambres & Suites", list: rooms, icon: BedDouble },
            ].map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.title} className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {group.title} ({group.list.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {group.list.map((res) => {
                      const avail = availabilities[res.id];
                      const isAvailable = avail ? avail.isAvailable : true;
                      const isSelected = selectedResourceIds.includes(res.id);
                      const pricing = calculateResourceStayPricing({
                        startDate,
                        endDate,
                        basePrice: res.basePrice,
                        weekendPrice: res.weekendPrice,
                      });

                      return (
                        <button
                          key={res.id}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => toggleResource(res.id)}
                          className={cn(
                            "p-3.5 rounded-xl border text-left transition-all",
                            !isAvailable
                              ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                              : isSelected
                              ? "bg-amber-50 border-amber-500 ring-2 ring-amber-400/50"
                              : "bg-white border-slate-200 hover:border-slate-300"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-slate-900">
                                {res.name}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {res.capacity
                                  ? `Capacité : ${res.capacity} pers.`
                                  : "Hébergement"}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                isAvailable
                                  ? isSelected
                                    ? "bg-amber-500 text-slate-950"
                                    : "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-700"
                              )}
                            >
                              {isAvailable
                                ? isSelected
                                  ? "Sélectionné"
                                  : "Libre"
                                : "Indisponible"}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-bold text-slate-900">
                                {formatCurrency(pricing.totalPrice)} ({durationDays}j)
                              </span>
                              {pricing.hasWeekendRateApplied && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                  Week-end
                                </span>
                              )}
                            </div>
                            {avail?.conflictReason && (
                              <span className="text-[11px] text-red-600 truncate max-w-[160px]">
                                {avail.conflictReason}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 3. Matériel & Boissons */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-amber-500" />
                <span>3. Matériel loué &amp; Consommables (Optionnel)</span>
              </h2>

              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
                <Users className="w-4 h-4 text-amber-700" />
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                  className="w-16 px-2 py-1 rounded-lg border border-amber-300 bg-white text-xs font-bold text-slate-900"
                />
                <button
                  type="button"
                  onClick={applyGuestPack}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Pack invités</span>
                </button>
              </div>
            </div>

            {[
              {
                title: "Matériel réutilisable (avec caution 25%)",
                items: equipmentItems,
                icon: UtensilsCrossed,
              },
              {
                title: "Boissons & Consommables",
                items: consumableItems,
                icon: Wine,
              },
            ].map((section) => {
              const Icon = section.icon;
              return (
                <div key={section.title} className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {section.title}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {section.items.map((item) => {
                      const maxQty = getMaxAvailableQty(item);
                      const qty = selectedQuantities[item.id] || 0;
                      return (
                        <div
                          key={item.id}
                          className={cn(
                            "p-3 rounded-xl border flex items-center justify-between gap-2",
                            qty > 0
                              ? "border-amber-400 bg-amber-50/50"
                              : "border-slate-200 bg-slate-50/40"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatCurrency(item.unitPrice)} • Dispo : {maxQty}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setItemQuantity(item, qty - 10)}
                              disabled={qty === 0}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={maxQty}
                              value={qty}
                              onChange={(e) =>
                                setItemQuantity(item, Number(e.target.value))
                              }
                              className="w-14 px-1.5 py-1 rounded-lg border border-slate-200 bg-white text-center text-xs font-bold text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => setItemQuantity(item, qty + 10)}
                              disabled={qty >= maxQty}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 4. Coordonnées Client */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-amber-500" />
              <span>4. Fiche Client / Organisateur</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Prénom *
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ex: Kouadio"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom *
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Ex: Konan"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="client@exemple.ci"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Téléphone *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+225 07 00 00 00 00"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isCompany}
                onChange={(e) => setIsCompany(e.target.checked)}
                className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
              />
              <span>Client Entreprise / Organisation (facturation B2B)</span>
            </label>

            {isCompany && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Raison sociale
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex: Ivoire Events SARL"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Compte Contribuable / RCCM
                  </label>
                  <input
                    type="text"
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder="CI-ABJ-..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Instructions / Notes internes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Disposition des tables, heure d'arrivée souhaitée..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </section>
        </div>

        {/* Colonne récapitulative droite (Chiffrage & RBAC Tarifs) */}
        <div className="space-y-4">
          <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl space-y-4 sticky top-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Devis Back-Office
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[11px] font-bold text-slate-300">
                {selectedResourceIds.length} espace(s)
              </span>
            </div>

            <div className="space-y-2 text-xs border-y border-slate-800 py-4">
              <div className="flex justify-between text-slate-300">
                <span>Salles &amp; Chambres ({durationDays}j) :</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.resourcesTotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Matériel réutilisable ({durationDays}j) :</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.equipmentTotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Boissons &amp; Consommables :</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.consumablesTotal)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-300 font-semibold">
                  Total Dossier :
                </span>
                <span className="text-2xl font-extrabold text-amber-400">
                  {formatCurrency(financials.effectiveTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  Caution matériel (25%) :
                </span>
                <span className="font-bold text-white">
                  {formatCurrency(financials.effectiveCaution)}
                </span>
              </div>
            </div>

            {caps.canManagePricing ? (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Remise / Ajustement Tarifaire (ADMIN)
                </p>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Total personnalisé (laisser vide = grille)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="500"
                    value={customTotalOverride}
                    onChange={(e) => setCustomTotalOverride(e.target.value)}
                    placeholder={String(financials.computedTotal)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-amber-500/40 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Caution personnalisée (laisser vide = auto)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="500"
                    value={customCautionOverride}
                    onChange={(e) => setCustomCautionOverride(e.target.value)}
                    placeholder={String(financials.computedCaution)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-amber-500/40 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 flex items-start gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Tarifs de base et cautions verrouillés (<strong>Réservé ADMIN</strong>) :
                  les montants sont appliqués strictement selon le barème officiel.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={isPending || selectedResourceIds.length === 0 || !!availError}
              className="w-full py-3.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm shadow-md transition-colors flex items-center justify-center gap-2"
            >
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enregistrement en cours...</span>
                </>
              ) : (
                <span>Créer la Réservation (PENDING)</span>
              )}
            </button>

            <Link
              href="/admin/reservations"
              className="w-full py-2.5 px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Annuler et retourner au planning</span>
            </Link>
          </div>
        </div>
      </div>
    </form>
  );
}
