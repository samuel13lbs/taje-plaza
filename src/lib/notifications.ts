import { formatCurrency } from "@/lib/utils";

export interface NotificationDispatchResult {
  sent: boolean;
  provider: "resend" | "webhook" | "console";
  error?: string;
}

interface EmailDispatchInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  eventTag: string;
}

async function dispatchEmail(
  input: EmailDispatchInput
): Promise<NotificationDispatchResult> {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const emailWebhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  const fromEmail =
    process.env.NOTIFICATION_FROM_EMAIL?.trim() ||
    "Complexe PLAZA <reservations@complexe-plaza.com>";

  try {
    if (resendApiKey) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        return {
          sent: false,
          provider: "resend",
          error: `Resend HTTP ${response.status}: ${body.slice(0, 200)}`,
        };
      }
      return { sent: true, provider: "resend" };
    }

    if (emailWebhookUrl) {
      const response = await fetch(emailWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: input.to,
          subject: input.subject,
          html: input.html,
          text: input.text,
          eventTag: input.eventTag,
        }),
      });
      if (!response.ok) {
        return {
          sent: false,
          provider: "webhook",
          error: `Webhook email HTTP ${response.status}`,
        };
      }
      return { sent: true, provider: "webhook" };
    }

    if (process.env.NODE_ENV !== "test") {
      console.info(
        `[Notification DEV:${input.eventTag}] À ${input.to} — ${input.subject}`
      );
    }
    return { sent: true, provider: "console" };
  } catch (error: unknown) {
    return {
      sent: false,
      provider: resendApiKey ? "resend" : emailWebhookUrl ? "webhook" : "console",
      error:
        error instanceof Error
          ? error.message
          : "Erreur réseau lors de l'envoi email.",
    };
  }
}

export async function sendBookingConfirmationEmail(params: {
  to: string;
  clientName: string;
  reference: string;
  totalAmount: number;
  cautionAmount: number;
}): Promise<NotificationDispatchResult> {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";
  const trackingUrl = `${baseUrl}/suivi?ref=${encodeURIComponent(params.reference)}`;
  const depositRequired = Math.round(params.totalAmount * 0.5);

  const subject = `[Complexe PLAZA] Devis & Dossier #${params.reference} enregistré`;
  const text = [
    `Bonjour ${params.clientName},`,
    `Votre demande de réservation #${params.reference} a bien été enregistrée (statut PENDING).`,
    `Total prestations : ${formatCurrency(params.totalAmount)}`,
    `Acompte conseillé (50 %) : ${formatCurrency(depositRequired)}`,
    `Caution matériel prévue : ${formatCurrency(params.cautionAmount)}`,
    `Suivre votre dossier, imprimer votre devis PDF et régler votre acompte en ligne : ${trackingUrl}`,
  ].join("\n\n");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
      <h2 style="color:#0f172a;">Complexe PLAZA — Confirmation de demande</h2>
      <p>Bonjour <strong>${params.clientName}</strong>,</p>
      <p>Votre dossier <strong style="font-family:monospace;">#${params.reference}</strong> est enregistré au statut <strong>PENDING</strong>.</p>
      <ul>
        <li><strong>Total Prestations :</strong> ${formatCurrency(params.totalAmount)}</li>
        <li><strong>Acompte requis (50 %) :</strong> ${formatCurrency(depositRequired)}</li>
        <li><strong>Caution Matériel :</strong> ${formatCurrency(params.cautionAmount)}</li>
      </ul>
      <p><a href="${trackingUrl}" style="display:inline-block;padding:10px 18px;background:#f59e0b;color:#0f172a;text-decoration:none;font-weight:bold;border-radius:8px;">Suivre mon dossier &amp; Régler en ligne</a></p>
    </div>
  `;

  return dispatchEmail({
    to: params.to,
    subject,
    text,
    html,
    eventTag: "BOOKING_CREATED",
  });
}

export async function sendPaymentReceiptEmail(params: {
  to: string;
  clientName: string;
  reference: string;
  amountPaidNow: number;
  totalDepositPaid: number;
  totalAmount: number;
  transactionId?: string | null;
}): Promise<NotificationDispatchResult> {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";
  const trackingUrl = `${baseUrl}/suivi?ref=${encodeURIComponent(params.reference)}`;
  const remaining = Math.max(0, params.totalAmount - params.totalDepositPaid);

  const subject = `[Complexe PLAZA] Reçu de paiement #${params.reference} (${formatCurrency(params.amountPaidNow)})`;
  const text = [
    `Bonjour ${params.clientName},`,
    `Nous confirmons la réception de votre paiement de ${formatCurrency(params.amountPaidNow)} sur le dossier #${params.reference}.`,
    params.transactionId ? `Transaction : ${params.transactionId}` : "",
    `Total encaissé : ${formatCurrency(params.totalDepositPaid)} / ${formatCurrency(params.totalAmount)}`,
    `Solde restant : ${formatCurrency(remaining)}`,
    `Consulter votre reçu et votre dossier : ${trackingUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
      <h2 style="color:#065f46;">Paiement confirmé — Complexe PLAZA</h2>
      <p>Bonjour <strong>${params.clientName}</strong>,</p>
      <p>Votre règlement de <strong>${formatCurrency(params.amountPaidNow)}</strong> pour le dossier <strong>#${params.reference}</strong> a été validé.</p>
      <ul>
        <li><strong>Total encaissé :</strong> ${formatCurrency(params.totalDepositPaid)}</li>
        <li><strong>Solde restant :</strong> ${formatCurrency(remaining)}</li>
        ${params.transactionId ? `<li><strong>Référence transaction :</strong> ${params.transactionId}</li>` : ""}
      </ul>
      <p><a href="${trackingUrl}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:bold;border-radius:8px;">Télécharger mon reçu / suivi</a></p>
    </div>
  `;

  return dispatchEmail({
    to: params.to,
    subject,
    text,
    html,
    eventTag: "PAYMENT_CONFIRMED",
  });
}
