"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import Link from "next/link";
import {
  Building2,
  BedDouble,
  Sparkles,
  Calendar,
  UtensilsCrossed,
  Wine,
  FileText,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  ShieldAlert,
  Loader2,
  Users,
  Wand2,
  Heart,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  Wallet,
} from "lucide-react";
import { QuantityStepper } from "@/components/shared/QuantityStepper";
import {
  SerializedInventoryItem,
  SerializedResource,
} from "@/lib/fallback-data";
import {
  BookingMode,
  ResourceAvailabilityResult,
  checkResourcesAvailability,
  submitPublicBooking,
} from "@/app/(public)/booking/actions";
import { calculateResourceStayPricing } from "@/lib/pricing";
import { cn, formatCurrency } from "@/lib/utils";

interface BookingWizardProps {
  resources: SerializedResource[];
  inventory: SerializedInventoryItem[];
  initialMode?: BookingMode;
  hasExplicitMode?: boolean;
  preselectedResourceId?: string;
}

const BOOKING_DRAFT_STORAGE_KEY = "plaza_booking_wizard_draft_v1";
const DEPOSIT_RATE = 0.5;

const STEPS = [
  {
    number: 1,
    title: "Formule & Dates",
    subtitle: "Disponibilité temps réel",
    icon: Calendar,
  },
  {
    number: 2,
    title: "Matériel & Boissons",
    subtitle: "Packs invités & À la carte",
    icon: UtensilsCrossed,
  },
  {
    number: 3,
    title: "Devis & Caution",
    subtitle: "Récapitulatif chiffré",
    icon: FileText,
  },
  {
    number: 4,
    title: "Coordonnées",
    subtitle: "Validation (PENDING)",
    icon: UserCheck,
  },
];

function getDefaultDates() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 7);
  const nextDay = new Date(tomorrow);
  nextDay.setDate(nextDay.getDate() + 2);

  return {
    start: tomorrow.toISOString().split("T")[0],
    end: nextDay.toISOString().split("T")[0],
  };
}

