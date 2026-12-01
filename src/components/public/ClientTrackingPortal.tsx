"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Printer,
  Wallet,
  Smartphone,
  CreditCard,
  Building2,
  BedDouble,
  ShieldCheck,
  Loader2,
  FileText,
  ArrowRight,
} from "lucide-react";
import { SerializedReservation } from "@/lib/fallback-data";
import { lookupClientReservationAction } from "@/app/(public)/suivi/actions";
import { cn, formatCurrency } from "@/lib/utils";

interface ClientTrackingPortalProps {
  initialReference?: string;
}

const STATUS_LABELS: Record<
  SerializedReservation["status"],
  { label: string; badgeClass: string; stepIndex: number }
> = {
  PENDING: {
    label: "Option enregistrée — En attente d'acompte",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    stepIndex: 1,
  },
  CONFIRMED: {
    label: "Confirmée — Acompte validé",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    stepIndex: 2,
  },
  IN_PROGRESS: {
    label: "Événement / Séjour en cours",
    badgeClass: "bg-blue-100 text-blue-900 border-blue-300",
    stepIndex: 3,
  },
  COMPLETED: {
    label: "Clôturée & Soldée",
    badgeClass: "bg-slate-200 text-slate-900 border-slate-300",
    stepIndex: 4,
  },
  CANCELLED: {
    label: "Annulée / Expirée",
    badgeClass: "bg-red-100 text-red-800 border-red-300",
    stepIndex: 0,
  },
};

