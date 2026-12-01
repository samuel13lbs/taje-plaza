import { describe, expect, it } from "vitest";
import {
  PaymentWebhookBusinessError,
  signPaymentWebhookPayload,
  verifyClientIdentityForReservation,
  verifyPaymentWebhookSignature,
} from "@/lib/payment-gateway";

describe("payment-gateway.ts", () => {
  it("signe et vérifie une charge utile webhook HMAC-SHA256 et rejette toute altération", () => {
    const raw = JSON.stringify({
      transactionId: "TXN-PLZ-100",
      reservationReference: "PLZ-261201-1001",
      amount: 150000,
      status: "SUCCEEDED",
    });
    const secret = "test-webhook-secret-123";
    const sig = signPaymentWebhookPayload(raw, secret);

    expect(verifyPaymentWebhookSignature(raw, sig, secret)).toBe(true);
    expect(verifyPaymentWebhookSignature(raw, `sha256=${sig}`, secret)).toBe(
      true
    );
    expect(
      verifyPaymentWebhookSignature(
        raw.replace("150000", "999999"),
        sig,
        secret
      )
    ).toBe(false);
    expect(verifyPaymentWebhookSignature(raw, "bad-signature", secret)).toBe(
      false
    );
    expect(verifyPaymentWebhookSignature(raw, null, secret)).toBe(false);
  });

  it("vérifie l'identité du client par email ou numéro de téléphone / 4 derniers chiffres", () => {
    const user = {
      email: "Client.VIP@Plaza.ci",
      phone: "+225 07 12 34 56 78",
    };

    expect(verifyClientIdentityForReservation(user, "client.vip@plaza.ci")).toBe(
      true
    );
    expect(verifyClientIdentityForReservation(user, "0712345678")).toBe(true);
    expect(verifyClientIdentityForReservation(user, "0599887766")).toBe(false);
    expect(verifyClientIdentityForReservation(user, "5678")).toBe(true);
    expect(verifyClientIdentityForReservation(user, "+2250712345678")).toBe(
      true
    );
    expect(verifyClientIdentityForReservation(user, "9999")).toBe(false);
    expect(verifyClientIdentityForReservation(user, "678")).toBe(false);
  });

  it("expose PaymentWebhookBusinessError avec code HTTP métier explicite", () => {
    const err = new PaymentWebhookBusinessError("Dossier déjà soldé", 409);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("PaymentWebhookBusinessError");
    expect(err.statusCode).toBe(409);
    expect(err.message).toBe("Dossier déjà soldé");
  });
});
