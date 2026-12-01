"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  UtensilsCrossed,
  Armchair,
  Wine,
  CircleDot,
  Package,
  Printer,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { SerializedReservation } from "@/lib/fallback-data";
import { submitPostEventDamageReport } from "@/app/admin/reservations/actions";
import { cn, formatCurrency } from "@/lib/utils";

interface StaffInventoryCheckClientProps {
  reservation: SerializedReservation;
  usingFallbackData?: boolean;
}

interface ItemCheckState {
  returnedQty: number;
  incidentKind: "BROKEN" | "LOST";
}

function getItemIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes("chaise")) return Armchair;
  if (lower.includes("verre")) return Wine;
  if (lower.includes("assiette")) return CircleDot;
  if (
    lower.includes("fourchette") ||
    lower.includes("cuillère") ||
    lower.includes("cuillere") ||
    lower.includes("couteau")
  ) {
    return UtensilsCrossed;
  }
  return Package;
}

function isSecurityRejection(msg?: string): boolean {
  if (!msg) return false;
  return msg.startsWith("Accès refusé") || msg.startsWith("Session expirée");
}

function buildInitialState(
  reservation: SerializedReservation
): Record<string, ItemCheckState> {
  const equipmentLines = reservation.equipments.filter(
    (e) => e.category === "EQUIPMENT"
  );
  const initial: Record<string, ItemCheckState> = {};

  for (const eq of equipmentLines) {
    const existingReport = reservation.damageReports.find(
      (dr) => dr.inventoryItemId === eq.inventoryItemId
    );
    const totalReported = existingReport
      ? existingReport.brokenQty + existingReport.lostQty
      : 0;

    initial[eq.inventoryItemId] = {
      returnedQty: Math.max(0, eq.quantity - totalReported),
      incidentKind:
        existingReport && existingReport.lostQty > existingReport.brokenQty
          ? "LOST"
          : "BROKEN",
    };
  }

  return initial;
}

