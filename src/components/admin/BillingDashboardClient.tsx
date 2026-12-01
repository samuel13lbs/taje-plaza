"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Receipt,
  CreditCard,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldAlert,
  Trash2,
  SlidersHorizontal,
  X,
  AlertTriangle,
  ShieldCheck,
  Download,
} from "lucide-react";
import { SerializedReservation } from "@/lib/fallback-data";
import {
  adjustReservationCautionAction,
  deletePaymentAction,
} from "@/app/admin/reservations/actions";
import { cn, formatCurrency } from "@/lib/utils";
import { useAdminToast } from "@/components/admin/AdminToastContext";

interface BillingDashboardClientProps {
  initialReservations: SerializedReservation[];
  usingFallbackData?: boolean;
}

export function BillingDashboardClient({
  initialReservations,
  usingFallbackData = false,
}: BillingDashboardClientProps) {
  const [reservations, setReservations] =
    useState<SerializedReservation[]>(initialReservations);
  const [cautionTarget, setCautionTarget] =
    useState<SerializedReservation | null>(null);
  const [cautionInput, setCautionInput] = useState<number>(0);
  const [cautionReason, setCautionReason] = useState<string>("");
  const { showToast } = useAdminToast();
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
  const [isPending, startTransition] = useTransition();

  const totalInvoiced = reservations.reduce((s, r) => s + r.totalAmount, 0);
  const totalCollected = reservations.reduce((s, r) => s + r.depositPaid, 0);
  const totalOutstanding = Math.max(0, totalInvoiced - totalCollected);
  const totalCautions = reservations.reduce((s, r) => s + r.cautionPaid, 0);

  function isSecurityError(msg?: string): boolean {
    if (!msg) return false;
    return (
      msg.startsWith("Accès refusé") || msg.startsWith("Session expirée")
    );
  }

  function openCautionModal(res: SerializedReservation) {
    setCautionTarget(res);
    setCautionInput(res.cautionPaid);
    setCautionReason("");
  }

  function handleCautionSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cautionTarget) return;
    setFeedback(null);

    const fd = new FormData();
    fd.set("reservationId", cautionTarget.id);
    fd.set("cautionPaid", String(cautionInput));
    fd.set("reason", cautionReason);

    startTransition(async () => {
      const result = await adjustReservationCautionAction(fd);
      if (
        result.success ||
        (usingFallbackData && !isSecurityError(result.message))
      ) {
        setReservations((prev) =>
          prev.map((r) =>
            r.id === cautionTarget.id ? { ...r, cautionPaid: cautionInput } : r
          )
        );
        setFeedback({
          type: "success",
          text: result.success
            ? result.message
            : `Caution de #${cautionTarget.reference} ajustée à ${formatCurrency(cautionInput)} (Mode Démo).`,
        });
        setCautionTarget(null);
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  function handleDeletePayment(
    paymentId: string,
    paymentAmount: number,
    reservationId: string
  ) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deletePaymentAction(paymentId, reservationId);
      if (
        result.success ||
        (usingFallbackData && !isSecurityError(result.message))
      ) {
        setReservations((prev) =>
          prev.map((r) => {
            if (r.id !== reservationId) return r;
            const nextDeposit = Math.max(0, r.depositPaid - paymentAmount);
            return {
              ...r,
              depositPaid: nextDeposit,
              invoices: r.invoices.map((inv) => {
                const nextPayments = inv.payments.filter(
                  (p) => p.id !== paymentId
                );
                const nextPaid = Math.max(0, inv.amountPaid - paymentAmount);
                return {
                  ...inv,
                  amountPaid: nextPaid,
                  paymentStatus:
                    nextPaid >= inv.amountDue && inv.amountDue > 0
                      ? "PAID"
                      : nextPaid > 0
                      ? "PARTIALLY_PAID"
                      : "UNPAID",
                  payments: nextPayments,
                };
              }),
            };
          })
        );
        setFeedback({
          type: "success",
          text: result.success
            ? result.message
            : `Paiement de ${formatCurrency(paymentAmount)} supprimé (Mode Démo).`,
        });
      } else {
        setFeedback({ type: "error", text: result.message });
      }
    });
  }

  const allPayments = reservations.flatMap((res) =>
    res.invoices.flatMap((inv) =>
      inv.payments.map((p) => ({
        ...p,
        reservationId: res.id,
        referenceRes: res.reference,
        clientName: `${res.user.firstName} ${res.user.lastName}`,
        invoiceNumber: inv.invoiceNumber,
      }))
    )
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
            <ShieldCheck className="w-3.5 h-3.5" />
            Accès Exclusif ADMIN • Trésorerie &amp; Cautions
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Tableau de Bord Financier, Facturation &amp; Cautions
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Supervision globale des recettes, gestion des suppressions de
            paiements et ajustement manuel des cautions matériel.
          </p>
        </div>

        <a
          href="/admin/billing/export"
          download
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-colors self-start sm:self-center"
        >
          <Download className="w-4 h-4 text-amber-400" />
          <span>Exporter CSV (Excel)</span>
        </a>
      </div>

      {usingFallbackData && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <strong>Mode Aperçu (Données Seed) :</strong> Connectez PostgreSQL
          pour persister les ajustements financiers et suppressions.
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            "p-4 rounded-xl border flex items-center justify-between text-sm",
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIs financiers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-amber-600" />
            Total Facturé
          </span>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatCurrency(totalInvoiced)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Total Encaissé
          </span>
          <p className="text-2xl font-extrabold text-emerald-700">
            {formatCurrency(totalCollected)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-amber-700 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-amber-600" />
            Reste à Recouvrer
          </span>
          <p className="text-2xl font-extrabold text-amber-700">
            {formatCurrency(totalOutstanding)}
          </p>
        </div>

        <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 shadow-sm space-y-1">
          <span className="text-xs font-bold uppercase text-amber-400 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Cautions Matériel
          </span>
          <p className="text-2xl font-extrabold text-white">
            {formatCurrency(totalCautions)}
          </p>
        </div>
      </div>

      {/* Tableau des factures & ajustement caution ADMIN */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-6">N° Facture / Dossier</th>
                <th className="py-3.5 px-4">Client</th>
                <th className="py-3.5 px-4">Montant Dû</th>
                <th className="py-3.5 px-4">Montant Payé</th>
                <th className="py-3.5 px-4">Caution &amp; Casse</th>
                <th className="py-3.5 px-4">Statut Paiement</th>
                <th className="py-3.5 px-6 text-right">Actions ADMIN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {reservations.map((res) => {
                const inv = res.invoices[0];
                const damageSum = res.damageReports.reduce(
                  (s, d) => s + d.deductedAmount,
                  0
                );
                const cautionRefunded = (res.settlements ?? [])
                  .filter((s) => s.type === "CAUTION_REFUND")
                  .reduce((sum, s) => sum + s.amount, 0);
                const netCautionDue = Math.max(0, res.cautionPaid - damageSum);
                const cautionRemaining = Math.max(
                  0,
                  netCautionDue - cautionRefunded
                );

                return (
                  <tr key={res.id} className="hover:bg-slate-50/80">
                    <td className="py-4 px-6">
                      <p className="font-mono font-bold text-slate-900">
                        {inv ? inv.invoiceNumber : `FAC-${res.reference}`}
                      </p>
                      <p className="text-xs text-slate-500">
                        Réf: {res.reference}
                      </p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-semibold text-slate-900">
                        {res.user.firstName} {res.user.lastName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {res.user.companyName || res.user.phone}
                      </p>
                    </td>
                    <td className="py-4 px-4 font-bold text-slate-900">
                      {formatCurrency(res.totalAmount)}
                    </td>
                    <td className="py-4 px-4 font-bold text-emerald-700">
                      {formatCurrency(res.depositPaid)}
                    </td>
                    <td className="py-4 px-4 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-700">
                          Caution :{" "}
                          <strong>{formatCurrency(res.cautionPaid)}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => openCautionModal(res)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px]"
                          title="Ajuster la caution (ADMIN)"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Ajuster
                        </button>
                      </div>
                      {damageSum > 0 && (
                        <span className="text-red-600 font-bold flex items-center gap-1 mt-0.5">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Retenue casse : -{formatCurrency(damageSum)}
                        </span>
                      )}
                      {netCautionDue > 0 && (
                        <div className="mt-1">
                          {cautionRemaining === 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[10px]">
                              Caution restituée ({formatCurrency(cautionRefunded)})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-[10px]">
                              Reste à rendre : {formatCurrency(cautionRemaining)}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={cn(
                          "px-2.5 py-1 rounded-full text-xs font-bold",
                          inv?.paymentStatus === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : inv?.paymentStatus === "PARTIALLY_PAID"
                            ? "bg-amber-100 text-amber-900"
                            : inv?.paymentStatus === "REFUNDED"
                            ? "bg-indigo-100 text-indigo-800"
                            : "bg-red-100 text-red-800"
                        )}
                      >
                        {inv ? inv.paymentStatus : "UNPAID"}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <Link
                        href={`/admin/reservations/${res.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                        <span>Dossier</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Journal des Paiements avec suppression réservée ADMIN */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Journal des Encaissements ({allPayments.length})
            </h2>
            <p className="text-xs text-slate-500">
              La suppression ou annulation d&apos;un paiement est exclusivement
              réservée au rôle ADMIN.
            </p>
          </div>
        </div>

        {allPayments.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">
            Aucun paiement enregistré pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {allPayments.map((p) => (
              <div
                key={p.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {p.invoiceNumber} • {p.clientName}
                  </p>
                  <p className="text-xs text-slate-500">
                    Dossier {p.referenceRes} • Mode : {p.paymentMethod} • Réf :{" "}
                    {p.reference || "—"} •{" "}
                    {new Date(p.paidAt).toLocaleDateString("fr-FR")}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-emerald-700">
                    + {formatCurrency(p.amount)}
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      handleDeletePayment(p.id, p.amount, p.reservationId)
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition-colors disabled:opacity-50"
                    title="Supprimer ce paiement (ADMIN uniquement)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modale d'ajustement manuel de la caution (ADMIN) */}
      {cautionTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-amber-50">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Prérogative ADMIN • Ajustement Caution
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Dossier #{cautionTarget.reference}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCautionTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCautionSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Nouveau montant de caution matériel (FCFA)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="500"
                  value={cautionInput}
                  onChange={(e) =>
                    setCautionInput(parseFloat(e.target.value || "0"))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1.5">
                  Motif de l&apos;ajustement (Optionnel)
                </label>
                <input
                  type="text"
                  value={cautionReason}
                  onChange={(e) => setCautionReason(e.target.value)}
                  placeholder="Ex: Accord commercial client VIP / Complément casse"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCautionTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm"
                >
                  {isPending ? "Enregistrement..." : "Enregistrer la caution"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