export function BookingWizard({
  resources,
  inventory,
  initialMode = "PACK_COMBINED",
  hasExplicitMode = false,
  preselectedResourceId,
}: BookingWizardProps) {
  const defaults = getDefaultDates();

  // Navigation entre les 4 étapes
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Étape 1 : Type de besoin, dates & ressources sélectionnées
  const [mode, setMode] = useState<BookingMode>(initialMode);
  const [startDate, setStartDate] = useState<string>(defaults.start);
  const [endDate, setEndDate] = useState<string>(defaults.end);
  const [splitRoomDates, setSplitRoomDates] = useState<boolean>(false);
  const [roomStartDate, setRoomStartDate] = useState<string>(defaults.start);
  const [roomEndDate, setRoomEndDate] = useState<string>(defaults.end);
  const [durationDays, setDurationDays] = useState<number>(2);
  const [roomDurationDays, setRoomDurationDays] = useState<number>(2);
  const [availabilities, setAvailabilities] = useState<
    Record<string, ResourceAvailabilityResult>
  >({});
  const [equipmentAvailability, setEquipmentAvailability] = useState<
    Record<string, number>
  >({});
  const [isCheckingAvail, setIsCheckingAvail] = useState<boolean>(false);
  const [availError, setAvailError] = useState<string | null>(null);

  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>(
    preselectedResourceId ? [preselectedResourceId] : []
  );

  // Étape 2 : Calculateur automatique par nombre d'invités & Quantités à la carte
  const [guestCountInput, setGuestCountInput] = useState<number>(150);
  const [packAppliedMessage, setPackAppliedMessage] = useState<string | null>(
    null
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Étape 4 : Coordonnées du client
  const [isCompany, setIsCompany] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");

  // Résultat final de la soumission
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<{
    reference: string;
    totalAmount: number;
    cautionAmount: number;
  } | null>(null);

  const [isSubmitting, startSubmitTransition] = useTransition();
  const [mobileQuoteExpanded, setMobileQuoteExpanded] = useState(false);
  const [draftRestoredNotice, setDraftRestoredNotice] = useState(false);
  const hasHydratedDraft = useRef(false);

  // Restauration sécurisée depuis localStorage après hydratation SSR (zéro mismatch React)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BOOKING_DRAFT_STORAGE_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as Partial<{
          step: 1 | 2 | 3 | 4;
          mode: BookingMode;
          startDate: string;
          endDate: string;
          splitRoomDates: boolean;
          roomStartDate: string;
          roomEndDate: string;
          selectedResourceIds: string[];
          guestCountInput: number;
          quantities: Record<string, number>;
          isCompany: boolean;
          firstName: string;
          lastName: string;
          email: string;
          phone: string;
          companyName: string;
          taxId: string;
          notes: string;
        }>;

        const preselectedResource = preselectedResourceId
          ? resources.find((r) => r.id === preselectedResourceId)
          : undefined;

        let effectiveMode: BookingMode = initialMode;
        if (
          !hasExplicitMode &&
          draft.mode &&
          ["EVENT_ONLY", "STAY_ONLY", "PACK_COMBINED"].includes(draft.mode)
        ) {
          effectiveMode = draft.mode;
        }
        // Si une ressource est pré-sélectionnée dans l'URL, garantit une formule compatible
        if (preselectedResource) {
          if (
            preselectedResource.type === "ROOM" &&
            effectiveMode === "EVENT_ONLY"
          ) {
            effectiveMode = "PACK_COMBINED";
          } else if (
            preselectedResource.type === "VENUE" &&
            effectiveMode === "STAY_ONLY"
          ) {
            effectiveMode = "PACK_COMBINED";
          }
        }
        setMode(effectiveMode);

        if (typeof draft.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(draft.startDate)) {
          setStartDate(draft.startDate);
        }
        if (typeof draft.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(draft.endDate)) {
          setEndDate(draft.endDate);
        }
        if (typeof draft.splitRoomDates === "boolean") {
          setSplitRoomDates(draft.splitRoomDates);
        }
        if (typeof draft.roomStartDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(draft.roomStartDate)) {
          setRoomStartDate(draft.roomStartDate);
        }
        if (typeof draft.roomEndDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(draft.roomEndDate)) {
          setRoomEndDate(draft.roomEndDate);
        }
        if (Array.isArray(draft.selectedResourceIds)) {
          const merged = preselectedResourceId
            ? hasExplicitMode
              ? [preselectedResourceId]
              : Array.from(new Set([preselectedResourceId, ...draft.selectedResourceIds]))
            : draft.selectedResourceIds;
          const compatibleIds = merged.filter((id) => {
            if (typeof id !== "string") return false;
            const r = resources.find((item) => item.id === id);
            if (!r) return false;
            if (effectiveMode === "EVENT_ONLY") return r.type === "VENUE";
            if (effectiveMode === "STAY_ONLY") return r.type === "ROOM";
            return true;
          });
          setSelectedResourceIds(compatibleIds);
        }
        if (typeof draft.guestCountInput === "number" && draft.guestCountInput >= 1) {
          setGuestCountInput(Math.floor(draft.guestCountInput));
        }
        if (draft.quantities && typeof draft.quantities === "object") {
          setQuantities(draft.quantities);
        }
        if (typeof draft.isCompany === "boolean") setIsCompany(draft.isCompany);
        if (typeof draft.firstName === "string") setFirstName(draft.firstName);
        if (typeof draft.lastName === "string") setLastName(draft.lastName);
        if (typeof draft.email === "string") setEmail(draft.email);
        if (typeof draft.phone === "string") setPhone(draft.phone);
        if (typeof draft.companyName === "string") setCompanyName(draft.companyName);
        if (typeof draft.taxId === "string") setTaxId(draft.taxId);
        if (typeof draft.notes === "string") setNotes(draft.notes);
        if (hasExplicitMode || preselectedResourceId) {
          setStep(1);
        } else if (draft.step && [1, 2, 3, 4].includes(draft.step)) {
          setStep(draft.step);
        }
        setDraftRestoredNotice(true);
      }
    } catch {
      // Ignore un brouillon corrompu en localStorage
    } finally {
      hasHydratedDraft.current = true;
    }
  }, [hasExplicitMode, initialMode, preselectedResourceId, resources]);

  // Sauvegarde automatique continue dans localStorage
  useEffect(() => {
    if (!hasHydratedDraft.current || confirmedBooking) return;
    try {
      const payload = {
        step,
        mode,
        startDate,
        endDate,
        splitRoomDates,
        roomStartDate,
        roomEndDate,
        selectedResourceIds,
        guestCountInput,
        quantities,
        isCompany,
        firstName,
        lastName,
        email,
        phone,
        companyName,
        taxId,
        notes,
      };
      window.localStorage.setItem(BOOKING_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Quota ou mode privé
    }
  }, [
    step,
    mode,
    startDate,
    endDate,
    splitRoomDates,
    roomStartDate,
    roomEndDate,
    selectedResourceIds,
    guestCountInput,
    quantities,
    isCompany,
    firstName,
    lastName,
    email,
    phone,
    companyName,
    taxId,
    notes,
    confirmedBooking,
  ]);

  function handleResetSimulation() {
    try {
      window.localStorage.removeItem(BOOKING_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    const freshDates = getDefaultDates();
    setStep(1);
    setMode(initialMode);
    setStartDate(freshDates.start);
    setEndDate(freshDates.end);
    setSplitRoomDates(false);
    setRoomStartDate(freshDates.start);
    setRoomEndDate(freshDates.end);
    setSelectedResourceIds(preselectedResourceId ? [preselectedResourceId] : []);
    setGuestCountInput(150);
    setPackAppliedMessage(null);
    setQuantities({});
    setIsCompany(false);
    setFirstName("");
    setLastName("");
    setEmail("");
    setPhone("");
    setCompanyName("");
    setTaxId("");
    setNotes("");
    setSubmitError(null);
    setDraftRestoredNotice(false);
    setMobileQuoteExpanded(false);
  }

  // Vérification automatique des disponibilités dès que startDate / endDate ou dates Suites changent
  useEffect(() => {
    let active = true;
    const useSplitRooms = mode === "PACK_COMBINED" && splitRoomDates;
    async function runCheck() {
      setIsCheckingAvail(true);
      setAvailError(null);
      const res = await checkResourcesAvailability(
        startDate,
        endDate,
        undefined,
        useSplitRooms ? roomStartDate : undefined,
        useSplitRooms ? roomEndDate : undefined
      );
      if (!active) return;
      setIsCheckingAvail(false);

      if (!res.success) {
        setAvailError(res.message || "Dates invalides.");
        return;
      }

      setDurationDays(res.durationDays);
      setRoomDurationDays(res.roomDurationDays ?? res.durationDays);
      setAvailabilities(res.availabilities);
      setEquipmentAvailability(res.equipmentAvailability || {});

      setSelectedResourceIds((prev) =>
        prev.filter((id) => res.availabilities[id]?.isAvailable !== false)
      );

      // Réajuste les quantités déjà saisies si la disponibilité sur la nouvelle période est inférieure
      if (res.equipmentAvailability) {
        setQuantities((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const [itemId, qty] of Object.entries(next)) {
            const maxOnPeriod = res.equipmentAvailability[itemId];
            if (typeof maxOnPeriod === "number" && qty > maxOnPeriod) {
              next[itemId] = Math.max(0, maxOnPeriod);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    }
    runCheck();
    return () => {
      active = false;
    };
  }, [startDate, endDate, mode, splitRoomDates, roomStartDate, roomEndDate]);

  // Filtrage des ressources selon la formule choisie à l'Étape 1
  const visibleResources = resources.filter((res) => {
    if (mode === "EVENT_ONLY") return res.type === "VENUE";
    if (mode === "STAY_ONLY") return res.type === "ROOM";
    return true;
  });

  function handleModeChange(newMode: BookingMode) {
    setMode(newMode);
    if (newMode !== "PACK_COMBINED") {
      setSplitRoomDates(false);
    }
    setSelectedResourceIds((prev) =>
      prev.filter((id) => {
        const r = resources.find((item) => item.id === id);
        if (!r) return false;
        if (newMode === "EVENT_ONLY") return r.type === "VENUE";
        if (newMode === "STAY_ONLY") return r.type === "ROOM";
        return true;
      })
    );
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

  function getEffectiveAvailableQty(item: SerializedInventoryItem): number {
    if (item.category === "EQUIPMENT") {
      return equipmentAvailability[item.id] ?? item.availableQty;
    }
    return item.availableQty;
  }

  function updateItemQuantity(item: SerializedInventoryItem, nextQty: number) {
    const maxAvail = getEffectiveAvailableQty(item);
    const clamped = Math.max(0, Math.min(maxAvail, nextQty));
    setQuantities((prev) => ({
      ...prev,
      [item.id]: clamped,
    }));
  }

  const equipmentCatalog = inventory.filter((i) => i.category === "EQUIPMENT");
  const consumableCatalog = inventory.filter(
    (i) => i.category === "CONSUMABLE"
  );

  // =========================================================================
  // FONCTIONNALITÉ 1A : GÉNÉRATEUR DE PACK TABLE COMPLET PAR NOMBRE D'INVITÉS
  // =========================================================================
  function handleApplyGuestPack() {
    const targetGuests = Math.max(1, Math.floor(Number(guestCountInput) || 0));
    const nextQuantities = { ...quantities };
    const cappedItems: string[] = [];

    // Identifie uniquement chaque équipement de table (chaises, assiettes, verres, fourchettes, cuillères, couteaux)
    for (const item of equipmentCatalog) {
      const lower = item.name.toLowerCase();
      const isTableEquipment =
        lower.includes("chaise") ||
        lower.includes("assiette") ||
        lower.includes("verre") ||
        lower.includes("fourchette") ||
        lower.includes("cuillère") ||
        lower.includes("cuillere") ||
        lower.includes("couteau");

      if (isTableEquipment) {
        const maxAvail = getEffectiveAvailableQty(item);
        const assignedQty = Math.min(targetGuests, maxAvail);
        nextQuantities[item.id] = assignedQty;
        if (assignedQty < targetGuests) {
          cappedItems.push(`${item.name} (max ${maxAvail})`);
        }
      }
    }

    setQuantities(nextQuantities);

    if (cappedItems.length > 0) {
      setPackAppliedMessage(
        `Pack ${targetGuests} invités appliqué ! Certains articles ont été plafonnés au stock disponible : ${cappedItems.join(", ")}.`
      );
    } else {
      setPackAppliedMessage(
        `Pack Table Complet appliqué pour ${targetGuests} invités (Chaises, Assiettes, Verres, Fourchettes, Cuillères et Couteaux pré-remplis à ${targetGuests} unités). Vous pouvez ajuster librement chaque ligne ci-dessous.`
      );
    }
  }

  // =========================================================================
  // FONCTIONNALITÉ 1B : BOUTON "AJOUTER LA CHAMBRE DES MARIÉS"
  // =========================================================================
  const availableRoomsOnDates = resources.filter(
    (r) => r.type === "ROOM" && availabilities[r.id]?.isAvailable !== false
  );

  // Privilégie la Suite Prestige / Diamant ou à défaut la première chambre disponible
  const bridalRoomCandidate =
    availableRoomsOnDates.find(
      (r) =>
        r.name.toLowerCase().includes("prestige") ||
        r.name.toLowerCase().includes("diamant")
    ) ||
    availableRoomsOnDates[0] ||
    null;

  const hasSelectedAnyRoom = selectedResourceIds.some((id) => {
    const res = resources.find((r) => r.id === id);
    return res?.type === "ROOM";
  });

  function handleAddBridalRoom() {
    if (!bridalRoomCandidate) {
      setPackAppliedMessage(
        "Aucune chambre n'est disponible sur ces dates pour la Chambre des Mariés."
      );
      return;
    }

    if (mode === "EVENT_ONLY") {
      setMode("PACK_COMBINED");
    }

    if (!selectedResourceIds.includes(bridalRoomCandidate.id)) {
      setSelectedResourceIds((prev) => [...prev, bridalRoomCandidate.id]);
    }

    setPackAppliedMessage(
      `La Chambre des Mariés (« ${bridalRoomCandidate.name} ») a été ajoutée à votre réservation sur les mêmes dates que l'événement !`
    );
  }

  // Calculs financiers pour l'Étape 3 et la barre latérale
  function getResourceWindow(r: SerializedResource) {
    const useSplitRooms = mode === "PACK_COMBINED" && splitRoomDates;
    if (useSplitRooms && r.type === "ROOM") {
      return {
        start: roomStartDate,
        end: roomEndDate,
        days: roomDurationDays,
      };
    }
    return { start: startDate, end: endDate, days: durationDays };
  }

  function getResourcePricing(r: SerializedResource) {
    const win = getResourceWindow(r);
    return calculateResourceStayPricing({
      startDate: win.start,
      endDate: win.end,
      basePrice: r.basePrice,
      weekendPrice: r.weekendPrice,
    });
  }

  const selectedResources = resources.filter((r) =>
    selectedResourceIds.includes(r.id)
  );
  const resourcesSubtotal = selectedResources.reduce(
    (sum, r) => sum + getResourcePricing(r).totalPrice,
    0
  );

  const selectedEquipmentLines = equipmentCatalog
    .map((item) => ({
      item,
      quantity: quantities[item.id] || 0,
      lineTotal: (quantities[item.id] || 0) * item.unitPrice,
      cautionLine: Math.round(
        (quantities[item.id] || 0) *
          (item.replacementCost || item.unitPrice * 5) *
          0.25
      ),
    }))
    .filter((l) => l.quantity > 0);

  const selectedConsumableLines = consumableCatalog
    .map((item) => ({
      item,
      quantity: quantities[item.id] || 0,
      lineTotal: (quantities[item.id] || 0) * item.unitPrice,
    }))
    .filter((l) => l.quantity > 0);

  const equipmentSubtotal = selectedEquipmentLines.reduce(
    (sum, l) => sum + l.lineTotal,
    0
  );
  const consumablesSubtotal = selectedConsumableLines.reduce(
    (sum, l) => sum + l.lineTotal,
    0
  );
  const automaticCaution = selectedEquipmentLines.reduce(
    (sum, l) => sum + l.cautionLine,
    0
  );

  const equipmentAndBeverageSubtotal = equipmentSubtotal + consumablesSubtotal;
  const grandTotal = resourcesSubtotal + equipmentAndBeverageSubtotal;
  const requiredDepositAmount = Math.round(grandTotal * DEPOSIT_RATE);

  // =========================================================================
  // FONCTIONNALITÉ 2 : DÉTECTION D'INCOHÉRENCE CHAISES VS VAISSELLE (> 20%)
  // =========================================================================
  const selectedChairCount = equipmentCatalog
    .filter((item) => item.name.toLowerCase().includes("chaise"))
    .reduce((sum, item) => sum + (quantities[item.id] || 0), 0);

  const mismatchedTablewareLabels = (() => {
    if (selectedChairCount <= 0) return [] as string[];
    const groups = [
      { keyword: "assiette", label: "assiettes" },
      { keyword: "fourchette", label: "fourchettes" },
      { keyword: "couteau", label: "couteaux" },
      { keyword: "verre", label: "verres" },
    ];
    const alerts: string[] = [];
    for (const g of groups) {
      const matching = equipmentCatalog.filter((item) =>
        item.name.toLowerCase().includes(g.keyword)
      );
      if (matching.length === 0) continue;
      const groupQty = matching.reduce(
        (sum, item) => sum + (quantities[item.id] || 0),
        0
      );
      const groupMaxAvail = matching.reduce(
        (sum, item) => sum + getEffectiveAvailableQty(item),
        0
      );
      const reachableTarget = Math.min(selectedChairCount, groupMaxAvail);
      if (reachableTarget > 0 && groupQty < reachableTarget * 0.8) {
        alerts.push(g.label);
      }
    }
    return alerts;
  })();

  const hasTablewareMismatch = mismatchedTablewareLabels.length > 0;

  function handleAlignTablewareOnChairs() {
    if (selectedChairCount <= 0) return;
    const nextQuantities = { ...quantities };
    const cappedItems: string[] = [];

    for (const item of equipmentCatalog) {
      const lower = item.name.toLowerCase();
      const isTableware =
        lower.includes("assiette") ||
        lower.includes("fourchette") ||
        lower.includes("couteau") ||
        lower.includes("verre") ||
        lower.includes("cuillère") ||
        lower.includes("cuillere");

      if (!isTableware) continue;
      const maxAvail = getEffectiveAvailableQty(item);
      const assigned = Math.min(selectedChairCount, maxAvail);
      nextQuantities[item.id] = assigned;
      if (assigned < selectedChairCount) {
        cappedItems.push(`${item.name} (max ${maxAvail})`);
      }
    }

    setQuantities(nextQuantities);
    setPackAppliedMessage(
      cappedItems.length > 0
        ? `Vaisselle alignée sur ${selectedChairCount} unités (plafonné au stock pour : ${cappedItems.join(", ")}).`
        : `Toute la vaisselle (assiettes, verres, fourchettes, couteaux, cuillères) a été alignée sur ${selectedChairCount} unités.`
    );
  }

  function canProceedFromStep1(): { ok: boolean; reason?: string } {
    if (availError) {
      return { ok: false, reason: availError };
    }
    if (selectedResourceIds.length === 0) {
      return {
        ok: false,
        reason:
          "Veuillez sélectionner au moins une salle ou une suite disponible pour continuer.",
      };
    }
    if (mode === "PACK_COMBINED") {
      const hasVenue = selectedResources.some((r) => r.type === "VENUE");
      const hasRoom = selectedResources.some((r) => r.type === "ROOM");
      if (!hasVenue || !hasRoom) {
        return {
          ok: false,
          reason:
            "Pour le Pack Événement + Chambres, veuillez sélectionner la Grande Salle et au moins une Suite.",
        };
      }
    }
    return { ok: true };
  }

  function handleSubmitBooking(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const selectedInventoryPayload = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([inventoryItemId, quantity]) => ({
        inventoryItemId,
        quantity,
      }));

    startSubmitTransition(async () => {
      const useSplitRooms = mode === "PACK_COMBINED" && splitRoomDates;
      const res = await submitPublicBooking({
        mode,
        startDate,
        endDate,
        splitRoomDates: useSplitRooms,
        roomStartDate: useSplitRooms ? roomStartDate : undefined,
        roomEndDate: useSplitRooms ? roomEndDate : undefined,
        selectedResourceIds,
        selectedInventory: selectedInventoryPayload,
        client: {
          firstName,
          lastName,
          email,
          phone,
          isCompany,
          companyName,
          taxId,
          notes,
        },
      });

      if (res.success && res.reference) {
        try {
          window.localStorage.removeItem(BOOKING_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore
        }
        setConfirmedBooking({
          reference: res.reference,
          totalAmount: res.totalAmount ?? grandTotal,
          cautionAmount: res.cautionAmount ?? automaticCaution,
        });
      } else {
        setSubmitError(res.message);
      }
    });
  }

  if (confirmedBooking) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-8 lg:p-12 text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-900">
            Statut : PENDING (En attente de confirmation d&apos;acompte)
          </span>
          <h2 className="text-3xl font-extrabold text-slate-900">
            Demande de Réservation Enregistrée !
          </h2>
          <p className="text-slate-600 text-sm max-w-xl mx-auto">
            Merci{" "}
            <span className="font-semibold text-slate-900">
              {firstName} {lastName}
            </span>
            . Votre dossier et votre devis ont été transmis à la réception du
            Complexe PLAZA.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
          <div>
            <span className="text-xs text-slate-500 block">
              Référence du dossier
            </span>
            <span className="text-lg font-extrabold text-slate-900 font-mono">
              {confirmedBooking.reference}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">
              Total Prestations
            </span>
            <span className="text-lg font-extrabold text-amber-600">
              {formatCurrency(confirmedBooking.totalAmount)}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">
              Caution Matériel Calculée
            </span>
            <span className="text-lg font-bold text-slate-800">
              {formatCurrency(confirmedBooking.cautionAmount)}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 text-left space-y-1">
          <p className="font-bold">Prochaine étape :</p>
          <p>
            Vous pouvez régler votre acompte en plusieurs fois (Mobile Money,
            Espèces ou Virement bancaire) auprès de notre service facturation en
            mentionnant la référence{" "}
            <strong className="font-mono">{confirmedBooking.reference}</strong>.
          </p>
        </div>

        <div className="pt-4 flex flex-wrap items-center justify-center gap-4">
          <Link
            href={`/suivi?ref=${encodeURIComponent(confirmedBooking.reference)}`}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm transition-colors"
          >
            <Wallet className="w-4 h-4" />
            <span>Suivre mon dossier &amp; Payer l&apos;acompte</span>
          </Link>
          <Link
            href="/"
            className="px-6 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm"
          >
            Retour à l&apos;accueil
          </Link>
          <Link
            href="/admin"
            className="px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm"
          >
            Accès Staff ERP
          </Link>
        </div>
      </div>
    );
  }

  const step1Check = canProceedFromStep1();

  return (
    <div className="space-y-8">
      {/* Barre de progression des 4 étapes */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isCurrent = step === s.number;
            const isDone = step > s.number;

            return (
              <button
                key={s.number}
                type="button"
                disabled={s.number > step && !step1Check.ok}
                onClick={() => {
                  if (s.number === 1 || step1Check.ok) {
                    setStep(s.number as 1 | 2 | 3 | 4);
                  }
                }}
                className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border text-left transition-all",
                  isCurrent
                    ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                    : isDone
                    ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                    : "bg-slate-50 border-slate-200 text-slate-500"
                )}
              >
                <div
                  className={cn(
                    "w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0",
                    isCurrent
                      ? "bg-amber-500 text-slate-950"
                      : isDone
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-600"
                  )}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                    Étape {s.number}
                  </p>
                  <p className="text-sm font-bold truncate">{s.title}</p>
                  <p className="text-[11px] opacity-75 truncate">
                    {s.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corps du tunnel : Contenu de l'étape à gauche + Devis en direct à droite */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* =============================================================== */}
          {/* ÉTAPE 1 : BESOIN, DATES & DISPONIBILITÉ EN TEMPS RÉEL */}
          {/* =============================================================== */}
          {step === 1 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-8">
              <div className="space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                  1. Choisissez votre formule
                </span>
                <h2 className="text-xl font-bold text-slate-900">
                  Quel est votre besoin au Complexe PLAZA ?
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => handleModeChange("EVENT_ONLY")}
                    className={cn(
                      "p-4 rounded-2xl border text-left transition-all space-y-2",
                      mode === "EVENT_ONLY"
                        ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-500/30"
                        : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                    )}
                  >
                    <Building2 className="w-6 h-6 text-amber-600" />
                    <p className="font-bold text-sm text-slate-900">
                      Événement seul
                    </p>
                    <p className="text-xs text-slate-600">
                      Location de la Grande Salle de Mariage &amp; Célébrations
                      (500 places).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleModeChange("STAY_ONLY")}
                    className={cn(
                      "p-4 rounded-2xl border text-left transition-all space-y-2",
                      mode === "STAY_ONLY"
                        ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-500/30"
                        : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                    )}
                  >
                    <BedDouble className="w-6 h-6 text-amber-600" />
                    <p className="font-bold text-sm text-slate-900">
                      Séjour en chambre seul
                    </p>
                    <p className="text-xs text-slate-600">
                      Suites équipées (chambre climatisée, salon privé &amp;
                      douche).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleModeChange("PACK_COMBINED")}
                    className={cn(
                      "p-4 rounded-2xl border text-left transition-all space-y-2",
                      mode === "PACK_COMBINED"
                        ? "border-amber-500 bg-amber-50/60 ring-2 ring-amber-500/30"
                        : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                    )}
                  >
                    <Sparkles className="w-6 h-6 text-amber-600" />
                    <p className="font-bold text-sm text-slate-900">
                      Pack Événement + Chambres
                    </p>
                    <p className="text-xs text-slate-600">
                      Combinez la Grande Salle et nos Suites pour les mariés ou
                      invités.
                    </p>
                  </button>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                      2. Période souhaitée
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">
                      Dates d&apos;arrivée / début et de départ / fin
                    </h3>
                  </div>
                  {isCheckingAvail && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Vérification des disponibilités...
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                      Date de début / Check-in
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                      Date de fin / Check-out
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {availError ? (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{availError}</span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Durée principale calculée :{" "}
                    <strong className="text-slate-900">
                      {durationDays}{" "}
                      {durationDays > 1 ? "jours / nuits" : "jour / nuit"}
                    </strong>{" "}
                    • Contrôle anti-surbooking actif (réservations &amp;
                    maintenances).
                  </p>
                )}

                {mode === "PACK_COMBINED" && (
                  <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-800 font-semibold">
                      <input
                        type="checkbox"
                        checked={splitRoomDates}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSplitRoomDates(checked);
                          if (checked) {
                            setRoomStartDate(startDate);
                            setRoomEndDate(endDate);
                          }
                        }}
                        className="mt-0.5 w-4 h-4 rounded accent-amber-500"
                      />
                      <span>
                        Dissocier les dates des Suites / Chambres (ex: louer la
                        Grande Salle 1 jour, mais héberger les mariés / invités
                        sur un séjour plus long)
                      </span>
                    </label>

                    {splitRoomDates && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-amber-900 mb-1">
                            Arrivée Suites / Chambres
                          </label>
                          <input
                            type="date"
                            value={roomStartDate}
                            onChange={(e) => setRoomStartDate(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-amber-900 mb-1">
                            Départ Suites / Chambres
                          </label>
                          <input
                            type="date"
                            value={roomEndDate}
                            onChange={(e) => setRoomEndDate(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <p className="sm:col-span-2 text-[11px] text-amber-900 font-medium">
                          Séjour hébergement calculé :{" "}
                          <strong>
                            {roomDurationDays}{" "}
                            {roomDurationDays > 1 ? "nuits" : "nuit"}
                          </strong>{" "}
                          (indépendant de la durée événement).
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                      3. Espaces disponibles sur vos dates
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">
                      Sélectionnez vos espaces
                    </h3>
                  </div>

                  {/* Raccourci Chambre des Mariés dès l'étape 1 également */}
                  {bridalRoomCandidate && !hasSelectedAnyRoom && (
                    <button
                      type="button"
                      onClick={handleAddBridalRoom}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold transition-colors"
                    >
                      <Heart className="w-3.5 h-3.5 text-rose-600 fill-rose-600" />
                      <span>+ Ajouter la Chambre des Mariés</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4">
                  {visibleResources.map((res) => {
                    const avail = availabilities[res.id];
                    const isAvailable = avail ? avail.isAvailable : true;
                    const isSelected = selectedResourceIds.includes(res.id);
                    const rWin = getResourceWindow(res);
                    const pricing = getResourcePricing(res);
                    const displayedUnitRate =
                      pricing.hasWeekendRateApplied &&
                      pricing.weekdayCount === 0 &&
                      pricing.weekendPrice !== null
                        ? pricing.weekendPrice
                        : res.basePrice;

                    return (
                      <div
                        key={res.id}
                        onClick={() => isAvailable && toggleResource(res.id)}
                        className={cn(
                          "p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4",
                          !isAvailable
                            ? "bg-slate-100/80 border-slate-200 opacity-65 cursor-not-allowed"
                            : isSelected
                            ? "bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/30 cursor-pointer"
                            : "bg-white border-slate-200 hover:border-slate-300 cursor-pointer"
                        )}
                      >
                        <div className="flex items-start gap-4">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!isAvailable}
                            onChange={() => {}}
                            className="mt-1 w-5 h-5 rounded accent-amber-500"
                          />
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {res.name}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 flex items-center gap-1">
                                <Users className="w-3 h-3" />
                                {res.capacity} pers.
                              </span>
                              {pricing.hasWeekendRateApplied && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                  Tarif Week-end (Ven–Dim)
                                </span>
                              )}
                              {isAvailable ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                  Disponible
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800">
                                  {avail?.conflictReason || "Indisponible"}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 line-clamp-2">
                              {res.description}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-9 sm:pl-0">
                          <span className="text-base font-extrabold text-slate-900 block">
                            {pricing.hasWeekendRateApplied &&
                            pricing.weekdayCount > 0
                              ? formatCurrency(pricing.totalPrice)
                              : `${formatCurrency(displayedUnitRate)} / j.`}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            {pricing.hasWeekendRateApplied &&
                            pricing.weekdayCount > 0
                              ? `${pricing.weekdayCount}j sem. + ${pricing.weekendDayCount}j WE`
                              : `soit ${formatCurrency(pricing.totalPrice)} pour ${rWin.days} j.`}
                          </span>
                          {res.weekendPrice !== null &&
                            !pricing.hasWeekendRateApplied && (
                              <span className="text-[10px] font-semibold text-amber-700 block">
                                Ven–Dim : {formatCurrency(res.weekendPrice)}
                              </span>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                {!step1Check.ok ? (
                  <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{step1Check.reason}</span>
                  </p>
                ) : (
                  <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {selectedResourceIds.length} espace(s) sélectionné(s) —
                      Disponible sur vos dates.
                    </span>
                  </p>
                )}

                <button
                  type="button"
                  disabled={!step1Check.ok}
                  onClick={() => setStep(2)}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-sm transition-all shrink-0"
                >
                  <span>Étape 2 : Matériel &amp; Boissons</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* ÉTAPE 2 : GÉNÉRATEUR DE PACKS PAR INVITÉ + MATÉRIEL & BOISSONS */}
          {/* =============================================================== */}
          {step === 2 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-8">
              {/* ENCADRÉ : CALCULATEUR AUTOMATIQUE PAR NOMBRE D'INVITÉS & CHAMBRE DES MARIÉS */}
              <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white space-y-5 shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-400">
                      <Wand2 className="w-3.5 h-3.5" />
                      Générateur Intelligent de Dotation
                    </span>
                    <h3 className="text-lg font-extrabold text-white">
                      Calculateur automatique par nombre d&apos;invités
                    </h3>
                    <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                      Saisissez votre nombre de convives (ex : 150 invités) pour
                      pré-remplir en 1 clic les quantités de{" "}
                      <strong>
                        chaises, assiettes, verres, fourchettes, cuillères et
                        couteaux
                      </strong>{" "}
                      dans la limite du stock disponible.
                    </p>
                  </div>

                  {/* Bouton "Ajouter la Chambre des Mariés" */}
                  <button
                    type="button"
                    onClick={handleAddBridalRoom}
                    disabled={hasSelectedAnyRoom || !bridalRoomCandidate}
                    className={cn(
                      "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0",
                      hasSelectedAnyRoom
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default"
                        : "bg-rose-500 hover:bg-rose-600 text-white shadow-sm"
                    )}
                  >
                    <Heart className="w-4 h-4 fill-current" />
                    <span>
                      {hasSelectedAnyRoom
                        ? "Chambre des Mariés incluse ✓"
                        : "Ajouter la Chambre des Mariés"}
                    </span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 pt-1">
                  <div className="sm:w-56">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                      Nombre d&apos;invités prévus
                    </label>
                    <div className="relative">
                      <Users className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={guestCountInput}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyGuestPack();
                          }
                        }}
                        onChange={(e) =>
                          setGuestCountInput(
                            Math.max(1, parseInt(e.target.value || "1", 10))
                          )
                        }
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-extrabold text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyGuestPack}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-all shadow-sm"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>
                      Appliquer le pack table complet ({guestCountInput}{" "}
                      invités)
                    </span>
                  </button>

                  {/* Raccourcis rapides 100 / 150 / 250 / 400 invités */}
                  <div className="flex items-center gap-1.5 text-xs">
                    {[100, 150, 250, 400].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGuestCountInput(preset)}
                        className={cn(
                          "px-2.5 py-2 rounded-lg font-bold border transition-colors",
                          guestCountInput === preset
                            ? "bg-white text-slate-950 border-white"
                            : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {packAppliedMessage && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{packAppliedMessage}</span>
                  </div>
                )}
              </div>

              {/* Bannière non-bloquante : détection d'incohérence Chaises vs Couverts/Verres */}
              {hasTablewareMismatch && (
                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm space-y-1">
                      <p className="font-bold text-amber-950">
                        Vous avez sélectionné {selectedChairCount} chaises mais
                        moins de couverts/verres. Voulez-vous aligner toute la
                        vaisselle sur {selectedChairCount} unités ?
                      </p>
                      <p className="text-xs text-amber-800">
                        Écart supérieur à 20% détecté sur :{" "}
                        <span className="font-semibold">
                          {mismatchedTablewareLabels.join(", ")}
                        </span>
                        .
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAlignTablewareOnChairs}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition-colors shrink-0 shadow-sm"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Oui, aligner automatiquement</span>
                  </button>
                </div>
              )}

              {/* 2A. Matériel non-consommable (Ajustable manuellement) */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                      Location à la carte (Ajustable ligne par ligne)
                    </span>
                    <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                      Matériel de Réception (Chaises, Assiettes, Verres &amp;
                      Couverts)
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const reset = { ...quantities };
                      for (const eq of equipmentCatalog) reset[eq.id] = 0;
                      setQuantities(reset);
                      setPackAppliedMessage(null);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Réinitialiser le matériel
                  </button>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden">
                  {equipmentCatalog.map((item) => {
                    const qty = quantities[item.id] || 0;
                    const effectiveAvailable = getEffectiveAvailableQty(item);
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors",
                          qty > 0 ? "bg-amber-50/40" : "bg-white"
                        )}
                      >
                        <div className="space-y-1">
                          <p className="font-bold text-sm text-slate-900">
                            {item.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                            <span className="font-semibold text-slate-800">
                              Location : {formatCurrency(item.unitPrice)} / u.
                            </span>
                            <span>•</span>
                            <span>
                              Dispo sur vos dates :{" "}
                              <strong className="text-emerald-700">
                                {effectiveAvailable}
                              </strong>
                            </span>
                            {item.replacementCost && (
                              <>
                                <span>•</span>
                                <span>
                                  Valeur remplacement :{" "}
                                  {formatCurrency(item.replacementCost)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <QuantityStepper
                          value={qty}
                          min={0}
                          max={effectiveAvailable}
                          onChange={(nextVal) => updateItemQuantity(item, nextVal)}
                          itemName={item.name}
                          navGroup="booking-step2"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2B. Boissons & Liqueurs */}
              <div className="space-y-4 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <Wine className="w-5 h-5 text-amber-600" />
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      Boissons, Eaux Minérales &amp; Liqueurs
                    </h3>
                    <p className="text-xs text-slate-500">
                      Sélectionnez vos rafraîchissements et bouteilles pour
                      l&apos;événement ou votre séjour.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden">
                  {consumableCatalog.map((item) => {
                    const qty = quantities[item.id] || 0;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors",
                          qty > 0 ? "bg-amber-50/40" : "bg-white"
                        )}
                      >
                        <div className="space-y-1">
                          <p className="font-bold text-sm text-slate-900">
                            {item.name}
                          </p>
                          <div className="flex items-center gap-3 text-xs text-slate-500">
                            <span className="font-semibold text-slate-800">
                              Prix unitaire : {formatCurrency(item.unitPrice)}
                            </span>
                            <span>•</span>
                            <span>
                              En stock :{" "}
                              <strong className="text-emerald-700">
                                {item.availableQty}
                              </strong>
                            </span>
                          </div>
                        </div>

                        <QuantityStepper
                          value={qty}
                          min={0}
                          max={item.availableQty}
                          onChange={(nextVal) => updateItemQuantity(item, nextVal)}
                          itemName={item.name}
                          navGroup="booking-step2"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Retour aux dates</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm"
                >
                  <span>Étape 3 : Voir le Devis Détaillé</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* ÉTAPE 3 : RÉCAPITULATIF DÉTAILLÉ DU DEVIS & CAUTION AUTOMATIQUE */}
          {/* =============================================================== */}
          {step === 3 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                  Étape 3 sur 4
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  Récapitulatif détaillé de votre Devis
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Période du{" "}
                  <strong>
                    {new Date(startDate).toLocaleDateString("fr-FR")}
                  </strong>{" "}
                  au{" "}
                  <strong>
                    {new Date(endDate).toLocaleDateString("fr-FR")}
                  </strong>{" "}
                  ({durationDays}{" "}
                  {durationDays > 1 ? "jours/nuits" : "jour/nuit"}).
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  1. Location d&apos;Espaces &amp; Hébergements
                </h3>
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200">
                  {selectedResources.map((r) => {
                    const rWin = getResourceWindow(r);
                    const pricing = getResourcePricing(r);
                    return (
                      <div
                        key={r.id}
                        className="p-4 flex items-center justify-between text-sm"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-900">{r.name}</p>
                            {mode === "PACK_COMBINED" &&
                              splitRoomDates &&
                              r.type === "ROOM" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                                  {new Date(rWin.start).toLocaleDateString("fr-FR")} →{" "}
                                  {new Date(rWin.end).toLocaleDateString("fr-FR")}
                                </span>
                              )}
                            {pricing.hasWeekendRateApplied && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                Tarif Week-end
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {pricing.hasWeekendRateApplied &&
                            pricing.weekendPrice !== null ? (
                              pricing.weekdayCount > 0 ? (
                                <>
                                  {pricing.weekdayCount} j. semaine (
                                  {formatCurrency(r.basePrice)}) +{" "}
                                  {pricing.weekendDayCount} j. week-end (
                                  {formatCurrency(pricing.weekendPrice)})
                                </>
                              ) : (
                                <>
                                  {formatCurrency(pricing.weekendPrice)} ×{" "}
                                  {rWin.days} j. (Ven–Dim)
                                </>
                              )
                            ) : (
                              <>
                                {formatCurrency(r.basePrice)} × {rWin.days} j.
                              </>
                            )}
                          </p>
                        </div>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(pricing.totalPrice)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Matériel Non-Consommable (Vaisselle, Chaises, Couverts)
                </h3>
                {selectedEquipmentLines.length === 0 ? (
                  <p className="text-xs text-slate-500 italic p-3 rounded-xl bg-slate-50 border border-slate-200">
                    Aucun matériel supplémentaire sélectionné.
                  </p>
                ) : (
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200">
                    {selectedEquipmentLines.map(
                      ({ item, quantity, lineTotal }) => (
                        <div
                          key={item.id}
                          className="p-3.5 flex items-center justify-between text-sm"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {quantity} unités ×{" "}
                              {formatCurrency(item.unitPrice)}
                            </p>
                          </div>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(lineTotal)}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  3. Boissons, Eaux &amp; Liqueurs
                </h3>
                {selectedConsumableLines.length === 0 ? (
                  <p className="text-xs text-slate-500 italic p-3 rounded-xl bg-slate-50 border border-slate-200">
                    Aucune boisson sélectionnée.
                  </p>
                ) : (
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200">
                    {selectedConsumableLines.map(
                      ({ item, quantity, lineTotal }) => (
                        <div
                          key={item.id}
                          className="p-3.5 flex items-center justify-between text-sm"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {quantity} unités ×{" "}
                              {formatCurrency(item.unitPrice)}
                            </p>
                          </div>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(lineTotal)}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <ShieldAlert className="w-5 h-5 text-amber-600" />
                    <span>Caution de Garantie Matériel (Calcul Automatique)</span>
                  </div>
                  <span className="text-lg font-extrabold text-amber-900">
                    {formatCurrency(automaticCaution)}
                  </span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Cette caution correspond à 25% de la valeur de remplacement du
                  matériel loué. Elle est intégralement restituée après
                  l&apos;événement, déduction faite uniquement des éventuelles
                  casses ou pertes constatées dans le rapport d&apos;état (
                  <code className="font-mono">DamageReport</code>).
                </p>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Modifier le matériel / boissons</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm"
                >
                  <span>Étape 4 : Mes Coordonnées</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* ÉTAPE 4 : COORDONNÉES CLIENT & VALIDATION (PENDING) */}
          {/* =============================================================== */}
          {step === 4 && (
            <form
              onSubmit={handleSubmitBooking}
              className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6"
            >
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                  Étape finale (4 sur 4)
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  Vos Coordonnées &amp; Validation de la Demande
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Votre réservation sera créée avec le statut{" "}
                  <code className="font-mono font-bold text-slate-700">
                    PENDING
                  </code>{" "}
                  et associée à une facture proforma payable en une ou plusieurs
                  fois.
                </p>
              </div>

              {submitError && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  id="isCompanyToggle"
                  type="checkbox"
                  checked={isCompany}
                  onChange={(e) => setIsCompany(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-500"
                />
                <label
                  htmlFor="isCompanyToggle"
                  className="text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  Je réserve au nom d&apos;une entreprise / société (Facture avec
                  NCC / NIF)
                </label>
              </div>

              {isCompany && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-amber-50/50 border border-amber-200">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                      Raison Sociale (Entreprise) *
                    </label>
                    <input
                      type="text"
                      required={isCompany}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ex: Ivoire Events SARL"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                      N° Contribuable / RCCM (taxId)
                    </label>
                    <input
                      type="text"
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder="Ex: CI-ABJ-2026-B-14589"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Prénom *
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ex: Jean"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Nom *
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ex: Kouassi"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Adresse Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jean.kouassi@exemple.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Téléphone (Mobile Money / WhatsApp) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+225 07 00 00 00 00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Instructions particulières / Configuration souhaitée
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Précisez l'heure d'arrivée, la disposition des tables ou vos besoins spécifiques..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Retour au devis</span>
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-extrabold text-sm shadow-md transition-all"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Création de la réservation...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Valider ma Demande de Réservation</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* ================================================================= */}
        {/* PANNEAU LATÉRAL FLOTTANT (DESKTOP) : SYNTHÈSE EN TEMPS RÉEL */}
        {/* ================================================================= */}
        <aside className="hidden lg:block lg:col-span-4 bg-slate-900 text-white rounded-3xl p-6 space-y-5 sticky top-28">
          <div className="border-b border-slate-800 pb-4 flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                Synthèse en direct
              </span>
              <h3 className="text-lg font-bold mt-0.5">Votre Devis PLAZA</h3>
              <p className="text-xs text-slate-400 mt-1">
                Du {new Date(startDate).toLocaleDateString("fr-FR")} au{" "}
                {new Date(endDate).toLocaleDateString("fr-FR")} ({durationDays}{" "}
                {durationDays > 1 ? "jours" : "jour"})
              </p>
              {mode === "PACK_COMBINED" && splitRoomDates && (
                <p className="text-[11px] text-amber-300 mt-0.5 font-medium">
                  Suites : du{" "}
                  {new Date(roomStartDate).toLocaleDateString("fr-FR")} au{" "}
                  {new Date(roomEndDate).toLocaleDateString("fr-FR")} (
                  {roomDurationDays}{" "}
                  {roomDurationDays > 1 ? "nuits" : "nuit"})
                </p>
              )}
            </div>
            <span className="px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
              {draftRestoredNotice ? "Brouillon restauré" : "Sauvegarde auto"}
            </span>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between text-slate-300">
              <span>Hébergement / Salle ({selectedResources.length})</span>
              <span className="font-semibold text-white">
                {formatCurrency(resourcesSubtotal)}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-slate-300">
                <span>
                  Matériel &amp; Boissons (
                  {selectedEquipmentLines.length + selectedConsumableLines.length}{" "}
                  réf.)
                </span>
                <span className="font-semibold text-white">
                  {formatCurrency(equipmentAndBeverageSubtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pl-2">
                <span>• Matériel : {formatCurrency(equipmentSubtotal)}</span>
                <span>• Boissons : {formatCurrency(consumablesSubtotal)}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
              <span className="font-bold text-base">Total Prestation</span>
              <span className="text-xl font-extrabold text-white">
                {formatCurrency(grandTotal)}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-between text-xs">
              <div>
                <span className="font-extrabold text-amber-300 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  Acompte requis (50%)
                </span>
                <span className="text-slate-300">
                  Pour bloquer fermement vos dates
                </span>
              </div>
              <span className="font-extrabold text-base text-amber-400">
                {formatCurrency(requiredDepositAmount)}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-200 block">
                  Caution Matériel (Restituable)
                </span>
                <span className="text-slate-400">
                  25% de la valeur de remplacement
                </span>
              </div>
              <span className="font-bold text-sm text-white">
                {formatCurrency(automaticCaution)}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={handleResetSimulation}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser ma simulation</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Espace réservé mobile pour éviter le recouvrement par la barre flottante */}
      <div className="h-24 lg:hidden" />

      {/* ================================================================= */}
      {/* BARRE REPLIABLE FLOTTANTE EN BAS (MOBILE) */}
      {/* ================================================================= */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-md text-white border-t border-slate-700 shadow-2xl">
        {mobileQuoteExpanded && (
          <div className="px-4 pt-4 pb-3 border-b border-slate-800 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-amber-400 text-[11px]">
                Détail du Devis En Direct
              </span>
              <button
                type="button"
                onClick={handleResetSimulation}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Réinitialiser ma simulation</span>
              </button>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Hébergement / Salle ({selectedResources.length})</span>
              <span className="font-bold text-white">
                {formatCurrency(resourcesSubtotal)}
              </span>
            </div>
            {mode === "PACK_COMBINED" && splitRoomDates && (
              <div className="text-[11px] text-amber-300 font-medium">
                Suites : du{" "}
                {new Date(roomStartDate).toLocaleDateString("fr-FR")} au{" "}
                {new Date(roomEndDate).toLocaleDateString("fr-FR")} (
                {roomDurationDays} {roomDurationDays > 1 ? "nuits" : "nuit"})
              </div>
            )}
            <div className="flex items-center justify-between text-slate-300">
              <span>Matériel &amp; Boissons</span>
              <span className="font-bold text-white">
                {formatCurrency(equipmentAndBeverageSubtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-amber-300 font-bold">
              <span>Acompte requis (50%)</span>
              <span>{formatCurrency(requiredDepositAmount)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Caution matériel (restituable)</span>
              <span className="font-bold text-white">
                {formatCurrency(automaticCaution)}
              </span>
            </div>
          </div>
        )}

        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileQuoteExpanded((prev) => !prev)}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              {mobileQuoteExpanded ? (
                <ChevronDown className="w-4 h-4 text-amber-400" />
              ) : (
                <ChevronUp className="w-4 h-4 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Devis Total</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                  Acompte {formatCurrency(requiredDepositAmount)}
                </span>
              </div>
              <p className="text-base font-extrabold text-amber-400 truncate">
                {formatCurrency(grandTotal)}{" "}
                <span className="text-[11px] font-medium text-slate-400">
                  • Caution {formatCurrency(automaticCaution)}
                </span>
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileQuoteExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0"
          >
            {mobileQuoteExpanded ? "Réduire" : "Détails"}
          </button>
        </div>
      </div>
    </div>
  );
}
