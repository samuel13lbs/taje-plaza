import { formatCurrency } from "@/lib/utils";

/**
 * Nettoie un numéro de téléphone pour générer un lien WhatsApp officiel `https://wa.me/{phone}`.
 * Gère notamment les numéros avec préfixe `+225`, `00225`, espaces, tirets,
 * ainsi que les numéros ivoiriens locaux à 10 chiffres commençant par `0`.
 */
export function formatWhatsAppPhone(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  // Format national Côte d'Ivoire (10 chiffres commençant par 0) -> indicatif +225
  if (digits.length === 10 && digits.startsWith("0")) {
    digits = `225${digits}`;
  }

  if (digits.length < 8) {
    return null;
  }

  return digits;
}

/**
 * Construit l'URL `https://wa.me/{phone}?text=...` prête à ouvrir dans un nouvel onglet.
 */
export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  message: string
): string | null {
  const cleanPhone = formatWhatsAppPhone(rawPhone);
  if (!cleanPhone) return null;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

function formatDateFr(iso?: string | null): string {
  if (!iso) return "À confirmer";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "À confirmer";
  return d.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export interface WhatsAppReservationContext {
  reference: string;
  clientName: string;
  companyName?: string | null;
  resources: Array<{ name: string; price: number }>;
  startDate?: string | null;
  endDate?: string | null;
  totalAmount: number;
  depositPaid: number;
  cautionPaid: number;
  equipmentsCount?: number;
}

/**
 * Message WhatsApp a) "Confirmer la demande & Demander l'acompte"
 */
export function buildWhatsAppQuoteRequestMessage(
  ctx: WhatsAppReservationContext
): string {
  const recommendedDeposit = Math.round(ctx.totalAmount * 0.5);
  const linesText =
    ctx.resources.length > 0
      ? ctx.resources.map((r) => `• ${r.name} (${formatCurrency(r.price)})`).join("\n")
      : "• Espaces à confirmer";

  return [
    `Bonjour ${ctx.clientName}${ctx.companyName ? ` (${ctx.companyName})` : ""},`,
    "",
    `Nous vous remercions pour votre demande de réservation au *Complexe PLAZA* !`,
    `📌 *Référence devis :* ${ctx.reference}`,
    `📅 *Période :* Du ${formatDateFr(ctx.startDate)} au ${formatDateFr(ctx.endDate)}`,
    "",
    `*Récapitulatif de votre devis :*`,
    linesText,
    ctx.equipmentsCount && ctx.equipmentsCount > 0
      ? `• Dotation matériel & boissons : ${ctx.equipmentsCount} ligne(s) incluse(s)`
      : null,
    "",
    `💰 *Total Prestations :* ${formatCurrency(ctx.totalAmount)}`,
    ctx.cautionPaid > 0
      ? `🛡️ *Caution matériel prévue (restituable) :* ${formatCurrency(ctx.cautionPaid)}`
      : null,
    "",
    `Pour bloquer définitivement vos dates sur notre planning, merci de bien vouloir verser un *acompte de confirmation de 50% soit ${formatCurrency(recommendedDeposit)}* (Mobile Money, espèces ou virement bancaire) en précisant la référence *${ctx.reference}*.`,
    "",
    `Cordialement,`,
    `La Direction — Complexe PLAZA`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/**
 * Message WhatsApp b) "Confirmer la réception de l'acompte"
 */
export function buildWhatsAppDepositConfirmationMessage(
  ctx: WhatsAppReservationContext
): string {
  const remainingBalance = Math.max(0, ctx.totalAmount - ctx.depositPaid);

  return [
    `Bonjour ${ctx.clientName}${ctx.companyName ? ` (${ctx.companyName})` : ""},`,
    "",
    `✅ Nous vous confirmons la *bonne réception de votre acompte* au *Complexe PLAZA* !`,
    `Votre dossier est désormais *CONFIRMÉ* sur notre calendrier officiel.`,
    "",
    `📌 *Référence :* ${ctx.reference}`,
    `📅 *Dates :* Du ${formatDateFr(ctx.startDate)} au ${formatDateFr(ctx.endDate)}`,
    `💵 *Montant total du devis :* ${formatCurrency(ctx.totalAmount)}`,
    `✔️ *Acompte / Montants encaissés :* ${formatCurrency(ctx.depositPaid)}`,
    `⏳ *Solde restant à régler :* ${formatCurrency(remainingBalance)}`,
    `🛡️ *Caution matériel prévue avant remise des clés :* ${formatCurrency(ctx.cautionPaid)}`,
    "",
    `Notre équipe logistique reste à votre écoute pour finaliser les derniers préparatifs de votre événement.`,
    "",
    `Bien cordialement,`,
    `La Réception — Complexe PLAZA`,
  ].join("\n");
}

/**
 * Message WhatsApp c) "Envoyer le bilan de clôture & restitution de caution"
 */
export function buildWhatsAppClosureSummaryMessage(
  ctx: WhatsAppReservationContext & {
    totalDamageAmount: number;
    cautionToRefund: number;
    extraBalanceDue: number;
    damageDetails?: Array<{
      itemName: string;
      brokenQty: number;
      lostQty: number;
      deductedAmount: number;
    }>;
  }
): string {
  const remainingServiceBalance = Math.max(0, ctx.totalAmount - ctx.depositPaid);
  const damageLines =
    ctx.damageDetails && ctx.damageDetails.length > 0
      ? ctx.damageDetails
          .filter((d) => d.deductedAmount > 0 || d.brokenQty > 0 || d.lostQty > 0)
          .map(
            (d) =>
              `• ${d.itemName} : ${d.brokenQty} cassé(s), ${d.lostQty} manquant(s) (-${formatCurrency(d.deductedAmount)})`
          )
      : [];

  return [
    `Bonjour ${ctx.clientName}${ctx.companyName ? ` (${ctx.companyName})` : ""},`,
    "",
    `Merci d'avoir choisi le *Complexe PLAZA* pour votre événement (*Réf. ${ctx.reference}*).`,
    `Voici votre *bilan de clôture & décompte de caution* suite à l'état des lieux de sortie :`,
    "",
    `🛡️ *Caution versée :* ${formatCurrency(ctx.cautionPaid)}`,
    `⚠️ *Total retenues (casses / pertes) :* ${formatCurrency(ctx.totalDamageAmount)}`,
    ...(damageLines.length > 0
      ? damageLines
      : ["✅ Matériel retourné 100% intact (aucune retenue)."]),
    "",
    ctx.extraBalanceDue > 0
      ? `📌 *Complément à régulariser (dépassement caution) :* ${formatCurrency(ctx.extraBalanceDue)}`
      : `💚 *Montant net de caution à vous restituer :* *${formatCurrency(ctx.cautionToRefund)}*`,
    remainingServiceBalance > 0
      ? `⏳ *Solde prestations restant dû :* ${formatCurrency(remainingServiceBalance)}`
      : `✔️ *Facture prestations :* Soldée intégralement`,
    "",
    `Merci de votre confiance et au plaisir de vous accueillir à nouveau au Complexe PLAZA !`,
  ].join("\n");
}