export function ClientTrackingPortal({
  initialReference = "",
}: ClientTrackingPortalProps) {
  const [reference, setReference] = useState(initialReference);
  const [verifier, setVerifier] = useState("");
  const [reservation, setReservation] = useState<SerializedReservation | null>(
    null
  );
  const [usingFallback, setUsingFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSearching, startSearch] = useTransition();

  // Paiement en ligne
  const [payMethod, setPayMethod] = useState<"MOBILE_MONEY" | "CREDIT_CARD">(
    "MOBILE_MONEY"
  );
  const [payAmount, setPayAmount] = useState<string>("");
  const [payFeedback, setPayFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPaying, setIsPaying] = useState(false);

  function syncSuggestedAmount(res: SerializedReservation) {
    const remaining = Math.max(0, res.totalAmount - res.depositPaid);
    if (remaining <= 0) {
      setPayAmount("0");
    } else if (res.depositPaid === 0) {
      setPayAmount(String(Math.round(res.totalAmount * 0.5)));
    } else {
      setPayAmount(String(remaining));
    }
  }

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setPayFeedback(null);

    startSearch(async () => {
      const result = await lookupClientReservationAction({
        reference,
        verifier,
      });
      if (!result.success || !result.reservation) {
        setReservation(null);
        setErrorMsg(result.message || "Dossier introuvable.");
        return;
      }
      setReservation(result.reservation);
      setUsingFallback(Boolean(result.usingFallbackData));
      syncSuggestedAmount(result.reservation);
    });
  }

  async function handleOnlinePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!reservation) return;
    const numericAmount = Number(payAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setPayFeedback({
        type: "error",
        text: "Veuillez saisir un montant valide supérieur à 0 FCFA.",
      });
      return;
    }

    setIsPaying(true);
    setPayFeedback(null);

    try {
      const checkoutRes = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: reservation.reference,
          verifier,
          amount: numericAmount,
          paymentMethod: payMethod,
        }),
      });
      const checkoutData = await checkoutRes.json();

      if (!checkoutRes.ok || !checkoutData.success) {
        setPayFeedback({
          type: "error",
          text:
            checkoutData.message ||
            "Impossible d'initier le règlement en ligne.",
        });
        setIsPaying(false);
        return;
      }

      if (checkoutData.mode === "REDIRECT" && checkoutData.checkoutUrl) {
        window.location.assign(checkoutData.checkoutUrl);
        return;
      }

      // En mode SIMULATION : déclenche le webhook HMAC signé pour validation réelle côté serveur
      const webhookRes = await fetch("/api/webhooks/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-plaza-signature": checkoutData.signature,
        },
        body: JSON.stringify(checkoutData.webhookPayload),
      });
      const webhookData = await webhookRes.json();

      if (!webhookRes.ok || !webhookData.success) {
        setPayFeedback({
          type: "error",
          text:
            webhookData.message ||
            "Échec de validation du paiement par la passerelle.",
        });
        setIsPaying(false);
        return;
      }

      // Recharge le dossier depuis la base si connecté, sinon met à jour l'aperçu démo
      if (webhookData.simulatedDemo || usingFallback) {
        const applied = Math.min(
          numericAmount,
          Math.max(0, reservation.totalAmount - reservation.depositPaid)
        );
        const nextDeposit = reservation.depositPaid + applied;
        const nextStatus =
          reservation.status === "PENDING" ? "CONFIRMED" : reservation.status;
        const updatedRes: SerializedReservation = {
          ...reservation,
          depositPaid: nextDeposit,
          status: nextStatus,
          expiresAt: nextStatus === "CONFIRMED" ? null : reservation.expiresAt,
        };
        setReservation(updatedRes);
        syncSuggestedAmount(updatedRes);
      } else {
        const refreshed = await lookupClientReservationAction({
          reference: reservation.reference,
          verifier,
        });
        if (refreshed.success && refreshed.reservation) {
          setReservation(refreshed.reservation);
          syncSuggestedAmount(refreshed.reservation);
        }
      }

      setPayFeedback({
        type: "success",
        text: `Paiement de ${formatCurrency(checkoutData.amount)} validé (Transaction ${checkoutData.transactionId}). Un reçu vient d'être émis.`,
      });
    } catch {
      setPayFeedback({
        type: "error",
        text: "Erreur réseau lors du règlement en ligne.",
      });
    } finally {
      setIsPaying(false);
    }
  }

  const statusMeta = reservation ? STATUS_LABELS[reservation.status] : null;
  const remainingBalance = reservation
    ? Math.max(0, reservation.totalAmount - reservation.depositPaid)
    : 0;
  const allPayments = reservation
    ? reservation.invoices.flatMap((inv) => inv.payments)
    : [];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* En-tête & Formulaire de recherche */}
      <div className="no-print bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
              <ShieldCheck className="w-4 h-4" />
              Portail Client Sécurisé
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
              Suivi de Dossier, Devis PDF &amp; Règlement
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Consultez l&apos;état de votre réservation en temps réel,
              téléchargez votre devis ou réglez votre acompte par Mobile Money
              ou Carte.
            </p>
          </div>
          <Link
            href="/booking"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700 self-start"
          >
            <span>Nouvelle demande</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <form
          onSubmit={handleLookup}
          className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-2 border-t border-slate-100"
        >
          <div className="md:col-span-4">
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
              Référence du dossier
            </label>
            <input
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
              placeholder="Ex: PLZ-261201-4821"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
              Email ou 4 derniers chiffres du téléphone
            </label>
            <input
              type="text"
              required
              value={verifier}
              onChange={(e) => setVerifier(e.target.value)}
              placeholder="Ex: client@email.com ou 0011"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isSearching}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm transition-colors"
            >
              {isSearching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4 text-amber-400" />
              )}
              <span>{isSearching ? "Recherche..." : "Consulter"}</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Affichage du dossier trouvé */}
      {reservation && statusMeta && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6 print:border-0 print:shadow-none">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-6">
              <div className="space-y-1.5">
                <span className="text-xs font-bold uppercase tracking-widest text-amber-600">
                  Complexe PLAZA — Dossier Client
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-extrabold font-mono text-slate-900">
                    {reservation.reference}
                  </h2>
                  <span
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-bold border",
                      statusMeta.badgeClass
                    )}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Client :{" "}
                  <strong className="text-slate-900">
                    {reservation.user.firstName} {reservation.user.lastName}
                  </strong>
                  {reservation.user.companyName
                    ? ` (${reservation.user.companyName})`
                    : ""}{" "}
                  • {reservation.user.phone}
                </p>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-colors self-start"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Imprimer / PDF Devis &amp; Reçu</span>
              </button>
            </div>

            {reservation.status === "PENDING" && reservation.expiresAt && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Option valable jusqu&apos;au{" "}
                    {new Date(reservation.expiresAt).toLocaleString("fr-FR")}
                  </p>
                  <p className="mt-0.5">
                    Réglez votre acompte avant cette échéance pour verrouiller
                    définitivement vos dates (statut CONFIRMED).
                  </p>
                </div>
              </div>
            )}

            {/* Espaces réservés */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Espaces &amp; Hébergements réservés
              </h3>
              <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200">
                {reservation.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                        {item.resourceType === "VENUE" ? (
                          <Building2 className="w-4 h-4 text-amber-600" />
                        ) : (
                          <BedDouble className="w-4 h-4 text-slate-700" />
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

            {/* Équipements & Boissons */}
            {reservation.equipments.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Matériel &amp; Boissons ({reservation.equipments.length})
                </h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold">
                      <tr>
                        <th className="py-2.5 px-4">Désignation</th>
                        <th className="py-2.5 px-4 text-center">Quantité</th>
                        <th className="py-2.5 px-4 text-right">Sous-total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reservation.equipments.map((eq) => (
                        <tr key={eq.id}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {eq.name}
                          </td>
                          <td className="py-2.5 px-4 text-center font-bold">
                            {eq.quantity}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                            {formatCurrency(eq.unitPrice * eq.quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Synthèse financière */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-xs text-slate-500 block">
                  Total Prestations
                </span>
                <span className="text-xl font-extrabold text-slate-900">
                  {formatCurrency(reservation.totalAmount)}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-xs text-emerald-700 block">
                  Total Encaissé
                </span>
                <span className="text-xl font-extrabold text-emerald-800">
                  {formatCurrency(reservation.depositPaid)}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-xs text-amber-800 block">
                  Solde Restant
                </span>
                <span className="text-xl font-extrabold text-amber-900">
                  {formatCurrency(remainingBalance)}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-slate-900 text-white">
                <span className="text-xs text-slate-300 block">
                  Caution Matériel
                </span>
                <span className="text-xl font-extrabold text-amber-400">
                  {formatCurrency(reservation.cautionPaid)}
                </span>
              </div>
            </div>

            {allPayments.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Reçus de paiements enregistrés ({allPayments.length})</span>
                </h3>
                <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 text-xs">
                  {allPayments.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          {p.paymentMethod}
                        </span>{" "}
                        <span className="text-slate-500">
                          • Réf: {p.reference || "—"} •{" "}
                          {new Date(p.paidAt).toLocaleDateString("fr-FR")}
                        </span>
                      </div>
                      <span className="font-extrabold text-emerald-700">
                        + {formatCurrency(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Module Paiement en ligne */}
          {remainingBalance > 0 &&
            reservation.status !== "CANCELLED" &&
            reservation.status !== "COMPLETED" && (
              <div className="no-print bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4" />
                    Paiement Sécurisé en Ligne
                  </span>
                  <h3 className="text-xl font-extrabold text-slate-900 mt-1">
                    Régler votre acompte ou le solde maintenant
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Confirmation automatique instantanée via Mobile Money ou
                    Carte Bancaire (webhook signé).
                  </p>
                </div>

                {payFeedback && (
                  <div
                    className={cn(
                      "p-4 rounded-xl border text-sm font-medium flex items-center gap-2",
                      payFeedback.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-red-50 border-red-200 text-red-900"
                    )}
                  >
                    {payFeedback.type === "success" ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                    )}
                    <span>{payFeedback.text}</span>
                  </div>
                )}

                <form
                  onSubmit={handleOnlinePayment}
                  className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
                >
                  <div className="md:col-span-5">
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                      Moyen de paiement
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPayMethod("MOBILE_MONEY")}
                        className={cn(
                          "flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors",
                          payMethod === "MOBILE_MONEY"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                        )}
                      >
                        <Smartphone className="w-4 h-4 text-amber-400" />
                        <span>Mobile Money</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayMethod("CREDIT_CARD")}
                        className={cn(
                          "flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors",
                          payMethod === "CREDIT_CARD"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                        )}
                      >
                        <CreditCard className="w-4 h-4 text-amber-400" />
                        <span>Carte Bancaire</span>
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                      Montant à régler (FCFA)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={remainingBalance}
                      required
                      disabled={isPaying}
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={isPaying}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-sm transition-colors"
                    >
                      {isPaying ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>{isPaying ? "Validation..." : "Payer"}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