export function StaffInventoryCheckClient({
  reservation: initialReservation,
  usingFallbackData = false,
}: StaffInventoryCheckClientProps) {
  const [reservation, setReservation] =
    useState<SerializedReservation>(initialReservation);
  const [checkState, setCheckState] = useState<Record<string, ItemCheckState>>(
    () => buildInitialState(initialReservation)
  );
  const [generalNotes, setGeneralNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [validatedSettlement, setValidatedSettlement] = useState<{
    totalDamageAmount: number;
    cautionPaid: number;
    cautionToRefund: number;
    extraBalanceDue: number;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const hasHydratedDraftRef = useRef(false);
  const draftStorageKey = `plaza_staff_check_draft_${initialReservation.id}`;

  useEffect(() => {
    setReservation(initialReservation);
    const freshState = buildInitialState(initialReservation);
    hasHydratedDraftRef.current = false;

    try {
      const rawDraft = window.localStorage.getItem(draftStorageKey);
      if (rawDraft && initialReservation.status !== "COMPLETED") {
        const parsedDraft = JSON.parse(rawDraft) as {
          checkState?: Record<string, ItemCheckState>;
          generalNotes?: string;
        };
        const mergedState = parsedDraft.checkState
          ? { ...freshState, ...parsedDraft.checkState }
          : freshState;
        const notesDraft =
          typeof parsedDraft.generalNotes === "string"
            ? parsedDraft.generalNotes
            : "";

        const hasStateChanges = Object.keys(freshState).some((itemId) => {
          const base = freshState[itemId];
          const cur = mergedState[itemId];
          return (
            !cur ||
            cur.returnedQty !== base.returnedQty ||
            cur.incidentKind !== base.incidentKind
          );
        });

        if (hasStateChanges || notesDraft.trim().length > 0) {
          setCheckState(mergedState);
          setGeneralNotes(notesDraft);
          setHasRestoredDraft(true);
          hasHydratedDraftRef.current = true;
          return;
        }
      }
    } catch {
      // Ignore brouillon corrompu
    }

    setHasRestoredDraft(false);
    setCheckState(freshState);
    hasHydratedDraftRef.current = true;
  }, [initialReservation, draftStorageKey]);

  const equipmentLines = reservation.equipments.filter(
    (e) => e.category === "EQUIPMENT"
  );

  const isAlreadyClosed =
    reservation.status === "COMPLETED" ||
    reservation.damageReports.length > 0 ||
    validatedSettlement !== null;

  const canValidateStatus =
    reservation.status === "CONFIRMED" ||
    reservation.status === "IN_PROGRESS";

  const isLocked = isAlreadyClosed || !canValidateStatus;

  useEffect(() => {
    if (!hasHydratedDraftRef.current || isLocked) return;
    const baseState = buildInitialState(reservation);
    const hasModifications =
      generalNotes.trim().length > 0 ||
      Object.keys(baseState).some((itemId) => {
        const base = baseState[itemId];
        const cur = checkState[itemId];
        return (
          !cur ||
          cur.returnedQty !== base.returnedQty ||
          cur.incidentKind !== base.incidentKind
        );
      });

    try {
      if (hasModifications) {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ checkState, generalNotes })
        );
      } else {
        window.localStorage.removeItem(draftStorageKey);
      }
    } catch {
      // Quota localStorage plein ou mode privé
    }
  }, [checkState, generalNotes, isLocked, draftStorageKey, reservation]);

  function clearLocalDraft() {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore
    }
    setHasRestoredDraft(false);
    setCheckState(buildInitialState(reservation));
    setGeneralNotes("");
  }

  function setReturnedQty(
    inventoryItemId: string,
    maxQty: number,
    nextQty: number
  ) {
    if (isLocked) return;
    const clamped = Math.max(0, Math.min(maxQty, Math.floor(nextQty) || 0));
    setCheckState((prev) => ({
      ...prev,
      [inventoryItemId]: {
        returnedQty: clamped,
        incidentKind: prev[inventoryItemId]?.incidentKind || "BROKEN",
      },
    }));
  }

  function adjustReturnedQty(
    inventoryItemId: string,
    maxQty: number,
    delta: number
  ) {
    const current = checkState[inventoryItemId]?.returnedQty ?? maxQty;
    setReturnedQty(inventoryItemId, maxQty, current + delta);
  }

  function setIncidentKind(
    inventoryItemId: string,
    kind: "BROKEN" | "LOST"
  ) {
    if (isLocked) return;
    setCheckState((prev) => ({
      ...prev,
      [inventoryItemId]: {
        returnedQty: prev[inventoryItemId]?.returnedQty ?? 0,
        incidentKind: kind,
      },
    }));
  }

  function markAllIntact() {
    if (isLocked) return;
    const next: Record<string, ItemCheckState> = {};
    for (const eq of equipmentLines) {
      next[eq.inventoryItemId] = {
        returnedQty: eq.quantity,
        incidentKind: "BROKEN",
      };
    }
    setCheckState(next);
    setFeedback({
      type: "success",
      text: "Tous les articles ont été marqués 100 % intacts.",
    });
  }

  // Calculs en direct des manquants / casses et de la caution
  const computedLines = equipmentLines.map((eq) => {
    const entry = checkState[eq.inventoryItemId] || {
      returnedQty: eq.quantity,
      incidentKind: "BROKEN" as const,
    };
    const returnedQty = Math.max(0, Math.min(eq.quantity, entry.returnedQty));
    const missingOrDamagedQty = Math.max(0, eq.quantity - returnedQty);
    const brokenQty =
      entry.incidentKind === "BROKEN" ? missingOrDamagedQty : 0;
    const lostQty = entry.incidentKind === "LOST" ? missingOrDamagedQty : 0;
    const replacementUnit = eq.replacementCost ?? eq.unitPrice * 5;
    const damageCost = missingOrDamagedQty * replacementUnit;

    return {
      eq,
      returnedQty,
      missingOrDamagedQty,
      brokenQty,
      lostQty,
      incidentKind: entry.incidentKind,
      replacementUnit,
      damageCost,
    };
  });

  const totalRentedUnits = computedLines.reduce(
    (sum, l) => sum + l.eq.quantity,
    0
  );
  const totalReturnedUnits = computedLines.reduce(
    (sum, l) => sum + l.returnedQty,
    0
  );
  const totalMissingUnits = computedLines.reduce(
    (sum, l) => sum + l.missingOrDamagedQty,
    0
  );
  const liveDamageTotal = computedLines.reduce(
    (sum, l) => sum + l.damageCost,
    0
  );
  const liveCautionToRefund = Math.max(
    0,
    reservation.cautionPaid - liveDamageTotal
  );
  const liveExtraDue = Math.max(0, liveDamageTotal - reservation.cautionPaid);
  const everythingIntact = totalMissingUnits === 0;

  // Si déjà clôturé antérieurement en base, on récupère aussi les totaux historiques
  const historicalDamageTotal = reservation.damageReports.reduce(
    (sum, dr) => sum + dr.deductedAmount,
    0
  );
  const effectiveDamageTotal =
    validatedSettlement?.totalDamageAmount ??
    (reservation.damageReports.length > 0
      ? historicalDamageTotal
      : liveDamageTotal);
  const effectiveCautionToRefund =
    validatedSettlement?.cautionToRefund ??
    Math.max(0, reservation.cautionPaid - effectiveDamageTotal);
  const effectiveExtraDue =
    validatedSettlement?.extraBalanceDue ??
    Math.max(0, effectiveDamageTotal - reservation.cautionPaid);

  function handleValidateInspection() {
    if (isAlreadyClosed) {
      setFeedback({
        type: "error",
        text: "Cet événement a déjà été clôturé.",
      });
      return;
    }

    if (!canValidateStatus) {
      setFeedback({
        type: "error",
        text: `Statut actuel (${reservation.status}) incompatible : la réservation doit être Confirmée ou En cours.`,
      });
      return;
    }

    setFeedback(null);
    if (typeof window !== "undefined" && !window.navigator.onLine) {
      setFeedback({
        type: "error",
        text: "Vous êtes actuellement hors-ligne. Votre pointage reste sauvegardé localement ; reconnectez-vous au Wi-Fi / 4G puis appuyez sur Valider.",
      });
      return;
    }

    startTransition(async () => {
      try {
        const result = await submitPostEventDamageReport({
          reservationId: reservation.id,
          generalNotes:
            generalNotes.trim() ||
            "Pointage express retour matériel effectué sur le terrain (Mobile Staff).",
          lines: computedLines.map((l) => ({
            inventoryItemId: l.eq.inventoryItemId,
            brokenQty: l.brokenQty,
            lostQty: l.lostQty,
            notes:
              l.missingOrDamagedQty > 0
                ? `Pointage mobile : ${l.returnedQty}/${l.eq.quantity} intacts (${l.missingOrDamagedQty} ${l.incidentKind === "LOST" ? "perdu(s)/manquant(s)" : "cassé(s)"})`
                : undefined,
          })),
        });

        if (
          result.success ||
          (usingFallbackData && !isSecurityRejection(result.message))
        ) {
          try {
            window.localStorage.removeItem(draftStorageKey);
          } catch {
            // Ignore
          }
          setHasRestoredDraft(false);
          setReservation((prev) => ({ ...prev, status: "COMPLETED" }));
          setValidatedSettlement({
            totalDamageAmount: result.totalDamageAmount ?? liveDamageTotal,
            cautionPaid: result.cautionPaid ?? reservation.cautionPaid,
            cautionToRefund: result.cautionToRefund ?? liveCautionToRefund,
            extraBalanceDue: result.extraBalanceDue ?? liveExtraDue,
          });
          setFeedback({
            type: "success",
            text: result.success
              ? result.message
              : "Pointage validé (Mode Démo) : état des lieux enregistré et caution liquidée.",
          });
        } else {
          setFeedback({ type: "error", text: result.message });
        }
      } catch {
        setFeedback({
          type: "error",
          text: "Connexion interrompue : votre brouillon de pointage est conservé sur l'appareil. Réessayez dès le retour du réseau.",
        });
      }
    });
  }

  return (
    <div className="space-y-4">
      {hasRestoredDraft && !isLocked && (
        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-2">
          <span>
            <strong>Brouillon local restauré :</strong> vos quantités pointées
            précédemment ont été conservées sur l&apos;appareil.
          </span>
          <button
            type="button"
            onClick={clearLocalDraft}
            className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 font-bold text-[11px] hover:bg-blue-100 shrink-0"
          >
            Effacer brouillon
          </button>
        </div>
      )}

      {/* Barre de retour et en-tête dossier */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/staff/inventory-check"
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs font-bold text-slate-800 shadow-sm active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Liste Événements</span>
        </Link>

        <span
          className={cn(
            "px-3 py-1.5 rounded-full text-xs font-extrabold border",
            reservation.status === "IN_PROGRESS"
              ? "bg-blue-100 text-blue-900 border-blue-200"
              : reservation.status === "CONFIRMED"
              ? "bg-emerald-100 text-emerald-900 border-emerald-200"
              : reservation.status === "COMPLETED"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-amber-100 text-amber-900 border-amber-200"
          )}
        >
          {reservation.status}
        </span>
      </div>

      {/* Fiche événement compacte */}
      <div className="bg-slate-900 text-white rounded-3xl p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400 font-mono">
              {reservation.reference}
            </p>
            <h1 className="text-lg font-extrabold truncate">
              {reservation.user.firstName} {reservation.user.lastName}
            </h1>
            {reservation.user.companyName && (
              <p className="text-xs text-slate-300 truncate">
                {reservation.user.companyName}
              </p>
            )}
          </div>

          <div className="text-right shrink-0">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Caution déposée
            </span>
            <span className="text-sm font-extrabold text-amber-400">
              {formatCurrency(reservation.cautionPaid)}
            </span>
          </div>
        </div>

        {/* Bouton global "Tout est intact" */}
        {!isLocked && equipmentLines.length > 0 && (
          <button
            type="button"
            onClick={markAllIntact}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-all shadow-sm"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>Tout est intact ({totalRentedUnits} articles)</span>
          </button>
        )}
      </div>

      {/* Alerte mode aperçu / statut incompatible / déjà clôturé */}
      {usingFallbackData && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
          <strong>Mode Démo :</strong> PostgreSQL non connecté — la validation
          simule la clôture localement.
        </div>
      )}

      {!canValidateStatus && !isAlreadyClosed && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
          <p className="font-extrabold flex items-center gap-1.5 text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Dossier au statut {reservation.status}</span>
          </p>
          <p>
            Le pointage de retour n&apos;est validable que sur une réservation{" "}
            <strong>Confirmée (CONFIRMED)</strong> ou{" "}
            <strong>En cours (IN_PROGRESS)</strong>.
          </p>
        </div>
      )}

      {/* Bilan de clôture si déjà validé */}
      {isAlreadyClosed && (
        <div className="p-4 rounded-3xl bg-emerald-50 border-2 border-emerald-300 space-y-3">
          <div className="flex items-center gap-2.5 text-emerald-950 font-extrabold text-base">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>État des Lieux Clôturé ✓</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-2xl bg-white border border-emerald-200">
              <span className="text-slate-500 block">Dégâts constatés</span>
              <span className="text-base font-extrabold text-red-600">
                - {formatCurrency(effectiveDamageTotal)}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-600 text-white">
              <span className="text-emerald-100 block">
                Caution à restituer
              </span>
              <span className="text-base font-extrabold">
                {formatCurrency(effectiveCautionToRefund)}
              </span>
            </div>
          </div>
          {effectiveExtraDue > 0 && (
            <p className="text-xs font-bold text-red-700">
              Dépassement de caution à facturer :{" "}
              {formatCurrency(effectiveExtraDue)}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Link
              href="/staff/inventory-check"
              className="py-3 px-3 rounded-2xl bg-white border border-slate-300 text-center text-xs font-bold text-slate-800"
            >
              Autres Événements
            </Link>
            <Link
              href={`/admin/reservations/${reservation.id}/print?doc=inventory`}
              className="py-3 px-3 rounded-2xl bg-slate-900 text-white text-center text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              <span>Fiche PDF</span>
            </Link>
          </div>
        </div>
      )}

      {/* Message de feedback */}
      {feedback && (
        <div
          className={cn(
            "p-3.5 rounded-2xl border text-xs font-semibold flex items-start gap-2",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Liste des cartes matériel loué */}
      {equipmentLines.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-2">
          <Package className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            Aucun matériel loué sur ce dossier
          </p>
          <p className="text-xs text-slate-500">
            Cette réservation ne contient pas de chaises, vaisselle ou couverts
            à pointer.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {computedLines.map((line) => {
            const Icon = getItemIcon(line.eq.name);
            const isIntact = line.missingOrDamagedQty === 0;

            return (
              <div
                key={line.eq.id}
                className={cn(
                  "rounded-3xl border-2 p-4 shadow-sm space-y-3.5 transition-colors bg-white",
                  isIntact
                    ? "border-emerald-200"
                    : "border-red-300 bg-red-50/25"
                )}
              >
                {/* En-tête de la carte article */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0",
                        isIntact
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      )}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-extrabold text-slate-900 leading-snug">
                        {line.eq.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Loué :{" "}
                        <strong className="text-slate-900">
                          {line.eq.quantity}
                        </strong>{" "}
                        • Rempl. :{" "}
                        <strong>{formatCurrency(line.replacementUnit)}</strong>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Compteur central tactile */}
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Retourné intact
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={line.eq.quantity}
                        disabled={isLocked}
                        value={line.returnedQty}
                        onChange={(e) =>
                          setReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            parseInt(e.target.value || "0", 10)
                          )
                        }
                        className={cn(
                          "w-24 px-2 py-1 rounded-xl border text-2xl font-extrabold text-center bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100",
                          isIntact
                            ? "border-emerald-300 text-emerald-700"
                            : "border-red-300 text-red-700"
                        )}
                      />
                      <span className="text-sm font-bold text-slate-500">
                        / {line.eq.quantity}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    {isIntact ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Intact</span>
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-red-100 text-red-800 text-xs font-extrabold">
                          Manque / Casse : {line.missingOrDamagedQty}
                        </span>
                        <p className="text-xs font-extrabold text-red-700">
                          - {formatCurrency(line.damageCost)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Choix rapide Casse vs Manquant/Perte si manquant > 0 */}
                {!isIntact && !isLocked && (
                  <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-2xl p-2">
                    <span className="text-[11px] font-bold text-red-900 pl-1.5">
                      Motif ({line.missingOrDamagedQty}) :
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 flex-1 max-w-[230px]">
                      <button
                        type="button"
                        onClick={() =>
                          setIncidentKind(line.eq.inventoryItemId, "BROKEN")
                        }
                        className={cn(
                          "py-2 px-2.5 rounded-xl text-xs font-extrabold transition-colors",
                          line.incidentKind === "BROKEN"
                            ? "bg-red-600 text-white shadow-sm"
                            : "bg-white text-red-800 border border-red-200"
                        )}
                      >
                        Cassé
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setIncidentKind(line.eq.inventoryItemId, "LOST")
                        }
                        className={cn(
                          "py-2 px-2.5 rounded-xl text-xs font-extrabold transition-colors",
                          line.incidentKind === "LOST"
                            ? "bg-red-600 text-white shadow-sm"
                            : "bg-white text-red-800 border border-red-200"
                        )}
                      >
                        Manquant / Perdu
                      </button>
                    </div>
                  </div>
                )}

                {/* Gros boutons tactiles -10 / -1 / +1 / +10 */}
                {!isLocked && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        disabled={line.returnedQty === 0}
                        onClick={() =>
                          adjustReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            -10
                          )
                        }
                        className="min-h-[54px] rounded-2xl bg-red-50 hover:bg-red-100 active:scale-95 disabled:opacity-35 border border-red-200 text-red-800 text-lg font-extrabold transition-all select-none"
                      >
                        -10
                      </button>
                      <button
                        type="button"
                        disabled={line.returnedQty === 0}
                        onClick={() =>
                          adjustReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            -1
                          )
                        }
                        className="min-h-[54px] rounded-2xl bg-amber-50 hover:bg-amber-100 active:scale-95 disabled:opacity-35 border border-amber-200 text-amber-900 text-lg font-extrabold transition-all select-none"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        disabled={line.returnedQty >= line.eq.quantity}
                        onClick={() =>
                          adjustReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            +1
                          )
                        }
                        className="min-h-[54px] rounded-2xl bg-emerald-50 hover:bg-emerald-100 active:scale-95 disabled:opacity-35 border border-emerald-200 text-emerald-800 text-lg font-extrabold transition-all select-none"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        disabled={line.returnedQty >= line.eq.quantity}
                        onClick={() =>
                          adjustReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            +10
                          )
                        }
                        className="min-h-[54px] rounded-2xl bg-emerald-50 hover:bg-emerald-100 active:scale-95 disabled:opacity-35 border border-emerald-200 text-emerald-800 text-lg font-extrabold transition-all select-none"
                      >
                        +10
                      </button>
                    </div>

                    {/* Bouton rapide "Tout est intact" par carte + remise à 0 */}
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        disabled={line.returnedQty === 0}
                        onClick={() =>
                          setReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            0
                          )
                        }
                        className="col-span-1 min-h-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 disabled:opacity-40 text-slate-700 text-xs font-bold flex items-center justify-center gap-1"
                        title="Compter depuis 0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>0</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setReturnedQty(
                            line.eq.inventoryItemId,
                            line.eq.quantity,
                            line.eq.quantity
                          )
                        }
                        className={cn(
                          "col-span-3 min-h-[44px] rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-95",
                          isIntact
                            ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                        )}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isIntact
                            ? `Tout est intact (${line.eq.quantity})`
                            : `Tout est intact (${line.eq.quantity})`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Note rapide d'inspection */}
          {!isLocked && (
            <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Note de pointage (Optionnel)
              </label>
              <input
                type="text"
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder="Ex : Compté avec le maître d'hôtel en fin de soirée..."
                className="w-full px-3.5 py-3 rounded-2xl border border-slate-300 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          )}
        </div>
      )}

      {/* Barre collante basse : Résumé direct manquants/casses + Validation en 1 clic */}
      {!isAlreadyClosed && equipmentLines.length > 0 && (
        <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-40 bg-white/95 backdrop-blur-md border-t-2 border-slate-200 px-4 py-3.5 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-slate-500 font-semibold block">
                Pointage :{" "}
                <strong className="text-slate-900">
                  {totalReturnedUnits} / {totalRentedUnits} intacts
                </strong>
              </span>
              {everythingIntact ? (
                <span className="text-emerald-700 font-extrabold">
                  0 manquant / casse
                </span>
              ) : (
                <span className="text-red-600 font-extrabold">
                  {totalMissingUnits} manquant(s)/cassé(s) : -
                  {formatCurrency(liveDamageTotal)}
                </span>
              )}
            </div>

            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold block">
                {liveExtraDue > 0 ? "Solde dû client" : "Caution à rendre"}
              </span>
              <span
                className={cn(
                  "text-base font-extrabold",
                  liveExtraDue > 0 ? "text-red-600" : "text-emerald-700"
                )}
              >
                {liveExtraDue > 0
                  ? `+${formatCurrency(liveExtraDue)}`
                  : formatCurrency(liveCautionToRefund)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={isPending || !canValidateStatus}
            onClick={handleValidateInspection}
            className={cn(
              "w-full min-h-[56px] px-5 py-3.5 rounded-2xl font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-45",
              everythingIntact
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : "bg-red-600 hover:bg-red-700 text-white"
            )}
          >
            {isPending ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Validation en cours...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5" />
                <span>
                  {everythingIntact
                    ? "Valider l'État des Lieux (100% Intact)"
                    : `Valider État des Lieux (-${formatCurrency(liveDamageTotal)})`}
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
