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
  CheckCircle2,
  AlertTriangle,
  Lock,
  ShieldAlert,
  Loader2,
  Sparkles,
  Save,
} from "lucide-react";
import {
  SerializedInventoryItem,
  SerializedReservation,
  SerializedResource,
} from "@/lib/fallback-data";
import {
  checkResourcesAvailability,
  ResourceAvailabilityResult,
} from "@/app/(public)/booking/actions";
import { updateReservationAction } from "@/app/admin/reservations/actions";
import { getRoleCapabilities, StaffRole } from "@/lib/rbac";
import { calculateResourceStayPricing } from "@/lib/pricing";
import { QuantityStepper } from "@/components/shared/QuantityStepper";
import { useAdminToast } from "@/components/admin/AdminToastContext";
import { cn, formatCurrency } from "@/lib/utils";

interface EditReservationFormClientProps {
  reservation: SerializedReservation;
  resources: SerializedResource[];
  inventory: SerializedInventoryItem[];
  userRole: StaffRole;
  usingFallbackData?: boolean;
}

function toYmd(isoOrYmd?: string): string {
  if (!isoOrYmd) return new Date().toISOString().split("T")[0];
  return isoOrYmd.split("T")[0];
}

function isSecurityRejection(msg?: string): boolean {
  if (!msg) return false;
  return msg.startsWith("Accès refusé") || msg.startsWith("Session");
}

