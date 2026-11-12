"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Printer,
  FileText,
  ClipboardCheck,
  Receipt,
  Building2,
  ShieldCheck,
} from "lucide-react";
import { SerializedReservation } from "@/lib/fallback-data";
import { StaffRole } from "@/lib/rbac";
import { cn, formatCurrency } from "@/lib/utils";

export type PrintableDocType = "contract" | "inventory" | "invoice";

interface PrintableDocumentsClientProps {
  reservation: SerializedReservation;
  initialDoc?: PrintableDocType;
  userRole?: StaffRole;
}

export function PrintableDocumentsClient({
  reservation,
  initialDoc = "contract",
  userRole = "ADMIN",
}: PrintableDocumentsClientProps) {
  const isStockManagerOnly = userRole === "STOCK_MANAGER";
  const [activeDoc, setActiveDoc] = useState<PrintableDocType>(
    isStockManagerOnly ? "inventory" : initialDoc
  );
  const effectiveDoc: PrintableDocType = isStockManagerOnly
    ? "inventory"
    : activeDoc;

  const equipmentLines = reservation.equipments.filter(
    (e) => e.category === "EQUIPMENT"
  );
  const consumableLines = reservation.equipments.filter(
    (e) => e.category === "CONSUMABLE"
  );
  const primaryInvoice = reservation.invoices[0] || null;
  const firstItem = reservation.items[0] || null;

  // Calculs financiers
  const resourcesSubtotal = reservation.items.reduce(
    (sum, i) => sum + i.price,
    0
  );
  const equipmentSubtotal = equipmentLines.reduce(
    (sum, e) => sum + e.quantity * e.unitPrice,
    0
  );
  const consumablesSubtotal = consumableLines.reduce(
    (sum, c) => sum + c.quantity * c.unitPrice,
    0
  );
  const remainingBalance = Math.max(
    0,
    reservation.totalAmount - reservation.depositPaid
  );

  // Décompte de la caution
  const totalDamagesAmount = reservation.damageReports.reduce(
    (sum, dr) => sum + dr.deductedAmount,
    0
  );
  const cautionToRefund = Math.max(
    0,
    reservation.cautionPaid - totalDamagesAmount
  );

  // Map des casses/pertes par article pour la Fiche d'État des Lieux
  const damageByItem = new Map(
    reservation.damageReports.map((dr) => [dr.inventoryItemId, dr])
  );

  return (
    <div className="space-y-6">
      {/* Barre de sélection des 3 documents + Bouton Imprimer / Sauvegarder en PDF (masquée à l'impression) */}
      <div className="no-print bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href={
              isStockManagerOnly
                ? "/admin/equipment-sheets"
                : `/admin/reservations/${reservation.id}`
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {isStockManagerOnly
                ? "Retour aux Fiches de Sortie"
                : `Retour au dossier #${reservation.reference}`}
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {!isStockManagerOnly && (
              <button
                type="button"
                onClick={() => setActiveDoc("contract")}
                className={cn(
                  "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
                  effectiveDoc === "contract"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                )}
              >
                <FileText className="w-4 h-4" />
                <span>1. Contrat de Location</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveDoc("inventory")}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
                effectiveDoc === "inventory"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              )}
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                {isStockManagerOnly
                  ? "Fiche de Sortie & État des Lieux"
                  : "2. Fiche de Sortie & État des Lieux"}
              </span>
            </button>

            {!isStockManagerOnly && (
              <button
                type="button"
                onClick={() => setActiveDoc("invoice")}
                className={cn(
                  "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all",
                  effectiveDoc === "invoice"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                )}
              >
                <Receipt className="w-4 h-4" />
                <span>3. Facture Détaillée &amp; Caution</span>
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs shadow-sm transition-colors shrink-0"
        >
          <Printer className="w-4 h-4" />
          <span>Imprimer / Sauvegarder en PDF</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* DOCUMENT A : CONTRAT DE LOCATION OFFICIEL                             */}
      {/* ===================================================================== */}
      {!isStockManagerOnly && effectiveDoc === "contract" && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-8 sm:p-12 space-y-8 print:border-0 print:shadow-none print:p-0 text-slate-900">
          {/* En-tête du Contrat */}
          <div className="border-b-2 border-slate-900 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600">
                  COMPLEXE HÔTELIER &amp; ÉVÉNEMENTIEL PLAZA
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  CONTRAT DE LOCATION D&apos;ESPACES &amp; PRESTATIONS
                </h1>
                <p className="text-xs text-slate-600">
                  Boulevard Principal • Tél : +225 07 00 00 00 01 •
                  contact@complexe-plaza.com
                </p>
              </div>
            </div>

            <div className="sm:text-right bg-slate-100 p-3.5 rounded-xl border border-slate-300 text-xs">
              <span className="font-bold uppercase text-slate-500 block">
                N° DE CONTRAT / DOSSIER
              </span>
              <span className="text-lg font-extrabold font-mono text-slate-900">
                CTR-{reservation.reference}
              </span>
              <span className="block text-slate-600 mt-0.5">
                Date : {new Date(reservation.createdAt).toLocaleDateString("fr-FR")}
              </span>
            </div>
          </div>

          {/* 1. Identification des parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="font-bold uppercase tracking-wider text-slate-500 block">
                LE BAILLEUR / ÉTABLISSEMENT
              </span>
              <p className="font-extrabold text-sm text-slate-900">
                Complexe PLAZA — Direction Générale
              </p>
              <p className="text-slate-600">
                Espaces de Mariage, Suites Hôtelières Meublées (Chambre, Salon,
                Douche), Location de Vaisselle &amp; Service Boissons.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="font-bold uppercase tracking-wider text-slate-500 block">
                LE PRENEUR / CLIENT LOCATAIRE
              </span>
              <p className="font-extrabold text-sm text-slate-900">
                {reservation.user.firstName} {reservation.user.lastName}
              </p>
              {reservation.user.isCompany && (
                <p className="font-semibold text-slate-800">
                  Entreprise : {reservation.user.companyName} (NCC/RCCM :{" "}
                  {reservation.user.taxId || "N/A"})
                </p>
              )}
              <p className="text-slate-600">
                Téléphone : <strong>{reservation.user.phone}</strong> • Email :{" "}
                {reservation.user.email}
              </p>
            </div>
          </div>

          {/* 2. Objet de la location : Salle & Chambres réservées */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1.5">
              Article 1 — Espaces Événementiels &amp; Chambres Réservés
            </h2>

            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 font-bold uppercase text-slate-700">
                  <th className="py-2.5 px-3 border-r border-slate-300">
                    Désignation de la Salle / Chambre
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300">
                    Type d&apos;espace
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300">
                    Période de réservation
                  </th>
                  <th className="py-2.5 px-3 text-right">Montant Forfaitaire</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {reservation.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 border-r border-slate-300 font-bold">
                      {item.resourceName}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300">
                      {item.resourceType === "VENUE"
                        ? "Grande Salle de Réception"
                        : "Suite Équipée (Chambre, Salon & Douche)"}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300">
                      Du{" "}
                      {new Date(item.startDate).toLocaleDateString("fr-FR")} au{" "}
                      {new Date(item.endDate).toLocaleDateString("fr-FR")}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold">
                      {formatCurrency(item.price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 3. Conditions Financières, Acompte & Caution */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1.5">
              Article 2 — Conditions Financières, Acompte &amp; Dépôt de Caution
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300">
                <span className="text-slate-500 block">
                  Montant Total du Contrat
                </span>
                <span className="text-base font-extrabold text-slate-900">
                  {formatCurrency(reservation.totalAmount)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300">
                <span className="text-emerald-800 block">
                  Acompte Versé à ce jour
                </span>
                <span className="text-base font-extrabold text-emerald-900">
                  {formatCurrency(reservation.depositPaid)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300">
                <span className="text-slate-500 block">
                  Solde Restant à Régler
                </span>
                <span className="text-base font-extrabold text-slate-900">
                  {formatCurrency(remainingBalance)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300">
                <span className="text-amber-900 font-semibold block">
                  Caution Garantie Matériel
                </span>
                <span className="text-base font-extrabold text-amber-950">
                  {formatCurrency(reservation.cautionPaid)}
                </span>
              </div>
            </div>
          </div>

          {/* 4. Règlement Intérieur & Clauses Contractuelles */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-1.5">
              Article 3 — Règlement Intérieur &amp; Engagements du Preneur
            </h2>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[11px] leading-relaxed text-slate-700 space-y-2">
              <p>
                <strong>1. Confirmation &amp; Anti-Surbooking :</strong> Toute
                réservation n&apos;est définitivement bloquée au planning
                qu&apos;après le versement d&apos;un acompte minimal et le
                passage du dossier au statut <code className="font-mono">CONFIRMED</code>. Le solde intégral de la prestation est exigible avant la remise des clés ou le début de la réception.
              </p>
              <p>
                <strong>
                  2. Matériel de Réception, Casses &amp; Pertes :
                </strong>{" "}
                Un inventaire contradictoire des chaises, assiettes, verres et
                couverts est dressé avant et après l&apos;événement. Toute pièce
                cassée ou manquante sera facturée à sa valeur de remplacement
                unitaire (<code className="font-mono">replacementCost</code>) et
                déduite de plein droit de la caution versée (
                {formatCurrency(reservation.cautionPaid)}).
              </p>
              <p>
                <strong>3. Boissons &amp; Consommables :</strong> Les boissons
                supplémentaires commandées au Comptoir Express pendant la
                réception sont ajoutées à la facture finale. Seules les
                bouteilles non ouvertes et au scellé intact peuvent faire
                l&apos;objet d&apos;une reprise en fin d&apos;événement.
              </p>
              <p>
                <strong>
                  4. Respect des Lieux &amp; Suites d&apos;Hébergement :
                </strong>{" "}
                Les chambres équipées (chambre, salon et douche) sont strictement
                non-fumeurs. Toute dégradation immobilière ou des équipements
                techniques (climatisation, sonorisation, éclairage LED) sera à
                la charge exclusive du Preneur.
              </p>
            </div>
          </div>

          {/* 5. Zones de Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-4 text-xs">
            <div className="border border-slate-300 rounded-xl p-5 h-36 flex flex-col justify-between">
              <div>
                <p className="font-extrabold uppercase text-slate-800">
                  POUR LE COMPLEXE PLAZA (LA DIRECTION)
                </p>
                <p className="text-[11px] text-slate-500">
                  Cachet &amp; Signature autorisée
                </p>
              </div>
              <p className="text-[10px] text-slate-400">
                Fait le {new Date().toLocaleDateString("fr-FR")}
              </p>
            </div>

            <div className="border border-slate-300 rounded-xl p-5 h-36 flex flex-col justify-between">
              <div>
                <p className="font-extrabold uppercase text-slate-800">
                  LE CLIENT / PRENEUR ({reservation.user.firstName}{" "}
                  {reservation.user.lastName})
                </p>
                <p className="text-[11px] text-slate-500">
                  Signature précédée de la mention « Lu et approuvé »
                </p>
              </div>
              <p className="text-[10px] text-slate-400">
                Bon pour accord du règlement intérieur et de la caution
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DOCUMENT B : FICHE DE SORTIE & ÉTAT DES LIEUX DU MATÉRIEL             */}
      {/* ===================================================================== */}
      {effectiveDoc === "inventory" && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-8 sm:p-12 space-y-8 print:border-0 print:shadow-none print:p-0 text-slate-900">
          <div className="border-b-2 border-slate-900 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-600">
                COMPLEXE PLAZA — LOGISTIQUE &amp; CONTRÔLE MATÉRIEL
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight">
                FICHE DE SORTIE &amp; ÉTAT DES LIEUX DU MATÉRIEL
              </h1>
              <p className="text-xs text-slate-600">
                Pointage contradictoire à la livraison et au retour de
                l&apos;événement
              </p>
            </div>

            <div className="sm:text-right bg-slate-100 p-3.5 rounded-xl border border-slate-300 text-xs">
              <span className="font-bold uppercase text-slate-500 block">
                DOSSIER RÉSERVATION
              </span>
              <span className="text-lg font-extrabold font-mono text-slate-900">
                {reservation.reference}
              </span>
              <span className="block text-slate-600">
                Caution : {formatCurrency(reservation.cautionPaid)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="font-bold uppercase text-slate-400 block">
                Client Responsable
              </span>
              <p className="font-bold text-sm text-slate-900">
                {reservation.user.firstName} {reservation.user.lastName}
              </p>
              <p className="text-slate-600">{reservation.user.phone}</p>
            </div>
            <div>
              <span className="font-bold uppercase text-slate-400 block">
                Espaces Réservés
              </span>
              {reservation.items.map((i) => (
                <p key={i.id} className="font-semibold text-slate-900">
                  • {i.resourceName}
                </p>
              ))}
            </div>
            <div>
              <span className="font-bold uppercase text-slate-400 block">
                Dates de Sortie &amp; Retour
              </span>
              {firstItem && (
                <>
                  <p>
                    Sortie :{" "}
                    <strong>
                      {new Date(firstItem.startDate).toLocaleDateString("fr-FR")}
                    </strong>
                  </p>
                  <p>
                    Retour :{" "}
                    <strong>
                      {new Date(firstItem.endDate).toLocaleDateString("fr-FR")}
                    </strong>
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Tableau officiel avec les colonnes demandées */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Tableau de Comptage Contradictoire (Vaisselle, Chaises &amp;
              Couverts)
            </h2>

            {equipmentLines.length === 0 ? (
              <p className="text-xs text-slate-500 italic p-4 border border-slate-200 rounded-xl">
                Aucun matériel non-consommable n&apos;est inscrit sur ce dossier.
              </p>
            ) : (
              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 font-bold uppercase text-slate-800">
                    <th className="py-3 px-3 border-r border-slate-300">
                      Article (Assiette, Chaise, Verre, Couvert)
                    </th>
                    <th className="py-3 px-3 border-r border-slate-300 text-center w-28">
                      Quantité livrée
                    </th>
                    <th className="py-3 px-3 border-r border-slate-300 text-center w-36">
                      Quantité retournée intacte
                    </th>
                    <th className="py-3 px-3 border-r border-slate-300 text-center w-32">
                      Casse/Perte
                    </th>
                    <th className="py-3 px-3 text-right w-36">
                      Coût unitaire de remplacement
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {equipmentLines.map((eq) => {
                    const dr = damageByItem.get(eq.inventoryItemId);
                    const totalIncident = dr ? dr.brokenQty + dr.lostQty : null;
                    const intactQty =
                      totalIncident !== null
                        ? Math.max(0, eq.quantity - totalIncident)
                        : null;

                    return (
                      <tr key={eq.id}>
                        <td className="py-3 px-3 border-r border-slate-300 font-bold text-slate-900">
                          {eq.name}
                        </td>
                        <td className="py-3 px-3 border-r border-slate-300 text-center font-extrabold text-sm">
                          {eq.quantity}
                        </td>
                        <td className="py-3 px-3 border-r border-slate-300 text-center font-semibold">
                          {intactQty !== null
                            ? `${intactQty} / ${eq.quantity}`
                            : `_____ / ${eq.quantity}`}
                        </td>
                        <td className="py-3 px-3 border-r border-slate-300 text-center font-semibold text-red-700">
                          {dr
                            ? `${dr.brokenQty} cassé(s), ${dr.lostQty} perdu(s)`
                            : "____ cassé / ____ perdu"}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-slate-800">
                          {formatCurrency(
                            eq.replacementCost ?? eq.unitPrice * 5
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Double Signature Client / Gestionnaire */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div className="border border-slate-300 rounded-xl p-5 h-32 flex flex-col justify-between">
              <div>
                <p className="font-extrabold uppercase text-slate-800">
                  SIGNATURE DU GESTIONNAIRE DE STOCK PLAZA
                </p>
                <p className="text-[11px] text-slate-500">
                  Validation de la sortie et du pointage retour
                </p>
              </div>
              <p className="text-[10px] text-slate-400">Date &amp; Visa :</p>
            </div>

            <div className="border border-slate-300 rounded-xl p-5 h-32 flex flex-col justify-between">
              <div>
                <p className="font-extrabold uppercase text-slate-800">
                  SIGNATURE DU CLIENT / ORGANISATEUR
                </p>
                <p className="text-[11px] text-slate-500">
                  Reconnaît l&apos;exactitude des quantités livrées et retournées
                </p>
              </div>
              <p className="text-[10px] text-slate-400">Date &amp; Signature :</p>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DOCUMENT C : FACTURE DÉTAILLÉE, HISTORIQUE PAIEMENTS & CAUTION        */}
      {/* ===================================================================== */}
      {!isStockManagerOnly && effectiveDoc === "invoice" && (
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm p-8 sm:p-12 space-y-8 print:border-0 print:shadow-none print:p-0 text-slate-900">
          {/* En-tête de la Facture */}
          <div className="border-b-2 border-slate-900 pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600">
                  COMPLEXE PLAZA — SERVICE FACTURATION
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  FACTURE DÉTAILLÉE &amp; DÉCOMPTE DE CAUTION
                </h1>
                <p className="text-xs text-slate-600">
                  Réf. Réservation : <strong>{reservation.reference}</strong>
                </p>
              </div>
            </div>

            <div className="sm:text-right bg-slate-100 p-3.5 rounded-xl border border-slate-300 text-xs">
              <span className="font-bold uppercase text-slate-500 block">
                FACTURE N°
              </span>
              <span className="text-lg font-extrabold font-mono text-slate-900">
                {primaryInvoice
                  ? primaryInvoice.invoiceNumber
                  : `FAC-${reservation.reference.replace("PLZ-", "")}`}
              </span>
              <span className="block font-bold text-emerald-700 mt-0.5">
                Statut :{" "}
                {primaryInvoice ? primaryInvoice.paymentStatus : "UNPAID"}
              </span>
            </div>
          </div>

          {/* Client facturé */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <div>
              <span className="font-bold uppercase text-slate-400 block">
                Facturé à
              </span>
              <p className="font-extrabold text-sm text-slate-900">
                {reservation.user.firstName} {reservation.user.lastName}
              </p>
              {reservation.user.isCompany && (
                <p className="font-semibold text-slate-700">
                  {reservation.user.companyName} (NCC :{" "}
                  {reservation.user.taxId || "N/A"})
                </p>
              )}
              <p className="text-slate-600">
                {reservation.user.phone} • {reservation.user.email}
              </p>
            </div>
            <div className="sm:text-right">
              <span className="text-slate-500 block">Date d&apos;édition</span>
              <span className="font-bold text-slate-900">
                {new Date().toLocaleDateString("fr-FR")}
              </span>
            </div>
          </div>

          {/* Détail des lignes facturées */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              1. Détail des Prestations Facturées (Espaces, Matériel &amp;
              Boissons)
            </h2>

            <table className="w-full text-left border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 font-bold uppercase text-slate-700">
                  <th className="py-2.5 px-3 border-r border-slate-300">
                    Désignation de la Prestation
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-center">
                    Catégorie
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-center">
                    Quantité / Durée
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-300 text-right">
                    Prix Unitaire
                  </th>
                  <th className="py-2.5 px-3 text-right">Total Ligne</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {reservation.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-3 border-r border-slate-300 font-bold">
                      {item.resourceName}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-center">
                      Location Espace
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-center">
                      Forfait période
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-right">
                      {formatCurrency(item.price)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold">
                      {formatCurrency(item.price)}
                    </td>
                  </tr>
                ))}

                {reservation.equipments.map((eq) => (
                  <tr key={eq.id}>
                    <td className="py-2.5 px-3 border-r border-slate-300 font-semibold">
                      {eq.name}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-center">
                      {eq.category === "EQUIPMENT"
                        ? "Matériel Réception"
                        : "Boisson / Cave"}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-center font-bold">
                      {eq.quantity}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-300 text-right">
                      {formatCurrency(eq.unitPrice)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold">
                      {formatCurrency(eq.quantity * eq.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-900 font-extrabold text-sm">
                  <td colSpan={4} className="py-3 px-3 text-right">
                    TOTAL GÉNÉRAL DES PRESTATIONS (Espaces :{" "}
                    {formatCurrency(resourcesSubtotal)} • Matériel :{" "}
                    {formatCurrency(equipmentSubtotal)} • Boissons :{" "}
                    {formatCurrency(consumablesSubtotal)})
                  </td>
                  <td className="py-3 px-3 text-right text-slate-900">
                    {formatCurrency(reservation.totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* 2. Historique des paiements effectués */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              2. Historique des Paiements Effectués (Acomptes &amp; Règlements)
            </h2>

            {!primaryInvoice || primaryInvoice.payments.length === 0 ? (
              <p className="text-xs text-slate-500 italic p-3 border border-slate-200 rounded-xl">
                Aucun versement enregistré à ce jour sur cette facture.
              </p>
            ) : (
              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 font-bold uppercase text-slate-700">
                    <th className="py-2 px-3 border-r border-slate-300">
                      Date du versement
                    </th>
                    <th className="py-2 px-3 border-r border-slate-300">
                      Mode de paiement
                    </th>
                    <th className="py-2 px-3 border-r border-slate-300">
                      Référence Transaction / Reçu
                    </th>
                    <th className="py-2 px-3 text-right">Montant Versé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {primaryInvoice.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 border-r border-slate-300">
                        {new Date(p.paidAt).toLocaleDateString("fr-FR")}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-300 font-semibold">
                        {p.paymentMethod}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-300 font-mono">
                        {p.reference || "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-700">
                        {formatCurrency(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300">
                <span className="text-slate-500 block">Total Facturé</span>
                <span className="text-base font-extrabold">
                  {formatCurrency(reservation.totalAmount)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300">
                <span className="text-emerald-800 block">Total Payé</span>
                <span className="text-base font-extrabold text-emerald-800">
                  {formatCurrency(reservation.depositPaid)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300">
                <span className="text-amber-900 font-semibold block">
                  Reste à Payer sur Facture
                </span>
                <span className="text-base font-extrabold text-amber-950">
                  {formatCurrency(remainingBalance)}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Décompte officiel de la Caution (Caution versée - Casses = Montant à restituer) */}
          <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-900 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-amber-600" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                3. Décompte de la Caution Matériel (Restitution Client)
              </h2>
            </div>

            {reservation.damageReports.length > 0 && (
              <div className="text-xs space-y-1">
                <p className="font-bold text-red-700">
                  Détail des casses / pertes imputées (DamageReport) :
                </p>
                {reservation.damageReports.map((dr) => (
                  <p key={dr.id} className="text-slate-700">
                    • {dr.itemName} : {dr.brokenQty} cassé(s), {dr.lostQty}{" "}
                    perdu(s) →{" "}
                    <strong className="text-red-700">
                      -{formatCurrency(dr.deductedAmount)}
                    </strong>
                  </p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-white border border-slate-300">
                <span className="text-slate-500 block">
                  Caution initiale versée
                </span>
                <span className="text-lg font-extrabold text-slate-900">
                  {formatCurrency(reservation.cautionPaid)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-white border border-red-300">
                <span className="text-red-700 block">
                  Moins : Total des Casses &amp; Pertes
                </span>
                <span className="text-lg font-extrabold text-red-600">
                  - {formatCurrency(totalDamagesAmount)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-900 text-white">
                <span className="text-amber-300 font-bold block">
                  = MONTANT DE CAUTION À RESTITUER
                </span>
                <span className="text-xl font-extrabold text-emerald-400">
                  {formatCurrency(cautionToRefund)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
