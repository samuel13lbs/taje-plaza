"use client";

import { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CreditCard,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Building2,
  BedDouble,
  UtensilsCrossed,
  Wine,
  User,
  Phone,
  Mail,
  Receipt,
  ClipboardCheck,
  ShieldAlert,
  Banknote,
  Smartphone,
  Landmark,
  ShieldCheck,
  FileWarning,
  Calculator,
  PlusCircle,
  RotateCcw,
  FileText,
  Trash2,
  Pencil,
  Lock,
  MessageCircle,
  ExternalLink,
} from "lucide-react";
import { ReservationStatus } from "@prisma/client";
import {
  SerializedCautionSettlement,
  SerializedInventoryItem,
  SerializedReservation,
} from "@/lib/fallback-data";
import {
  recordDepositPayment,
  updateReservationStatusAction,
  submitPostEventDamageReport,
  addExpressBeverageAction,
  returnUnopenedBeveragesAction,
  deletePaymentAction,
  adjustReservationCautionAction,
  deleteReservationAction,
  recordSettlementAction,
} from "@/app/admin/reservations/actions";
import { getRoleCapabilities, StaffRole } from "@/lib/rbac";
import { isPendingOptionExpired } from "@/lib/reservation-status";
import { useAdminToast } from "@/components/admin/AdminToastContext";
import {
  buildWhatsAppClosureSummaryMessage,
  buildWhatsAppDepositConfirmationMessage,
  buildWhatsAppQuoteRequestMessage,
  buildWhatsAppUrl,
  formatWhatsAppPhone,
} from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

interface ReservationDetailClientProps {
  reservation: SerializedReservation;
  consumablesCatalog: SerializedInventoryItem[];
  usingFallbackData?: boolean;
  initialPrintView?: boolean;
  userRole?: StaffRole;
}

const PAYMENT_METHOD_LABELS: Record<
  "MOBILE_MONEY" | "CASH" | "BANK_TRANSFER" | "CREDIT_CARD",
  { label: string; icon: typeof Smartphone }
> = {
  MOBILE_MONEY: {
    label: "Mobile Money (Wave, Orange, MTN, Moov)",
    icon: Smartphone,
  },
  CASH: { label: "Espèces (Caisse Réception)", icon: Banknote },
  BANK_TRANSFER: { label: "Virement Bancaire", icon: Landmark },
  CREDIT_CARD: { label: "Carte Bancaire / TPE", icon: CreditCard },
};

interface InspectionRowState {
  brokenQty: number;
  lostQty: number;
  notes: string;
}