export function EditReservationFormClient({
  reservation,
  resources,
  inventory,
  userRole,
  usingFallbackData = false,
}: EditReservationFormClientProps) {
  const router = useRouter();
  const caps = getRoleCapabilities(userRole);
  const { showToast } = useAdminToast();

  const initialStart = toYmd(reservation.items[0]?.startDate);
  const initialEnd = toYmd(reservation.items[0]?.endDate);

  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate] = useState(initialEnd);
  const [durationDays, setDurationDays] = useState<number>(1);
  const [availabilities, setAvailabilities] = useState<
    Record<string, ResourceAvailabilityResult>
  >({});
  const [equipmentAvailability, setEquipmentAvailability] = useState<
    Record<string, number>
  >({});
  const [isCheckingAvail, setIsCheckingAvail] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);

  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>(
    reservation.items.map((i) => i.resourceId)
  );
  const [selectedQuantities, setSelectedQuantities] = useState<
    Record<string, number>
  >(() => {
    const map: Record<string, number> = {};
    for (const eq of reservation.equipments) {
      map[eq.inventoryItemId] = eq.quantity;
    }
    return map;
  });
  const [notes, setNotes] = useState(reservation.notes || "");
  const [customTotalOverride, setCustomTotalOverride] = useState<string>("");
  const [customCautionOverride, setCustomCautionOverride] =
    useState<string>("");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    async function check() {
      setIsCheckingAvail(true);
      setAvailError(null);
      const res = await checkResourcesAvailability(
        startDate,
        endDate,
        reservation.id
      );
      if (!active) return;
      setIsCheckingAvail(false);

      if (!res.success) {
        setAvailError(res.message || "Dates invalides.");
        return;
      }

      setDurationDays(res.durationDays);
      setAvailabilities(res.availabilities);
      setEquipmentAvailability(res.equipmentAvailability || {});
    }
    check();
    return () => {
      active = false;
    };
  }, [startDate, endDate, reservation.id]);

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

  const ownQtyByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const eq of reservation.equipments) {
      map.set(eq.inventoryItemId, eq.quantity);
    }
    return map;
  }, [reservation.equipments]);

  function getMaxAvailableQty(item: SerializedInventoryItem): number {
    if (item.category === "EQUIPMENT") {
      return equipmentAvailability[item.id] ?? item.availableQty;
    }
    const alreadyAllocated =
      reservation.status === "CONFIRMED" ||
      reservation.status === "IN_PROGRESS"
        ? ownQtyByItem.get(item.id) ?? 0
        : 0;
    return item.availableQty + alreadyAllocated;
  }

  function toggleResource(resourceId: string) {
    const avail = availabilities[resourceId];
    if (avail && !avail.isAvailable) return;
    setSelectedResourceIds((prev) =>
      prev.includes(resourceId)
        ? prev.filter((id) => id !== resourceId)
        : [...prev, resourceId]
    );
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
        equipmentTotal += item.unitPrice * qty;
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
    startDate,
    endDate,
    caps.canManagePricing,
    customTotalOverride,
    customCautionOverride,
  ]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (availError) {
      setFeedback({ type: "error", text: availError });
      showToast("error", availError);
      return;
    }

    if (selectedResourceIds.length === 0) {
      const msg = "Veuillez sélectionner au moins une salle ou une chambre.";
      setFeedback({ type: "error", text: msg });
      showToast("error", msg);
      return;
    }

    const selectedInventory = Object.entries(selectedQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([inventoryItemId, quantity]) => ({ inventoryItemId, quantity }));

    startTransition(async () => {
      const result = await updateReservationAction({
        reservationId: reservation.id,
        startDate,
        endDate,
        selectedResourceIds,
        selectedInventory,
        notes,
        customTotalAmount: caps.canManagePricing
          ? financials.parsedTotalOverride
          : null,
        customCautionAmount: caps.canManagePricing
          ? financials.parsedCautionOverride
          : null,
      });

      if (result.success) {
        showToast("success", result.message);
        router.push(`/admin/reservations/${reservation.id}`);
        router.refresh();
        return;
      }

      if (usingFallbackData && !isSecurityRejection(result.message)) {
        const demoMsg = `Modification simulée pour #${reservation.reference} (Mode Démo) — Nouveau total : ${formatCurrency(financials.effectiveTotal)}.`;
        setFeedback({ type: "success", text: demoMsg });
        showToast("success", demoMsg);
        return;
      }

      setFeedback({ type: "error", text: result.message });
      showToast("error", result.message);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {usingFallbackData && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Démo actif :</strong> PostgreSQL hors ligne — la
          validation simule la mise à jour du dossier.
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            "p-4 rounded-2xl border flex items-center gap-2 text-sm font-medium",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Période */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                <span>1. Dates &amp; Durée ({durationDays} j.)</span>
              </h2>
              {isCheckingAvail && (
                <span className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                  Vérification...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date d&apos;arrivée / Début
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date de départ / Fin
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {availError && (
              <p className="text-xs font-semibold text-red-600">{availError}</p>
            )}
          </section>

          {/* 2. Espaces */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-500" />
              <span>2. Salles &amp; Suites Réservées</span>
            </h2>

            {[
              { title: "Grande Salle Événementielle", list: venues, icon: Building2 },
              { title: "Suites & Chambres Équipées", list: rooms, icon: BedDouble },
            ].map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.title} className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {group.title}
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
                            isSelected
                              ? "border-amber-500 bg-amber-50/70 ring-1 ring-amber-400"
                              : isAvailable
                              ? "border-slate-200 hover:border-slate-300 bg-white"
                              : "border-red-200 bg-red-50/40 opacity-60 cursor-not-allowed"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {res.name}
                            </span>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                                isAvailable
                                  ? isSelected
                                    ? "bg-amber-500 text-slate-950"
                                    : "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-700"
                              )}
                            >
                              {isAvailable
                                ? isSelected
                                  ? "Inclus"
                                  : "Libre"
                                : "Occupé"}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-900">
                              {formatCurrency(pricing.totalPrice)} ({durationDays}j)
                            </span>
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
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-amber-500" />
              <span>3. Matériel loué &amp; Consommables</span>
            </h2>

            {[
              {
                title: "Matériel réutilisable (caution 25%)",
                items: equipmentItems,
                icon: UtensilsCrossed,
              },
              {
                title: "Boissons & Consommables (ajustement stock auto)",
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
                              {formatCurrency(item.unitPrice)} • Max : {maxQty}
                            </p>
                          </div>

                          <QuantityStepper
                            compact
                            value={qty}
                            min={0}
                            max={maxQty}
                            onChange={(nextVal) => setItemQuantity(item, nextVal)}
                            itemName={item.name}
                            navGroup="edit-reservation-qty"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 4. Notes */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              Notes internes du dossier
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </section>
        </div>

        {/* Récapitulatif sticky */}
        <div className="lg:sticky lg:top-24 space-y-4">
          <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md space-y-5">
            <div className="border-b border-slate-800 pb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Mise à jour Dossier
              </span>
              <h3 className="text-lg font-extrabold mt-0.5">
                Nouveau Devis #{reservation.reference}
              </h3>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-300">
                <span>Espaces ({selectedResourceIds.length})</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.resourcesTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Matériel</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.equipmentTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Boissons</span>
                <span className="font-semibold text-white">
                  {formatCurrency(financials.consumablesTotal)}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between">
                <span className="font-bold">Nouveau Total</span>
                <span className="text-2xl font-extrabold text-amber-400">
                  {formatCurrency(financials.effectiveTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  Caution recalculée :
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
                  Surcharge Tarifaire (ADMIN)
                </p>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Total personnalisé (laisser vide = auto)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="500"
                    value={customTotalOverride}
                    onChange={(e) => setCustomTotalOverride(e.target.value)}
                    placeholder={String(financials.computedTotal)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-amber-500/40 text-white text-xs font-bold"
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
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-amber-500/40 text-white text-xs font-bold"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 flex items-start gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Montants calculés automatiquement selon le barème officiel.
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
                  <span>Enregistrement...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Enregistrer les modifications</span>
                </>
              )}
            </button>

            <Link
              href={`/admin/reservations/${reservation.id}`}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Annuler</span>
            </Link>
          </div>
        </div>
      </div>
    </form>
  );
}