export function ReservationDetailClient({
  reservation: initialReservation,
  consumablesCatalog,
  usingFallbackData = false,
  initialPrintView = false,
  userRole = "RECEPTIONIST",
}: ReservationDetailClientProps) {
  const router = useRouter();
  const caps = getRoleCapabilities(userRole);
  const [isEditingCaution, setIsEditingCaution] = useState(false);

  // État local synchronisé avec les retours serveur (et supportant le mode démo sans DB)
  const [reservation, setReservation] =
    useState<SerializedReservation>(initialReservation);
  const [catalog, setCatalog] =
    useState<SerializedInventoryItem[]>(consumablesCatalog);

  useEffect(() => {
    setReservation(initialReservation);
  }, [initialReservation]);

  useEffect(() => {
    setCatalog(consumablesCatalog);
  }, [consumablesCatalog]);

  const [activeTab, setActiveTab] = useState<
    "OVERVIEW" | "LOGISTICS_SHEET" | "POST_EVENT_INSPECTION"
  >(initialPrintView ? "LOGISTICS_SHEET" : "OVERVIEW");

  const remainingBalance = Math.max(
    0,
    reservation.totalAmount - reservation.depositPaid
  );
  const suggestedDeposit =
    remainingBalance > 0
      ? reservation.depositPaid === 0
        ? Math.round(reservation.totalAmount * 0.5)
        : remainingBalance
      : 0;

  const { showToast } = useAdminToast();
  const [paymentAmount, setPaymentAmount] = useState<number>(suggestedDeposit);
  const [feedback, setFeedbackState] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  function setFeedback(
    next: { type: "success" | "error"; text: string } | null
  ) {
    setFeedbackState(next);
    if (next) {
      showToast(next.type, next.text);
    }
  }

  // États pour le Comptoir Express & Retours de boissons
  const [selectedDrinkId, setSelectedDrinkId] = useState<string>(
    consumablesCatalog[0]?.id || ""
  );
  const [expressQty, setExpressQty] = useState<number>(6);
  const [returnQuantities, setReturnQuantities] = useState<
    Record<string, number>
  >({});

  const equipmentLines = reservation.equipments.filter(
    (e) => e.category === "EQUIPMENT"
  );
  const consumableLines = reservation.equipments.filter(
    (e) => e.category === "CONSUMABLE"
  );

  // État local pour la saisie de l'état des lieux post-événement (brokenQty & lostQty par ligne)
  const [inspectionRows, setInspectionRows] = useState<
    Record<string, InspectionRowState>
  >(() => {
    const initial: Record<string, InspectionRowState> = {};
    for (const eq of equipmentLines) {
      initial[eq.inventoryItemId] = {
        brokenQty: 0,
        lostQty: 0,
        notes: "",
      };
    }
    return initial;
  });

  const [damagedRowsOpen, setDamagedRowsOpen] = useState<
    Record<string, boolean>
  >({});
  const [generalInspectionNotes, setGeneralInspectionNotes] = useState("");
  const [validatedSettlement, setValidatedSettlement] = useState<{
    totalDamageAmount: number;
    cautionPaid: number;
    cautionToRefund: number;
    extraBalanceDue: number;
  } | null>(null);

  function toggleDamageRow(inventoryItemId: string, open: boolean) {
    setDamagedRowsOpen((prev) => ({
      ...prev,
      [inventoryItemId]: open,
    }));
    if (!open) {
      setInspectionRows((prev) => ({
        ...prev,
        [inventoryItemId]: { brokenQty: 0, lostQty: 0, notes: "" },
      }));
    }
  }

  function resetAllDamageRowsToIntact() {
    setDamagedRowsOpen({});
    setInspectionRows(() => {
      const clean: Record<string, InspectionRowState> = {};
      for (const eq of equipmentLines) {
        clean[eq.inventoryItemId] = { brokenQty: 0, lostQty: 0, notes: "" };
      }
      return clean;
    });
  }

  const [isPending, startTransition] = useTransition();

  const primaryInvoice = reservation.invoices[0] || null;
  const firstItem = reservation.items[0] || null;

  // Calcul en temps réel des dégâts saisis dans l'onglet "Clôture & État des lieux"
  const liveDamageCalculation = equipmentLines.map((eq) => {
    const row = inspectionRows[eq.inventoryItemId] || {
      brokenQty: 0,
      lostQty: 0,
      notes: "",
    };
    const broken = Math.max(0, row.brokenQty || 0);
    const lost = Math.max(0, row.lostQty || 0);
    const totalIncident = broken + lost;
    const replacementUnit = eq.replacementCost ?? eq.unitPrice * 5;
    const deductedAmount = totalIncident * replacementUnit;
    const intactReturned = Math.max(0, eq.quantity - totalIncident);

    return {
      eq,
      brokenQty: broken,
      lostQty: lost,
      totalIncident,
      intactReturned,
      replacementUnit,
      deductedAmount,
      notes: row.notes,
      hasOverflow: totalIncident > eq.quantity,
    };
  });

  const previouslyDeductedTotal = reservation.damageReports.reduce(
    (sum, dr) => sum + dr.deductedAmount,
    0
  );
  const currentDraftDamageTotal = liveDamageCalculation.reduce(
    (sum, l) => sum + l.deductedAmount,
    0
  );
  const effectiveDamageTotal =
    previouslyDeductedTotal + currentDraftDamageTotal;

  const liveCautionToRefund = Math.max(
    0,
    reservation.cautionPaid - effectiveDamageTotal
  );
  const liveExtraDue = Math.max(
    0,
    effectiveDamageTotal - reservation.cautionPaid
  );
  const hasInvalidRow = liveDamageCalculation.some((l) => l.hasOverflow);

  // =========================================================================
  // BOUTONS D'ACTION RAPIDE WHATSAPP (a: Devis/Acompte, b: Reçu, c: Clôture)
  // =========================================================================
  const whatsappCleanPhone = formatWhatsAppPhone(reservation.user.phone);
  const whatsappBaseCtx = {
    reference: reservation.reference,
    clientName: `${reservation.user.firstName} ${reservation.user.lastName}`,
    companyName: reservation.user.companyName,
    resources: reservation.items.map((item) => ({
      name: item.resourceName,
      price: item.price,
    })),
    startDate: firstItem?.startDate ?? null,
    endDate: firstItem?.endDate ?? null,
    totalAmount: reservation.totalAmount,
    depositPaid: reservation.depositPaid,
    cautionPaid: reservation.cautionPaid,
    equipmentsCount: reservation.equipments.length,
  };

  const closureDamageAmount = validatedSettlement
    ? validatedSettlement.totalDamageAmount
    : reservation.damageReports.length > 0
    ? previouslyDeductedTotal
    : currentDraftDamageTotal;
  const closureCautionToRefund = validatedSettlement
    ? validatedSettlement.cautionToRefund
    : Math.max(0, reservation.cautionPaid - closureDamageAmount);
  const closureExtraDue = validatedSettlement
    ? validatedSettlement.extraBalanceDue
    : Math.max(0, closureDamageAmount - reservation.cautionPaid);
  const closureDamageDetails =
    reservation.damageReports.length > 0
      ? reservation.damageReports.map((dr) => ({
          itemName: dr.itemName,
          brokenQty: dr.brokenQty,
          lostQty: dr.lostQty,
          deductedAmount: dr.deductedAmount,
        }))
      : liveDamageCalculation
          .filter((l) => l.totalIncident > 0)
          .map((l) => ({
            itemName: l.eq.name,
            brokenQty: l.brokenQty,
            lostQty: l.lostQty,
            deductedAmount: l.deductedAmount,
          }));

  const whatsappQuoteUrl = buildWhatsAppUrl(
    reservation.user.phone,
    buildWhatsAppQuoteRequestMessage(whatsappBaseCtx)
  );
  const whatsappDepositUrl = buildWhatsAppUrl(
    reservation.user.phone,
    buildWhatsAppDepositConfirmationMessage(whatsappBaseCtx)
  );
  const whatsappClosureUrl = buildWhatsAppUrl(
    reservation.user.phone,
    buildWhatsAppClosureSummaryMessage({
      ...whatsappBaseCtx,
      totalDamageAmount: closureDamageAmount,
      cautionToRefund: closureCautionToRefund,
      extraBalanceDue: closureExtraDue,
      damageDetails: closureDamageDetails,
    })
  );

  function updateInspectionField(
    inventoryItemId: string,
    field: "brokenQty" | "lostQty" | "notes",
    value: number | string,
    maxQty: number
  ) {
    setInspectionRows((prev) => {
      const current = prev[inventoryItemId] || {
        brokenQty: 0,
        lostQty: 0,
        notes: "",
      };

      if (field === "notes") {
        return {
          ...prev,
          [inventoryItemId]: { ...current, notes: String(value) },
        };
      }

      const numVal = Math.max(0, Math.min(maxQty, Number(value) || 0));
      return {
        ...prev,
        [inventoryItemId]: {
          ...current,
          [field]: numVal,
        },
      };
    });
  }

  function isSecurityRejection(msg?: string): boolean {
    if (!msg) return false;
    return (
      msg.startsWith("Accès refusé") || msg.startsWith("Session expirée")
    );
  }

  function handlePaymentSubmit(formData: FormData) {
    setFeedback(null);
    const amountVal = parseFloat(formData.get("amount") as string) || 0;
    const methodVal =
      (formData.get("paymentMethod") as
        | "MOBILE_MONEY"
        | "CASH"
        | "BANK_TRANSFER"
        | "CREDIT_CARD") || "MOBILE_MONEY";
    const refVal =
      (formData.get("reference") as string)?.trim() ||
      `PAY-${Date.now().toString().slice(-5)}`;

    startTransition(async () => {
      const result = await recordDepositPayment(formData);
      if (result.success) {
        setFeedback({ type: "success", text: result.message });
      } else if (usingFallbackData && !isSecurityRejection(result.message)) {
        // Simulation locale fluide en mode démo sans DB PostgreSQL
        const newDeposit = reservation.depositPaid + amountVal;
        const newStatus =
          reservation.status === "PENDING" ? "CONFIRMED" : reservation.status;
        setReservation((prev) => ({
          ...prev,
          status: newStatus,
          depositPaid: newDeposit,
          invoices: prev.invoices.map((inv, idx) =>
            idx === 0
              ? {
                  ...inv,
                  amountPaid: inv.amountPaid + amountVal,
                  paymentStatus:
                    inv.amountPaid + amountVal >= inv.amountDue
                      ? "PAID"
                      : "PARTIALLY_PAID",
                  payments: [
                    {
                      id: `demo-pay-${Date.now()}`,
                      invoiceId: inv.id,
                      amount: amountVal,
                      paymentMethod: methodVal,
                      reference: refVal,
                      paidAt: new Date().toISOString(),
                    },
                    ...inv.payments,
                  ],
                }
              : inv
          ),
        }));
        setFeedback({
          type: "success",
          text: `Paiement de ${formatCurrency(amountVal)} enregistré (${methodVal}). La réservation est maintenant au statut CONFIRMED.`,
        });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleAdjustCaution(formData: FormData) {
    setFeedback(null);
    const cautionVal = parseFloat(formData.get("cautionPaid") as string);
    if (isNaN(cautionVal) || cautionVal < 0) {
      setFeedback({
        type: "error",
        text: "Le montant de la caution doit être un nombre positif ou nul.",
      });
      return;
    }

    startTransition(async () => {
      const result = await adjustReservationCautionAction(formData);
      if (
        result.success ||
        (usingFallbackData && !isSecurityRejection(result.message))
      ) {
        setReservation((prev) => ({
          ...prev,
          cautionPaid: cautionVal,
        }));
        setIsEditingCaution(false);
        setFeedback({
          type: "success",
          text: result.success
            ? result.message
            : `Caution ajustée à ${formatCurrency(cautionVal)} (Mode Démo).`,
        });
        if (result.success) router.refresh();
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleDeletePayment(paymentId: string, amount: number) {
    if (
      !window.confirm(
        `Supprimer définitivement le versement de ${formatCurrency(amount)} ? Le solde du dossier sera recalculé.`
      )
    ) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await deletePaymentAction(paymentId, reservation.id);
      if (
        result.success ||
        (usingFallbackData && !isSecurityRejection(result.message))
      ) {
        setReservation((prev) => {
          const nextDeposit = Math.max(0, prev.depositPaid - amount);
          return {
            ...prev,
            depositPaid: nextDeposit,
            invoices: prev.invoices.map((inv, idx) => {
              if (idx !== 0) return inv;
              const nextPayments = inv.payments.filter(
                (p) => p.id !== paymentId
              );
              const nextPaid = Math.max(0, inv.amountPaid - amount);
              const nextStatus =
                nextPaid >= inv.amountDue && inv.amountDue > 0
                  ? "PAID"
                  : nextPaid > 0
                  ? "PARTIALLY_PAID"
                  : "UNPAID";
              return {
                ...inv,
                amountPaid: nextPaid,
                paymentStatus: nextStatus,
                payments: nextPayments,
              };
            }),
          };
        });
        setFeedback({
          type: "success",
          text: result.success
            ? result.message
            : `Paiement de ${formatCurrency(amount)} supprimé (Mode Démo).`,
        });
        if (result.success) router.refresh();
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleDeleteReservation() {
    if (
      !window.confirm(
        `Confirmer la suppression définitive du dossier #${reservation.reference} ? Cette opération est irréversible.`
      )
    ) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await deleteReservationAction(reservation.id);
      if (
        result.success ||
        (usingFallbackData && !isSecurityRejection(result.message))
      ) {
        showToast(
          "success",
          `Dossier #${reservation.reference} supprimé définitivement.`
        );
        router.push("/admin/reservations");
        router.refresh();
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleStatusChange(newStatus: ReservationStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateReservationStatusAction(
        reservation.id,
        newStatus
      );
      if (
        result.success ||
        (usingFallbackData && !isSecurityRejection(result.message))
      ) {
        setReservation((prev) => ({ ...prev, status: newStatus }));
        setFeedback({
          type: "success",
          text: `Statut de la réservation #${reservation.reference} passé à ${newStatus}.`,
        });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  // =========================================================================
  // FONCTIONNALITÉ 2A : AJOUT EXPRESS DE BOISSONS PENDANT L'ÉVÉNEMENT
  // =========================================================================
  function handleQuickAddBeverage(drinkId: string, qtyToAdd: number) {
    setFeedback(null);
    const drink = catalog.find((c) => c.id === drinkId);
    if (!drink) return;

    if (qtyToAdd <= 0 || qtyToAdd > drink.availableQty) {
      setFeedback({
        type: "error",
        text: `Quantité invalide ou stock insuffisant (${drink.availableQty} disponibles).`,
      });
      return;
    }

    const fd = new FormData();
    fd.set("reservationId", reservation.id);
    fd.set("inventoryItemId", drinkId);
    fd.set("quantity", String(qtyToAdd));

    startTransition(async () => {
      const res = await addExpressBeverageAction(fd);

      if (
        !res.success &&
        (!usingFallbackData || isSecurityRejection(res.message))
      ) {
        setFeedback({ type: "error", text: res.message });
        return;
      }

      // Mise à jour locale de l'interface (immédiate en mode connecté ou simulation en mode démo)
      const addedCost = drink.unitPrice * qtyToAdd;
      setCatalog((prev) =>
        prev.map((c) =>
          c.id === drinkId
            ? {
                ...c,
                availableQty: Math.max(0, c.availableQty - qtyToAdd),
                totalQuantity: Math.max(0, c.totalQuantity - qtyToAdd),
              }
            : c
        )
      );

      setReservation((prev) => {
        const exists = prev.equipments.find(
          (e) => e.inventoryItemId === drinkId
        );
        const nextEquipments = exists
          ? prev.equipments.map((e) =>
              e.inventoryItemId === drinkId
                ? { ...e, quantity: e.quantity + qtyToAdd }
                : e
            )
          : [
              ...prev.equipments,
              {
                id: `eq-exp-${Date.now()}`,
                inventoryItemId: drink.id,
                name: drink.name,
                category: "CONSUMABLE" as const,
                quantity: qtyToAdd,
                unitPrice: drink.unitPrice,
                replacementCost: null,
              },
            ];

        const nextTotal = prev.totalAmount + addedCost;
        return {
          ...prev,
          totalAmount: nextTotal,
          equipments: nextEquipments,
          invoices: prev.invoices.map((inv, idx) =>
            idx === 0
              ? {
                  ...inv,
                  amountDue: inv.amountDue + addedCost,
                  paymentStatus:
                    inv.amountPaid >= inv.amountDue + addedCost
                      ? "PAID"
                      : inv.amountPaid > 0
                      ? "PARTIALLY_PAID"
                      : "UNPAID",
                }
              : inv
          ),
        };
      });

      setFeedback({
        type: "success",
        text: res.success
          ? res.message
          : `Comptoir Express (Mode Démo) : +${qtyToAdd} × "${drink.name}" ajoutés (+${formatCurrency(addedCost)}). Stock déduit via StockMovement (CONSUMPTION) et facture recalculée.`,
      });
    });
  }

  // =========================================================================
  // FONCTIONNALITÉ 2B : RETOUR DE BOISSONS NON OUVERTES EN FIN D'ÉVÉNEMENT
  // =========================================================================
  function handleReturnUnopenedBeverage(
    inventoryItemId: string,
    maxBilledQty: number
  ) {
    setFeedback(null);
    const qtyToReturn = returnQuantities[inventoryItemId] || 1;

    if (qtyToReturn <= 0 || qtyToReturn > maxBilledQty) {
      setFeedback({
        type: "error",
        text: `Veuillez saisir une quantité retournée comprise entre 1 et ${maxBilledQty}.`,
      });
      return;
    }

    const line = consumableLines.find(
      (l) => l.inventoryItemId === inventoryItemId
    );
    if (!line) return;

    const fd = new FormData();
    fd.set("reservationId", reservation.id);
    fd.set("inventoryItemId", inventoryItemId);
    fd.set("returnedQty", String(qtyToReturn));

    startTransition(async () => {
      const res = await returnUnopenedBeveragesAction(fd);

      if (
        !res.success &&
        (!usingFallbackData || isSecurityRejection(res.message))
      ) {
        setFeedback({ type: "error", text: res.message });
        return;
      }

      const creditAmount = line.unitPrice * qtyToReturn;

      // Réintègre dans le stock local
      setCatalog((prev) =>
        prev.map((c) =>
          c.id === inventoryItemId
            ? {
                ...c,
                availableQty: c.availableQty + qtyToReturn,
                totalQuantity: c.totalQuantity + qtyToReturn,
              }
            : c
        )
      );

      // Met à jour la réservation et la facture
      setReservation((prev) => {
        const nextEquipments = prev.equipments
          .map((e) =>
            e.inventoryItemId === inventoryItemId
              ? { ...e, quantity: e.quantity - qtyToReturn }
              : e
          )
          .filter((e) => e.quantity > 0);

        const nextTotal = Math.max(0, prev.totalAmount - creditAmount);

        return {
          ...prev,
          totalAmount: nextTotal,
          equipments: nextEquipments,
          invoices: prev.invoices.map((inv, idx) =>
            idx === 0
              ? {
                  ...inv,
                  amountDue: Math.max(0, inv.amountDue - creditAmount),
                  paymentStatus:
                    Math.max(0, inv.amountDue - creditAmount) === 0
                      ? inv.amountPaid > 0
                        ? "PAID"
                        : "UNPAID"
                      : inv.amountPaid >= Math.max(0, inv.amountDue - creditAmount)
                      ? "PAID"
                      : inv.amountPaid > 0
                      ? "PARTIALLY_PAID"
                      : "UNPAID",
                }
              : inv
          ),
        };
      });

      setReturnQuantities((prev) => ({ ...prev, [inventoryItemId]: 1 }));

      setFeedback({
        type: "success",
        text: res.success
          ? res.message
          : `Retour enregistré (Mode Démo) : ${qtyToReturn} × "${line.name}" réintégrés dans InventoryItem.availableQty (StockMovement CORRECTION) et -${formatCurrency(creditAmount)} déduits de la facture finale.`,
      });
    });
  }

  const isInspectionAlreadyClosed =
    reservation.status === "COMPLETED" ||
    reservation.damageReports.length > 0 ||
    validatedSettlement !== null;

  function handleDamageReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInspectionAlreadyClosed) {
      setFeedback({
        type: "error",
        text: "Cet événement a déjà été clôturé avec un état des lieux validé.",
      });
      return;
    }

    if (hasInvalidRow) {
      setFeedback({
        type: "error",
        text: "La somme des quantités cassées et perdues ne peut pas dépasser la quantité louée.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await submitPostEventDamageReport({
        reservationId: reservation.id,
        generalNotes: generalInspectionNotes,
        lines: liveDamageCalculation.map((l) => ({
          inventoryItemId: l.eq.inventoryItemId,
          brokenQty: l.brokenQty,
          lostQty: l.lostQty,
          notes: l.notes,
        })),
      });

      if (
        result.success ||
        (usingFallbackData && !isSecurityRejection(result.message))
      ) {
        setReservation((prev) => ({ ...prev, status: "COMPLETED" }));
        setFeedback({
          type: "success",
          text: result.success
            ? result.message
            : "État des lieux validé (Mode Démo) : DamageReport créé, stock déduit et caution calculée.",
        });
        setValidatedSettlement({
          totalDamageAmount:
            result.totalDamageAmount ?? currentDraftDamageTotal,
          cautionPaid: result.cautionPaid ?? reservation.cautionPaid,
          cautionToRefund: result.cautionToRefund ?? liveCautionToRefund,
          extraBalanceDue: result.extraBalanceDue ?? liveExtraDue,
        });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  const isConfirmedOrInProgress =
    reservation.status === "CONFIRMED" || reservation.status === "IN_PROGRESS";

  const settlementsList: SerializedCautionSettlement[] =
    reservation.settlements ?? [];
  const cautionRefundedTotal = settlementsList
    .filter((s) => s.type === "CAUTION_REFUND")
    .reduce((sum, s) => sum + s.amount, 0);
  const paymentRefundedTotal = settlementsList
    .filter((s) => s.type === "PAYMENT_REFUND")
    .reduce((sum, s) => sum + s.amount, 0);
  const netCautionRefundable = validatedSettlement
    ? validatedSettlement.cautionToRefund
    : Math.max(0, reservation.cautionPaid - previouslyDeductedTotal);
  const remainingCautionToRefund = Math.max(
    0,
    netCautionRefundable - cautionRefundedTotal
  );
  const remainingPaymentRefundable = Math.max(
    0,
    reservation.depositPaid - paymentRefundedTotal
  );

  const [settlementType, setSettlementType] = useState<
    "CAUTION_REFUND" | "PAYMENT_REFUND"
  >("CAUTION_REFUND");
  const [settlementAmount, setSettlementAmount] = useState<string>(
    remainingCautionToRefund > 0 ? String(remainingCautionToRefund) : ""
  );
  const [settlementMethod, setSettlementMethod] = useState<
    "MOBILE_MONEY" | "CASH" | "BANK_TRANSFER" | "CREDIT_CARD"
  >("CASH");
  const [settlementRef, setSettlementRef] = useState("");
  const [settlementNotes, setSettlementNotes] = useState("");

  function handleSettlementTypeChange(
    nextType: "CAUTION_REFUND" | "PAYMENT_REFUND"
  ) {
    setSettlementType(nextType);
    const suggested =
      nextType === "CAUTION_REFUND"
        ? remainingCautionToRefund
        : remainingPaymentRefundable;
    setSettlementAmount(suggested > 0 ? String(suggested) : "");
  }

  function handleSettlementSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = Number(settlementAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFeedback({
        type: "error",
        text: "Veuillez saisir un montant valide supérieur à 0.",
      });
      return;
    }

    const fd = new FormData();
    fd.set("reservationId", reservation.id);
    fd.set("type", settlementType);
    fd.set("amount", String(numericAmount));
    fd.set("paymentMethod", settlementMethod);
    if (settlementRef.trim()) fd.set("reference", settlementRef.trim());
    if (settlementNotes.trim()) fd.set("notes", settlementNotes.trim());

    setFeedback(null);
    startTransition(async () => {
      const res = await recordSettlementAction(fd);

      if (res.success && res.settlement) {
        const created = res.settlement;
        setReservation((prev) => ({
          ...prev,
          settlements: [created, ...(prev.settlements ?? [])],
        }));
        setSettlementRef("");
        setSettlementNotes("");
        setSettlementAmount("");
        setFeedback({ type: "success", text: res.message });
        return;
      }

      if (usingFallbackData && !isSecurityRejection(res.message)) {
        const simulated: SerializedCautionSettlement = {
          id: `demo-settlement-${Date.now()}`,
          reservationId: reservation.id,
          type: settlementType,
          amount: numericAmount,
          paymentMethod: settlementMethod,
          reference: settlementRef.trim() || null,
          notes: settlementNotes.trim() || null,
          processedBy: "Mode Démo",
          settledAt: new Date().toISOString(),
        };
        setReservation((prev) => ({
          ...prev,
          settlements: [simulated, ...(prev.settlements ?? [])],
        }));
        setSettlementRef("");
        setSettlementNotes("");
        setSettlementAmount("");
        setFeedback({
          type: "success",
          text: `${
            settlementType === "CAUTION_REFUND"
              ? "Restitution de caution"
              : "Remboursement client"
          } de ${formatCurrency(numericAmount)} enregistré (Mode Démo).`,
        });
        return;
      }

      setFeedback({ type: "error", text: res.message });
    });
  }

  return (
    <div className="space-y-6">
      {/* Barre d'actions supérieure (masquée à l'impression) */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/reservations"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour au Planning</span>
          </Link>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold font-mono text-slate-900">
                {reservation.reference}
              </h1>
              <span
                className={cn(
                  "px-2.5 py-0.5 rounded-full text-xs font-bold",
                  reservation.status === "PENDING"
                    ? "bg-amber-100 text-amber-900"
                    : reservation.status === "CONFIRMED"
                    ? "bg-emerald-100 text-emerald-900"
                    : reservation.status === "IN_PROGRESS"
                    ? "bg-blue-100 text-blue-900"
                    : "bg-slate-200 text-slate-800"
                )}
              >
                {reservation.status}
              </span>
              {reservation.status === "PENDING" && reservation.expiresAt && (
                <span
                  className={cn(
                    "px-2.5 py-0.5 rounded-full text-[11px] font-bold border",
                    isPendingOptionExpired(
                      reservation.status,
                      reservation.expiresAt
                    )
                      ? "bg-red-50 text-red-700 border-red-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  )}
                >
                  {isPendingOptionExpired(
                    reservation.status,
                    reservation.expiresAt
                  )
                    ? "Option expirée"
                    : `Option valable jusqu'au ${new Date(
                        reservation.expiresAt
                      ).toLocaleDateString("fr-FR")}`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Client : {reservation.user.firstName} {reservation.user.lastName}
              {reservation.user.companyName
                ? ` (${reservation.user.companyName})`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("OVERVIEW")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold transition-all",
              activeTab === "OVERVIEW"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            Pilotage, Boissons &amp; Acompte
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("LOGISTICS_SHEET")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all",
              activeTab === "LOGISTICS_SHEET"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            )}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Fiche de Sortie Matériel</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("POST_EVENT_INSPECTION")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all",
              activeTab === "POST_EVENT_INSPECTION"
                ? "bg-red-600 text-white shadow-sm"
                : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
            )}
          >
            <FileWarning className="w-4 h-4" />
            <span>Clôture &amp; État des lieux</span>
          </button>

          {/* Bouton vers la nouvelle route /admin/reservations/[id]/print (Contrat, Fiche & Facture) */}
          <Link
            href={`/admin/reservations/${reservation.id}/print`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Documents Officiels (Contrat, Fiche &amp; Facture)</span>
          </Link>

          {reservation.status !== "COMPLETED" &&
            reservation.status !== "CANCELLED" && (
              <Link
                href={`/admin/reservations/${reservation.id}/edit`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Modifier le dossier</span>
              </Link>
            )}

          {userRole === "ADMIN" && (
            <Link
              href={`/staff/inventory-check/${reservation.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm transition-colors"
            >
              <Smartphone className="w-4 h-4" />
              <span>Pointage Terrain Mobile</span>
            </Link>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            "no-print p-4 rounded-xl border flex items-center justify-between text-sm",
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
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 1 : PILOTAGE DU DOSSIER, COMPTOIR BOISSONS & ACOMPTE */}
      {/* ===================================================================== */}
      {activeTab === "OVERVIEW" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Colonne gauche (7 cols) : Espaces, Ajustement Boissons & Matériel */}
          <div className="lg:col-span-7 space-y-6">
            {/* Coordonnées du client */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <User className="w-4 h-4 text-amber-600" />
                  <span>Informations Client</span>
                </h2>
                {reservation.user.isCompany && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    Client Entreprise (NCC : {reservation.user.taxId || "N/A"})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-400 block">
                    Nom complet
                  </span>
                  <span className="font-semibold text-slate-900">
                    {reservation.user.firstName} {reservation.user.lastName}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">
                    Téléphone
                  </span>
                  <span className="font-medium text-slate-800 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {reservation.user.phone}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-400 block">Email</span>
                  <span className="font-medium text-slate-800 flex items-center gap-1 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {reservation.user.email}
                  </span>
                </div>
              </div>

              {reservation.notes && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <span className="font-bold text-slate-900">
                    Notes / Instructions de l&apos;événement :{" "}
                  </span>
                  {reservation.notes}
                </div>
              )}
            </div>

            {/* =============================================================== */}
            {/* OPTIMISATION COMMERCIALE #2 : BOUTONS D'ACTION RAPIDE WHATSAPP  */}
            {/* =============================================================== */}
            <div className="no-print bg-emerald-50/70 rounded-2xl border border-emerald-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    Relation Client Express (WhatsApp)
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                    Actions Rapides WhatsApp — Messages Pré-remplis
                  </h3>
                </div>
                {whatsappCleanPhone ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-[11px] font-mono font-bold text-emerald-800 self-start sm:self-center">
                    wa.me/{whatsappCleanPhone}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 text-[11px] font-semibold text-red-700">
                    Numéro client invalide pour WhatsApp
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    key: "quote",
                    url: whatsappQuoteUrl,
                    title: "Confirmer la demande & Demander l'acompte",
                    subtitle: `Devis ${formatCurrency(reservation.totalAmount)} • Réf. ${reservation.reference}`,
                    accent:
                      "bg-white hover:bg-emerald-600 hover:text-white border-emerald-300 text-slate-900 group",
                  },
                  {
                    key: "deposit",
                    url: whatsappDepositUrl,
                    title: "Confirmer la réception de l'acompte",
                    subtitle: `Solde ${formatCurrency(remainingBalance)} • Caution ${formatCurrency(reservation.cautionPaid)}`,
                    accent:
                      "bg-white hover:bg-emerald-600 hover:text-white border-emerald-300 text-slate-900 group",
                  },
                  {
                    key: "closure",
                    url: whatsappClosureUrl,
                    title: "Envoyer le bilan de clôture & restitution de caution",
                    subtitle: `Caution à restituer : ${formatCurrency(closureCautionToRefund)}`,
                    accent:
                      "bg-emerald-600 hover:bg-emerald-700 border-emerald-700 text-white group",
                  },
                ].map((btn) =>
                  btn.url ? (
                    <a
                      key={btn.key}
                      href={btn.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 shadow-sm",
                        btn.accent
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider opacity-85">
                            <MessageCircle className="w-3.5 h-3.5" />
                            Envoyer sur WhatsApp
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />
                        </div>
                        <p className="text-xs font-bold leading-snug">
                          {btn.title}
                        </p>
                      </div>
                      <p className="text-[11px] opacity-80 truncate">
                        {btn.subtitle}
                      </p>
                    </a>
                  ) : (
                    <div
                      key={btn.key}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 opacity-70 cursor-not-allowed flex flex-col justify-between gap-2"
                    >
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider block">
                          Envoyer sur WhatsApp
                        </span>
                        <p className="text-xs font-bold mt-1">{btn.title}</p>
                      </div>
                      <p className="text-[11px]">Numéro requis</p>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* =============================================================== */}
            {/* FONCTIONNALITÉ 2 : AJUSTEMENT BOISSONS & CONSOMMABLES           */}
            {/* (Affiché dès que le statut est CONFIRMED ou IN_PROGRESS)        */}
            {/* =============================================================== */}
            {isConfirmedOrInProgress ? (
              <div className="bg-white rounded-2xl border-2 border-amber-300 p-6 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700">
                      <Wine className="w-4 h-4 text-amber-600" />
                      Comptoir Express &amp; Retours Fin de Fête
                    </span>
                    <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                      Ajustement Boissons &amp; Consommables
                    </h2>
                    <p className="text-xs text-slate-500">
                      Ajoutez des consommations en 1 clic pendant la fête ou
                      réintégrez les bouteilles non ouvertes en fin
                      d&apos;événement.
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 shrink-0">
                    Statut {reservation.status} actif
                  </span>
                </div>

                {/* A. Comptoir Express : Ajout en 1 clic pendant la fête */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <PlusCircle className="w-4 h-4 text-emerald-600" />
                    1. Ajouter des boissons supplémentaires consommées pendant la
                    fête
                  </h3>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-7">
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Boisson / Liqueur en cave
                        </label>
                        <select
                          value={selectedDrinkId}
                          onChange={(e) => setSelectedDrinkId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                        >
                          {catalog.map((drink) => (
                            <option key={drink.id} value={drink.id}>
                              {drink.name} — {formatCurrency(drink.unitPrice)}{" "}
                              ({drink.availableQty} en stock)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Quantité
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={expressQty}
                          onChange={(e) =>
                            setExpressQty(
                              Math.max(1, parseInt(e.target.value || "1", 10))
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-center bg-white"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          disabled={isPending || !selectedDrinkId}
                          onClick={() =>
                            handleQuickAddBeverage(selectedDrinkId, expressQty)
                          }
                          className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                        >
                          + Ajouter ({expressQty})
                        </button>
                      </div>
                    </div>

                    {/* Boutons 1-clic rapides */}
                    {selectedDrinkId && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Ajout rapide en 1 clic :
                        </span>
                        {[1, 6, 12, 24].map((presetQty) => (
                          <button
                            key={presetQty}
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleQuickAddBeverage(selectedDrinkId, presetQty)
                            }
                            className="px-3 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs transition-colors"
                          >
                            +{presetQty} u.
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* B. Retour de boissons non ouvertes en fin d'événement */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-blue-600" />
                    2. Retour de boissons non ouvertes (Réintégration stock &amp;
                    Déduction facture)
                  </h3>

                  {consumableLines.length === 0 ? (
                    <p className="text-xs text-slate-500 italic p-3 rounded-xl bg-slate-50">
                      Aucune boisson facturée sur cette réservation pour le
                      moment.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden text-xs">
                      {consumableLines.map((line) => {
                        const retVal =
                          returnQuantities[line.inventoryItemId] ?? 1;
                        return (
                          <div
                            key={line.id}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                          >
                            <div>
                              <p className="font-bold text-slate-900 text-sm">
                                {line.name}
                              </p>
                              <p className="text-slate-500">
                                Facturé : <strong>{line.quantity}</strong> u. ×{" "}
                                {formatCurrency(line.unitPrice)} ={" "}
                                <strong className="text-slate-800">
                                  {formatCurrency(
                                    line.quantity * line.unitPrice
                                  )}
                                </strong>
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <input
                                type="number"
                                min={1}
                                max={line.quantity}
                                value={retVal}
                                onChange={(e) =>
                                  setReturnQuantities((prev) => ({
                                    ...prev,
                                    [line.inventoryItemId]: Math.max(
                                      1,
                                      Math.min(
                                        line.quantity,
                                        parseInt(e.target.value || "1", 10)
                                      )
                                    ),
                                  }))
                                }
                                className="w-16 text-center py-1.5 px-2 rounded-lg border border-slate-300 font-bold"
                              />
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  handleReturnUnopenedBeverage(
                                    line.inventoryItemId,
                                    line.quantity
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>
                                  Retourner (-
                                  {formatCurrency(retVal * line.unitPrice)})
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-4 text-xs text-amber-900">
                <div>
                  <span className="font-bold block">
                    Comptoir Express &amp; Retour de Boissons :
                  </span>
                  <span>
                    Cette section s&apos;active dès que la réservation passe au
                    statut <strong>CONFIRMED</strong> ou{" "}
                    <strong>IN_PROGRESS</strong> (encaissez un acompte ou
                    cliquez sur le bouton ci-contre).
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleStatusChange("CONFIRMED")}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold shrink-0"
                >
                  {isPending ? "En cours..." : "Passer en CONFIRMED"}
                </button>
              </div>
            )}

            {/* Espaces réservés */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                1. Espaces &amp; Chambres Réservés ({reservation.items.length})
              </h2>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {reservation.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                        {item.resourceType === "VENUE" ? (
                          <Building2 className="w-4 h-4" />
                        ) : (
                          <BedDouble className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <p className="font-bold text-slate-900">
                          {item.resourceName}
                        </p>
                        <p className="text-xs text-slate-500">
                          Du{" "}
                          {new Date(item.startDate).toLocaleDateString("fr-FR")}{" "}
                          au{" "}
                          {new Date(item.endDate).toLocaleDateString("fr-FR")}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-slate-900">
                      {formatCurrency(item.price)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Matériel et boissons réservés */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  2. Dotation Matériel &amp; Boissons (
                  {reservation.equipments.length})
                </h2>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab("POST_EVENT_INSPECTION")}
                    className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1"
                  >
                    <FileWarning className="w-3.5 h-3.5" />
                    <span>Saisir casses / pertes</span>
                  </button>
                  <Link
                    href={`/admin/reservations/${reservation.id}/print`}
                    className="text-xs font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Contrat &amp; PDF</span>
                  </Link>
                </div>
              </div>

              {reservation.equipments.length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Aucun matériel ou boisson rattaché à cette réservation.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden text-sm">
                  {reservation.equipments.map((eq) => (
                    <div
                      key={eq.id}
                      className="p-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          {eq.category === "EQUIPMENT" ? (
                            <UtensilsCrossed className="w-4 h-4" />
                          ) : (
                            <Wine className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">
                            {eq.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {eq.quantity} unités × {formatCurrency(eq.unitPrice)}
                          </p>
                        </div>
                      </div>
                      <span className="font-bold text-slate-900">
                        {formatCurrency(eq.quantity * eq.unitPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Colonne droite (5 cols) : Encaissement d'acompte & Facture */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Situation Financière
                  </span>
                  <h3 className="text-base font-bold">
                    Facture{" "}
                    {primaryInvoice
                      ? primaryInvoice.invoiceNumber
                      : `FAC-${reservation.reference.replace("PLZ-", "")}`}
                  </h3>
                </div>
                {primaryInvoice && (
                  <span
                    className={cn(
                      "px-2.5 py-1 rounded-full text-xs font-bold",
                      primaryInvoice.paymentStatus === "PAID"
                        ? "bg-emerald-500 text-slate-950"
                        : primaryInvoice.paymentStatus === "PARTIALLY_PAID"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-red-500/20 text-red-300 border border-red-500/30"
                    )}
                  >
                    {primaryInvoice.paymentStatus}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="p-3 rounded-xl bg-slate-800/80">
                  <span className="text-xs text-slate-400 block">
                    Total Prestations
                  </span>
                  <span className="text-lg font-extrabold text-white">
                    {formatCurrency(reservation.totalAmount)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-800/80">
                  <span className="text-xs text-slate-400 block">
                    Déjà Encaissé
                  </span>
                  <span className="text-lg font-extrabold text-emerald-400">
                    {formatCurrency(reservation.depositPaid)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-sm">
                <span className="text-slate-300 font-medium">
                  Reste à payer :
                </span>
                <span className="text-xl font-extrabold text-amber-400">
                  {formatCurrency(remainingBalance)}
                </span>
              </div>

              {(reservation.cautionPaid > 0 || caps.canAdjustCaution) && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-amber-300 flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="w-4 h-4" />
                      Caution Garantie Matériel :
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">
                        {formatCurrency(reservation.cautionPaid)}
                      </span>
                      {caps.canAdjustCaution ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingCaution((v) => !v)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] transition-colors"
                          title="Ajuster le montant de la caution (ADMIN)"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Ajuster</span>
                        </button>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px] font-medium"
                          title="L'ajustement de la caution est réservé au rôle ADMIN."
                        >
                          <Lock className="w-3 h-3 text-amber-400" />
                          <span>Ajustement ADMIN</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {caps.canAdjustCaution && isEditingCaution && (
                    <form
                      action={handleAdjustCaution}
                      className="pt-2 border-t border-amber-500/20 space-y-2"
                    >
                      <input
                        type="hidden"
                        name="reservationId"
                        value={reservation.id}
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="number"
                          name="cautionPaid"
                          min={0}
                          step="500"
                          required
                          defaultValue={reservation.cautionPaid}
                          placeholder="Nouvelle caution (FCFA)"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-500/40 text-white text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-400"
                        />
                        <input
                          type="text"
                          name="reason"
                          placeholder="Motif de l'ajustement..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsEditingCaution(false)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold"
                        >
                          Annuler
                        </button>
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold disabled:opacity-50"
                        >
                          {isPending ? "..." : "Enregistrer caution"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Raccourcis vers les 3 documents imprimables */}
              <div className="pt-2 border-t border-slate-800 grid grid-cols-3 gap-2 text-center">
                <Link
                  href={`/admin/reservations/${reservation.id}/print?doc=contract`}
                  className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 transition-colors"
                >
                  📄 Contrat
                </Link>
                <Link
                  href={`/admin/reservations/${reservation.id}/print?doc=inventory`}
                  className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 transition-colors"
                >
                  📋 Fiche État
                </Link>
                <Link
                  href={`/admin/reservations/${reservation.id}/print?doc=invoice`}
                  className="py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-300 transition-colors"
                >
                  🧾 Facture
                </Link>
              </div>
            </div>

            {/* Formulaire d'enregistrement d'acompte / règlement */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Règlement Multi-Paiements
                </span>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  Enregistrer un Paiement d&apos;Acompte ou Solde
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {reservation.status === "PENDING" ? (
                    <>
                      Ce premier versement passera automatiquement la
                      réservation au statut{" "}
                      <strong className="text-emerald-700">CONFIRMED</strong> et
                      mettra à jour la facture.
                    </>
                  ) : (
                    <>
                      Ajoute un nouveau versement dans la table{" "}
                      <code className="font-mono">Payment</code> et met à jour la
                      facture.
                    </>
                  )}
                </p>
              </div>

              <form action={handlePaymentSubmit} className="space-y-4">
                <input
                  type="hidden"
                  name="reservationId"
                  value={reservation.id}
                />

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Mode de règlement
                  </label>
                  <select
                    name="paymentMethod"
                    defaultValue="MOBILE_MONEY"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="MOBILE_MONEY">
                      Mobile Money (Orange Money, Wave, MTN, Moov)
                    </option>
                    <option value="CASH">Espèces (Caisse Réception)</option>
                    <option value="BANK_TRANSFER">Virement Bancaire</option>
                    <option value="CREDIT_CARD">Carte Bancaire</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold uppercase text-slate-600">
                      Montant encaissé (FCFA)
                    </label>
                    {remainingBalance > 0 && (
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentAmount(
                              Math.round(reservation.totalAmount * 0.5)
                            )
                          }
                          className="text-amber-700 hover:underline font-semibold"
                        >
                          Acompte 50%
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(remainingBalance)}
                          className="text-emerald-700 hover:underline font-semibold"
                        >
                          Solde total ({formatCurrency(remainingBalance)})
                        </button>
                      </div>
                    )}
                  </div>
                  <input
                    type="number"
                    name="amount"
                    required
                    min={100}
                    step="500"
                    value={paymentAmount}
                    onChange={(e) =>
                      setPaymentAmount(parseFloat(e.target.value || "0"))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                    Référence transaction / Reçu (Optionnel)
                  </label>
                  <input
                    type="text"
                    name="reference"
                    placeholder="Ex: WAVE-CI-8492014 ou N° Reçu Caisse"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>
                    {isPending
                      ? "Validation de la transaction..."
                      : reservation.status === "PENDING"
                      ? "Valider l'Acompte & Confirmer la Réservation"
                      : "Enregistrer ce Paiement"}
                  </span>
                </button>
              </form>

              {primaryInvoice && primaryInvoice.payments.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Receipt className="w-3.5 h-3.5" />
                      Historique des versements ({primaryInvoice.payments.length})
                    </h4>
                    {!caps.canDeleteRecords && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500"
                        title="La suppression de paiements est réservée au rôle ADMIN."
                      >
                        <Lock className="w-3 h-3" />
                        Suppression réservée ADMIN
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {primaryInvoice.payments.map((p) => {
                      const methodInfo =
                        PAYMENT_METHOD_LABELS[p.paymentMethod] ||
                        PAYMENT_METHOD_LABELS.CASH;
                      const MethodIcon = methodInfo.icon;

                      return (
                        <div
                          key={p.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <MethodIcon className="w-4 h-4 text-slate-600 shrink-0" />
                            <div>
                              <p className="font-bold text-slate-900">
                                {p.paymentMethod}
                              </p>
                              <p className="text-slate-500">
                                Réf: {p.reference || "—"} •{" "}
                                {new Date(p.paidAt).toLocaleDateString("fr-FR")}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-emerald-700">
                              +{formatCurrency(p.amount)}
                            </span>
                            {caps.canDeleteRecords && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  handleDeletePayment(p.id, p.amount)
                                }
                                className="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 transition-colors disabled:opacity-40"
                                title="Supprimer ce paiement (ADMIN)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Transition manuelle d'état opérationnel */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                  Cycle de vie de l&apos;événement / séjour
                </span>
                {!caps.canDeleteRecords && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Suppression dossier ADMIN
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isPending || reservation.status !== "CONFIRMED"}
                  onClick={() => handleStatusChange("IN_PROGRESS")}
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-blue-50 text-xs font-semibold text-slate-700 disabled:opacity-40"
                >
                  Démarrer (Check-in)
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setActiveTab("POST_EVENT_INSPECTION")}
                  className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900"
                >
                  État des lieux &amp; Clôture
                </button>
                <button
                  type="button"
                  disabled={
                    isPending ||
                    (reservation.status !== "PENDING" &&
                      reservation.status !== "CONFIRMED")
                  }
                  onClick={() => handleStatusChange("CANCELLED")}
                  className="px-3 py-2 rounded-xl border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-700 disabled:opacity-40"
                >
                  Annuler
                </button>
              </div>
              {caps.canDeleteRecords && (
                <div className="pt-2 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    disabled={
                      isPending ||
                      reservation.status === "IN_PROGRESS" ||
                      reservation.status === "COMPLETED"
                    }
                    onClick={handleDeleteReservation}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 disabled:opacity-40 transition-colors"
                    title="Supprimer définitivement ce dossier sans paiements actifs (ADMIN)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer le dossier</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 2 : CLÔTURE & ÉTAT DES LIEUX APRÈS ÉVÉNEMENT (DAMAGEREPORT) */}
      {/* ===================================================================== */}
      {activeTab === "POST_EVENT_INSPECTION" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                Caution Versée Initialement
              </span>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatCurrency(reservation.cautionPaid)}
              </p>
              <p className="text-xs text-slate-500">
                Garantie matériel enregistrée au dossier
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-red-200 shadow-sm space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-red-600 flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-red-600" />
                Montant Total des Dégâts (Casse + Perte)
              </span>
              <p className="text-2xl font-extrabold text-red-600">
                - {formatCurrency(effectiveDamageTotal)}
              </p>
              <p className="text-xs text-red-700">
                Calculé selon{" "}
                <code className="font-mono">
                  (brokenQty + lostQty) × replacementCost
                </code>
              </p>
            </div>

            <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 shadow-sm space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-emerald-400" />
                Caution Exacte à Restituer au Client
              </span>
              <p className="text-3xl font-extrabold text-emerald-400">
                {formatCurrency(liveCautionToRefund)}
              </p>
              {liveExtraDue > 0 ? (
                <p className="text-xs font-bold text-red-400">
                  Attention : Dépassement de caution de{" "}
                  {formatCurrency(liveExtraDue)} à facturer au client.
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  Solde net à rembourser après retenue sur caution
                </p>
              )}
            </div>
          </div>

          {/* Équation en direct : Caution versée - Total retenu = Caution à rembourser */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Calculator className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Calcul en direct : Caution versée − Total retenu = Caution à rembourser</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-extrabold">
              <span className="px-3 py-1.5 rounded-xl bg-slate-800 text-white">
                {formatCurrency(reservation.cautionPaid)}
              </span>
              <span className="text-slate-400">−</span>
              <span className="px-3 py-1.5 rounded-xl bg-red-500/20 text-red-300 border border-red-500/30">
                {formatCurrency(effectiveDamageTotal)}
              </span>
              <span className="text-slate-400">=</span>
              <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                {formatCurrency(liveCautionToRefund)}
              </span>
              {liveExtraDue > 0 && (
                <span className="text-xs font-bold text-red-300 ml-1">
                  (+ {formatCurrency(liveExtraDue)} à facturer)
                </span>
              )}
            </div>
          </div>

          {validatedSettlement && (
            <div className="p-6 rounded-2xl bg-emerald-50 border-2 border-emerald-300 space-y-3">
              <div className="flex items-center gap-2.5 text-emerald-900 font-extrabold text-base">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <span>
                  Clôture Transactionnelle Validée — Bilan de Restitution de la
                  Caution
                </span>
              </div>
              <p className="text-xs text-emerald-800">
                Les entrées <code className="font-mono">DamageReport</code> et{" "}
                <code className="font-mono">StockMovement (DAMAGE)</code> ont
                été créées et les quantités cassées/perdues ont été déduites de{" "}
                <code className="font-mono">InventoryItem.totalQuantity</code> et{" "}
                <code className="font-mono">availableQty</code>.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="p-3.5 rounded-xl bg-white border border-emerald-200">
                  <span className="text-xs text-slate-500 block">
                    Caution initiale déposée
                  </span>
                  <span className="text-lg font-bold text-slate-900">
                    {formatCurrency(validatedSettlement.cautionPaid)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-white border border-red-200">
                  <span className="text-xs text-slate-500 block">
                    Retenue totale pour Casse &amp; Perte
                  </span>
                  <span className="text-lg font-extrabold text-red-600">
                    - {formatCurrency(validatedSettlement.totalDamageAmount)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-600 text-white">
                  <span className="text-xs text-emerald-100 block font-semibold">
                    MONTANT À RESTITUER AU CLIENT
                  </span>
                  <span className="text-xl font-extrabold">
                    {formatCurrency(validatedSettlement.cautionToRefund)}
                  </span>
                </div>
              </div>

              {whatsappClosureUrl && (
                <div className="pt-2 flex justify-end">
                  <a
                    href={whatsappClosureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      Envoyer le bilan de clôture &amp; restitution sur WhatsApp
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={handleDamageReportSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/70">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Inspection Contradictoire par Exception
                </span>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  État des Lieux du Matériel Loué (Vaisselle, Chaises &amp;
                  Couverts)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tous les articles sont initialisés à{" "}
                  <strong>0 casse / 0 perte (Intact)</strong>. Cliquez sur{" "}
                  <span className="font-semibold text-slate-700">
                    « Signaler une casse/perte »
                  </span>{" "}
                  uniquement sur les lignes endommagées.
                </p>
              </div>
              {Object.values(damagedRowsOpen).some(Boolean) &&
                !isInspectionAlreadyClosed && (
                  <button
                    type="button"
                    onClick={resetAllDamageRowsToIntact}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Tout remettre à Intact (0 casse)</span>
                  </button>
                )}
            </div>

            {equipmentLines.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aucun matériel non-consommable (assiettes, verres, chaises,
                couverts) n&apos;a été loué sur cette réservation.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-6">Matériel Loué</th>
                      <th className="py-3.5 px-4 text-center">Qté Louée</th>
                      <th className="py-3.5 px-4 text-right">
                        Coût Remplacement / u.
                      </th>
                      <th className="py-3.5 px-4 text-left">
                        Constat (Par Exception)
                      </th>
                      <th className="py-3.5 px-4 text-center">
                        Restitué Intact
                      </th>
                      <th className="py-3.5 px-6 text-right">
                        Montant Imputé
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {liveDamageCalculation.map((line) => {
                      const isRowOpen =
                        Boolean(damagedRowsOpen[line.eq.inventoryItemId]) ||
                        line.totalIncident > 0;
                      return (
                        <tr
                          key={line.eq.id}
                          className={cn(
                            "transition-colors",
                            line.hasOverflow
                              ? "bg-red-100/70"
                              : line.totalIncident > 0
                              ? "bg-amber-50/50"
                              : "hover:bg-slate-50/70"
                          )}
                        >
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                                <UtensilsCrossed className="w-4 h-4" />
                              </div>
                              <div>
                                <p className="font-bold text-slate-900">
                                  {line.eq.name}
                                </p>
                                <p className="text-xs text-slate-500">
                                  Location : {formatCurrency(line.eq.unitPrice)} /
                                  u.
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-4 px-4 text-center font-bold text-slate-900">
                            {line.eq.quantity}
                          </td>

                          <td className="py-4 px-4 text-right font-semibold text-slate-700">
                            {formatCurrency(line.replacementUnit)}
                          </td>

                          <td className="py-4 px-4">
                            {!isRowOpen ? (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Intact (0 casse / 0 perte)</span>
                                </span>
                                {!isInspectionAlreadyClosed && (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() =>
                                      toggleDamageRow(
                                        line.eq.inventoryItemId,
                                        true
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 text-xs font-bold transition-colors"
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>Signaler une casse/perte</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                  <label className="text-[11px] font-bold text-slate-600 uppercase">
                                    Cassés
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={line.eq.quantity}
                                    disabled={isInspectionAlreadyClosed || isPending}
                                    value={line.brokenQty}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) =>
                                      updateInspectionField(
                                        line.eq.inventoryItemId,
                                        "brokenQty",
                                        parseInt(e.target.value || "0", 10),
                                        line.eq.quantity
                                      )
                                    }
                                    className="w-20 text-center py-1.5 px-2 rounded-xl border border-red-300 bg-white font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                                  />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <label className="text-[11px] font-bold text-slate-600 uppercase">
                                    Perdus
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={line.eq.quantity}
                                    disabled={isInspectionAlreadyClosed || isPending}
                                    value={line.lostQty}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) =>
                                      updateInspectionField(
                                        line.eq.inventoryItemId,
                                        "lostQty",
                                        parseInt(e.target.value || "0", 10),
                                        line.eq.quantity
                                      )
                                    }
                                    className="w-20 text-center py-1.5 px-2 rounded-xl border border-red-300 bg-white font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                                  />
                                </div>
                                {!isInspectionAlreadyClosed && (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() =>
                                      toggleDamageRow(
                                        line.eq.inventoryItemId,
                                        false
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-600 hover:text-emerald-800 text-xs font-semibold transition-colors"
                                  >
                                    Intact (0)
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-4 px-4 text-center">
                            {line.hasOverflow ? (
                              <span className="text-xs font-bold text-red-700">
                                Dépasse {line.eq.quantity} !
                              </span>
                            ) : (
                              <span className="font-semibold text-emerald-700">
                                {line.intactReturned} / {line.eq.quantity}
                              </span>
                            )}
                          </td>

                          <td className="py-4 px-6 text-right">
                            <span
                              className={cn(
                                "font-extrabold",
                                line.deductedAmount > 0
                                  ? "text-red-600"
                                  : "text-slate-400"
                              )}
                            >
                              {line.deductedAmount > 0
                                ? `- ${formatCurrency(line.deductedAmount)}`
                                : formatCurrency(0)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="p-6 bg-slate-50 border-t border-slate-200 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Observations générales du rapport d&apos;état des lieux
                  (Optionnel)
                </label>
                <input
                  type="text"
                  value={generalInspectionNotes}
                  onChange={(e) => setGeneralInspectionNotes(e.target.value)}
                  placeholder="Ex: Pointage contradictoire réalisé en présence du maître d'hôtel après le mariage..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <div className="text-xs text-slate-600 space-y-0.5">
                  <p>
                    Retenue calculée sur cette saisie :{" "}
                    <strong className="text-red-600">
                      {formatCurrency(currentDraftDamageTotal)}
                    </strong>
                  </p>
                  <p>
                    Caution nette à restituer au client :{" "}
                    <strong className="text-emerald-700 text-sm">
                      {formatCurrency(liveCautionToRefund)}
                    </strong>
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={
                    isPending ||
                    hasInvalidRow ||
                    isInspectionAlreadyClosed ||
                    !isConfirmedOrInProgress
                  }
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <FileWarning className="w-4 h-4" />
                  <span>
                    {isInspectionAlreadyClosed
                      ? "État des Lieux déjà clôturé ✓"
                      : isPending
                      ? "Exécution de la transaction Prisma..."
                      : "Valider l'État des Lieux, Déduire du Stock & Clôturer"}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Suivi des Restitutions de Caution & Remboursements Clients */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Banknote className="w-5 h-5 text-emerald-600" />
                  <span>
                    Suivi des Restitutions de Caution &amp; Remboursements
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enregistrez ici la remise effective de la caution après
                  déduction de casse (ou un remboursement d&apos;acompte
                  validé par l&apos;ADMIN).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                  Caution nette : {formatCurrency(netCautionRefundable)}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  Déjà restitué : {formatCurrency(cautionRefundedTotal)}
                </span>
                <span
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-bold",
                    remainingCautionToRefund > 0
                      ? "bg-amber-100 text-amber-900"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  )}
                >
                  Reste à rendre : {formatCurrency(remainingCautionToRefund)}
                </span>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Formulaire d'enregistrement de restitution / remboursement */}
              <form
                onSubmit={handleSettlementSubmit}
                className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4"
              >
                <h4 className="text-sm font-bold text-slate-900">
                  Enregistrer un reversement client
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nature de l&apos;opération
                    </label>
                    <select
                      value={settlementType}
                      disabled={isPending}
                      onChange={(e) =>
                        handleSettlementTypeChange(
                          e.target.value as "CAUTION_REFUND" | "PAYMENT_REFUND"
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900"
                    >
                      <option value="CAUTION_REFUND">
                        Restitution de caution (max{" "}
                        {formatCurrency(remainingCautionToRefund)})
                      </option>
                      {userRole === "ADMIN" && (
                        <option value="PAYMENT_REFUND">
                          Remboursement paiement/acompte (max{" "}
                          {formatCurrency(remainingPaymentRefundable)})
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Montant versé (FCFA)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="100"
                      required
                      disabled={isPending}
                      value={settlementAmount}
                      onChange={(e) => setSettlementAmount(e.target.value)}
                      placeholder="Ex: 50000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mode de règlement
                    </label>
                    <select
                      value={settlementMethod}
                      disabled={isPending}
                      onChange={(e) =>
                        setSettlementMethod(
                          e.target.value as
                            | "MOBILE_MONEY"
                            | "CASH"
                            | "BANK_TRANSFER"
                            | "CREDIT_CARD"
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                    >
                      <option value="CASH">Espèces (Caisse)</option>
                      <option value="MOBILE_MONEY">Mobile Money</option>
                      <option value="BANK_TRANSFER">Virement Bancaire</option>
                      <option value="CREDIT_CARD">Carte Bancaire</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Référence reçu / ID Transaction
                    </label>
                    <input
                      type="text"
                      disabled={isPending}
                      value={settlementRef}
                      onChange={(e) => setSettlementRef(e.target.value)}
                      placeholder="Ex: OM-RET-9821"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Note / Motif (Optionnel)
                  </label>
                  <input
                    type="text"
                    disabled={isPending}
                    value={settlementNotes}
                    onChange={(e) => setSettlementNotes(e.target.value)}
                    placeholder="Ex: Caution restituée en main propre après inventaire complet"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    isPending ||
                    (settlementType === "CAUTION_REFUND" &&
                      remainingCautionToRefund <= 0) ||
                    (settlementType === "PAYMENT_REFUND" &&
                      remainingPaymentRefundable <= 0)
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isPending
                      ? "Enregistrement..."
                      : settlementType === "CAUTION_REFUND"
                      ? "Confirmer la restitution de caution"
                      : "Confirmer le remboursement client"}
                  </span>
                </button>
              </form>

              {/* Historique des restitutions et remboursements */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Historique des reversements ({settlementsList.length})
                </h4>

                {settlementsList.length === 0 ? (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    Aucune restitution de caution ni aucun remboursement
                    enregistré sur ce dossier pour le moment.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Date &amp; Opérateur</th>
                          <th className="py-2.5 px-3">Type &amp; Mode</th>
                          <th className="py-2.5 px-3 text-right">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {settlementsList.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-800">
                                {new Date(st.settledAt).toLocaleDateString(
                                  "fr-FR"
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Par {st.processedBy}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={cn(
                                  "inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mb-1",
                                  st.type === "CAUTION_REFUND"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-indigo-100 text-indigo-800"
                                )}
                              >
                                {st.type === "CAUTION_REFUND"
                                  ? "Restitution Caution"
                                  : "Remboursement Paiement"}
                              </span>
                              <div className="text-[11px] text-slate-600">
                                {PAYMENT_METHOD_LABELS[st.paymentMethod]?.label ??
                                  st.paymentMethod}
                                {st.reference ? ` • ${st.reference}` : ""}
                              </div>
                              {st.notes && (
                                <div className="text-[11px] text-slate-500 italic">
                                  {st.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700">
                              {formatCurrency(st.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 3 : APERÇU FICHE DE SORTIE LOGISTIQUE DU MATÉRIEL              */}
      {/* ===================================================================== */}
      {activeTab === "LOGISTICS_SHEET" && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-8 sm:p-10 space-y-8 print:border-0 print:shadow-none print:p-0">
          <div className="border-b-2 border-slate-900 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-600">
                COMPLEXE PLAZA — DIRECTION LOGISTIQUE &amp; STOCKS
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                FICHE DE SORTIE &amp; DE POINTAGE DU MATÉRIEL
              </h2>
              <p className="text-xs text-slate-600">
                Document de contrôle contradictoire avant et après
                l&apos;événement (Mariage / Réception / Séjour)
              </p>
            </div>

            <div className="sm:text-right space-y-1 bg-slate-100 p-3.5 rounded-xl border border-slate-300">
              <p className="text-xs font-semibold text-slate-500">
                RÉFÉRENCE RÉSERVATION
              </p>
              <p className="text-lg font-extrabold font-mono text-slate-900">
                {reservation.reference}
              </p>
              <p className="text-xs font-bold text-slate-700">
                Statut : {reservation.status}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="space-y-1">
              <span className="font-bold uppercase text-slate-400 block">
                Client / Organisateur
              </span>
              <p className="font-bold text-sm text-slate-900">
                {reservation.user.firstName} {reservation.user.lastName}
              </p>
              {reservation.user.companyName && (
                <p className="font-semibold text-slate-700">
                  Société : {reservation.user.companyName}
                </p>
              )}
              <p className="text-slate-600">Tél : {reservation.user.phone}</p>
            </div>

            <div className="space-y-1">
              <span className="font-bold uppercase text-slate-400 block">
                Espaces Concernés
              </span>
              {reservation.items.map((item) => (
                <p key={item.id} className="font-semibold text-slate-900">
                  • {item.resourceName}
                </p>
              ))}
            </div>

            <div className="space-y-1">
              <span className="font-bold uppercase text-slate-400 block">
                Dates de Mise à Disposition
              </span>
              {firstItem ? (
                <>
                  <p className="text-slate-800">
                    <strong>Sortie prévue :</strong>{" "}
                    {new Date(firstItem.startDate).toLocaleDateString("fr-FR")}
                  </p>
                  <p className="text-slate-800">
                    <strong>Retour &amp; Inventaire :</strong>{" "}
                    {new Date(firstItem.endDate).toLocaleDateString("fr-FR")}
                  </p>
                </>
              ) : (
                <p>À définir</p>
              )}
              <p className="text-slate-800">
                <strong>Caution enregistrée :</strong>{" "}
                {formatCurrency(reservation.cautionPaid)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              1. Dotation en Matériel Réutilisable (Soumis à contrôle retour &amp;
              casse)
            </h3>

            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-bold uppercase">
                  <th className="py-2.5 px-3 border-r border-slate-300">
                    Désignation du Matériel
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-center w-28">
                    Quantité livrée
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-center w-36">
                    Quantité retournée intacte
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-center w-28">
                    Casse/Perte
                  </th>
                  <th className="py-2.5 px-3 text-right w-36">
                    Coût unitaire de remplacement
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {equipmentLines.map((eq) => (
                  <tr key={eq.id}>
                    <td className="py-3 px-3 border-r border-slate-300 font-semibold text-slate-900">
                      {eq.name}
                    </td>
                    <td className="py-3 px-3 border-r border-slate-300 text-center font-bold text-sm text-slate-900">
                      {eq.quantity}
                    </td>
                    <td className="py-3 px-3 border-r border-slate-300 text-center text-slate-400">
                      _____ / {eq.quantity}
                    </td>
                    <td className="py-3 px-3 border-r border-slate-300 text-center text-slate-400">
                      Casse: ___ Perte: ___
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-slate-700">
                      {eq.replacementCost
                        ? formatCurrency(eq.replacementCost)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
