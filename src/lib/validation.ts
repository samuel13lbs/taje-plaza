import { z } from "zod";

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  return first?.message || "Les données fournies sont invalides.";
}

const isoDateStringSchema = z
  .string("La date est obligatoire.")
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: "Date invalide.",
  });

const dateRangeSchema = z
  .object({
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message:
      "La date de départ / fin doit être postérieure à la date d'arrivée / début.",
  });

export const availabilityDatesSchema = dateRangeSchema;

export const loginSchema = z.object({
  email: z
    .string("L'adresse email est obligatoire.")
    .trim()
    .toLowerCase()
    .email("Veuillez saisir une adresse email valide."),
  password: z
    .string("Le mot de passe est obligatoire.")
    .min(1, "Veuillez renseigner votre mot de passe.")
    .max(200, "Mot de passe trop long."),
  callbackUrl: z.string().optional().default(""),
});

const inventorySelectionLineSchema = z.object({
  inventoryItemId: z.string().trim().min(1, "Identifiant d'article manquant."),
  quantity: z.coerce
    .number("Quantité invalide.")
    .int("La quantité doit être un entier.")
    .min(0, "La quantité ne peut pas être négative.")
    .max(100000, "Quantité excessive."),
});

const bookingClientSchema = z.object({
  firstName: z
    .string("Le prénom est obligatoire.")
    .trim()
    .min(1, "Veuillez renseigner votre prénom.")
    .max(100, "Prénom trop long."),
  lastName: z
    .string("Le nom est obligatoire.")
    .trim()
    .min(1, "Veuillez renseigner votre nom.")
    .max(100, "Nom trop long."),
  email: z
    .string("L'email est obligatoire.")
    .trim()
    .toLowerCase()
    .email("Veuillez saisir une adresse email valide."),
  phone: z
    .string("Le numéro de téléphone est obligatoire.")
    .trim()
    .min(6, "Veuillez saisir un numéro de téléphone valide.")
    .max(40, "Numéro de téléphone trop long."),
  isCompany: z.boolean().optional().default(false),
  companyName: z.string().trim().max(150).optional(),
  taxId: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const publicBookingSchema = z
  .object({
    mode: z.enum(["EVENT_ONLY", "STAY_ONLY", "PACK_COMBINED"]),
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    splitRoomDates: z.boolean().optional().default(false),
    roomStartDate: isoDateStringSchema.optional(),
    roomEndDate: isoDateStringSchema.optional(),
    selectedResourceIds: z
      .array(z.string().trim().min(1))
      .min(
        1,
        "Veuillez sélectionner au moins un espace (Salle ou Chambre) à l'étape 1."
      ),
    selectedInventory: z.array(inventorySelectionLineSchema).default([]),
    client: bookingClientSchema,
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: "Les dates de réservation sont invalides.",
  })
  .refine(
    (d) => {
      if (!d.splitRoomDates) return true;
      if (!d.roomStartDate || !d.roomEndDate) return false;
      return new Date(d.roomEndDate) > new Date(d.roomStartDate);
    },
    {
      message:
        "Les dates dissociées des Suites / Chambres sont invalides (départ postérieur à l'arrivée requis).",
    }
  );

export const staffReservationSchema = z
  .object({
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    selectedResourceIds: z
      .array(z.string().trim().min(1))
      .min(1, "Veuillez sélectionner au moins une salle ou chambre."),
    selectedInventory: z.array(inventorySelectionLineSchema).default([]),
    client: bookingClientSchema,
    customTotalAmount: z.number().min(0).nullable().optional(),
    customCautionAmount: z.number().min(0).nullable().optional(),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: "Les dates de réservation sont invalides.",
  });

export const recordPaymentSchema = z.object({
  reservationId: z
    .string("Identifiant de réservation manquant.")
    .trim()
    .min(1, "Identifiant de réservation manquant."),
  amount: z.coerce
    .number("Montant de paiement invalide.")
    .positive("Le montant du paiement doit être supérieur à 0.")
    .max(1000000000, "Montant de paiement invalide."),
  paymentMethod: z.enum(
    ["MOBILE_MONEY", "CASH", "BANK_TRANSFER", "CREDIT_CARD"],
    { message: "Mode de paiement invalide." }
  ),
  reference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || undefined),
});

export const expressBeverageSchema = z.object({
  reservationId: z
    .string()
    .trim()
    .min(1, "Réservation ou boisson non spécifiée."),
  inventoryItemId: z
    .string()
    .trim()
    .min(1, "Réservation ou boisson non spécifiée."),
  quantity: z.coerce
    .number("Quantité invalide.")
    .int("La quantité doit être un nombre entier.")
    .positive("Veuillez saisir une quantité supérieure à 0.")
    .max(50000, "Quantité excessive."),
});

export const returnBeverageSchema = z.object({
  reservationId: z.string().trim().min(1, "Paramètres de retour manquants."),
  inventoryItemId: z.string().trim().min(1, "Paramètres de retour manquants."),
  returnedQty: z.coerce
    .number("Quantité retournée invalide.")
    .int("La quantité retournée doit être un nombre entier.")
    .positive("La quantité retournée doit être supérieure à 0.")
    .max(50000, "Quantité excessive."),
});

export const damageReportPayloadSchema = z.object({
  reservationId: z
    .string()
    .trim()
    .min(1, "Identifiant de réservation manquant."),
  generalNotes: z.string().trim().max(2000).optional(),
  lines: z.array(
    z.object({
      inventoryItemId: z.string().trim().min(1, "Identifiant d'article requis."),
      brokenQty: z.coerce.number().int().min(0).max(50000),
      lostQty: z.coerce.number().int().min(0).max(50000),
      notes: z.string().trim().max(500).optional(),
    })
  ),
});

export const adjustCautionSchema = z.object({
  reservationId: z
    .string()
    .trim()
    .min(1, "Identifiant de réservation manquant."),
  cautionPaid: z.coerce
    .number("Montant de caution invalide.")
    .min(0, "Montant de caution invalide (doit être >= 0).")
    .max(1000000000, "Montant de caution excessif."),
  reason: z.string().trim().max(500).optional(),
});

export const createInventoryItemSchema = z
  .object({
    name: z
      .string("Le nom de l'article est obligatoire.")
      .trim()
      .min(1, "Le nom de l'article est obligatoire.")
      .max(160, "Nom d'article trop long."),
    category: z.enum(["EQUIPMENT", "CONSUMABLE"], {
      message: "Catégorie d'inventaire invalide.",
    }),
    unitPrice: z.coerce
      .number("Le prix unitaire doit être un montant valide.")
      .min(0, "Le prix unitaire doit être positif ou nul.")
      .max(100000000),
    replacementCost: z.preprocess(
      (val) => (val === "" || val === null || val === undefined ? null : val),
      z.coerce
        .number("Coût de remplacement invalide.")
        .min(0, "Le coût de remplacement doit être positif ou nul.")
        .nullable()
    ),
    totalQuantity: z.coerce
      .number("Quantité initiale invalide.")
      .int("La quantité initiale doit être entière.")
      .min(0, "La quantité initiale doit être supérieure ou égale à 0.")
      .max(1000000),
    minStockAlert: z.coerce
      .number()
      .int()
      .min(0, "Le seuil d'alerte doit être >= 0.")
      .max(1000000)
      .default(10),
  })
  .transform((data) => ({
    ...data,
    replacementCost:
      data.category === "EQUIPMENT" ? data.replacementCost : null,
  }));

export const restockInventorySchema = z.object({
  inventoryItemId: z
    .string()
    .trim()
    .min(1, "Identifiant d'article manquant."),
  quantity: z.coerce
    .number("Quantité invalide.")
    .int("La quantité doit être entière.")
    .positive("La quantité à réapprovisionner doit être supérieure à 0.")
    .max(1000000),
  description: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || "Réapprovisionnement manuel du stock"),
});

export const stockOutSchema = z.object({
  inventoryItemId: z
    .string()
    .trim()
    .min(1, "Identifiant d'article manquant."),
  quantity: z.coerce
    .number("Quantité invalide.")
    .int("La quantité doit être entière.")
    .positive("Veuillez saisir une quantité valide supérieure à 0.")
    .max(1000000),
  type: z
    .enum(["CONSUMPTION", "DAMAGE", "CORRECTION"])
    .optional()
    .default("CONSUMPTION"),
  description: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform(
      (v) => v || "Sortie de stock enregistrée depuis le back-office"
    ),
});

export const updateInventoryPricingSchema = z.object({
  inventoryItemId: z
    .string()
    .trim()
    .min(1, "Identifiant et désignation de l'article obligatoires."),
  name: z
    .string()
    .trim()
    .min(1, "Identifiant et désignation de l'article obligatoires.")
    .max(160),
  unitPrice: z.coerce
    .number("Le prix unitaire doit être un montant valide.")
    .min(0, "Le prix unitaire doit être positif ou nul."),
  replacementCost: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? null : val),
    z.coerce
      .number("Le coût de remplacement doit être valide.")
      .min(0, "Le coût de remplacement doit être valide.")
      .nullable()
  ),
  minStockAlert: z.coerce.number().int().min(0).max(1000000).optional(),
});

const optionalPriceSchema = z.preprocess(
  (val) => (val === "" || val === null || val === undefined ? null : val),
  z.coerce
    .number("Le tarif week-end doit être un montant valide.")
    .min(0, "Le tarif week-end doit être un montant valide.")
    .nullable()
);

export const createResourceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Le nom et la description sont obligatoires.")
    .max(160),
  type: z.enum(["VENUE", "ROOM"], { message: "Type de ressource invalide." }),
  description: z
    .string()
    .trim()
    .min(1, "Le nom et la description sont obligatoires.")
    .max(3000),
  capacity: z.coerce
    .number("Capacité invalide.")
    .int("La capacité doit être entière.")
    .positive("La capacité doit être un nombre supérieur à 0.")
    .max(50000),
  basePrice: z.coerce
    .number("Le tarif de base doit être un montant valide.")
    .min(0, "Le tarif de base doit être un montant valide.")
    .max(1000000000),
  weekendPrice: optionalPriceSchema,
  status: z
    .enum(["AVAILABLE", "OCCUPIED", "MAINTENANCE", "CLEANING"])
    .optional()
    .default("AVAILABLE"),
  imageUrl: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .refine(
      (val) =>
        !val ||
        val.startsWith("http://") ||
        val.startsWith("https://") ||
        val.startsWith("/"),
      { message: "URL d'image invalide." }
    ),
});

export const updateResourcePricingSchema = z.object({
  resourceId: z
    .string()
    .trim()
    .min(1, "Identifiant, nom et description obligatoires."),
  name: z
    .string()
    .trim()
    .min(1, "Identifiant, nom et description obligatoires.")
    .max(160),
  description: z
    .string()
    .trim()
    .min(1, "Identifiant, nom et description obligatoires.")
    .max(3000),
  capacity: z.coerce
    .number("La capacité doit être supérieure à 0.")
    .int("La capacité doit être entière.")
    .positive("La capacité doit être supérieure à 0.")
    .max(50000),
  basePrice: z.coerce
    .number("Le tarif de base doit être un montant valide.")
    .min(0, "Le tarif de base doit être un montant valide."),
  weekendPrice: optionalPriceSchema,
});

export const createResourceBlockSchema = z
  .object({
    resourceId: z
      .string()
      .trim()
      .min(1, "Tous les champs du blocage de maintenance sont requis."),
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    reason: z
      .string()
      .trim()
      .min(1, "Tous les champs du blocage de maintenance sont requis.")
      .max(500),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: "La date de fin doit être postérieure à la date de début.",
  });

export const staffReportRoomIssueSchema = z.object({
  resourceId: z.string().trim().min(1, "Identifiant de chambre manquant."),
  reason: z
    .string()
    .trim()
    .min(1, "Veuillez indiquer la nature du problème technique.")
    .max(500),
  durationDays: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .optional()
    .default(2),
});

export const quickSearchSchema = z.object({
  query: z.string().trim().max(120).default(""),
});

export const createStaffUserSchema = z.object({
  firstName: z
    .string("Le prénom est obligatoire.")
    .trim()
    .min(1, "Le prénom est obligatoire.")
    .max(100),
  lastName: z
    .string("Le nom est obligatoire.")
    .trim()
    .min(1, "Le nom est obligatoire.")
    .max(100),
  email: z
    .string("L'email est obligatoire.")
    .trim()
    .toLowerCase()
    .email("Veuillez saisir une adresse email valide."),
  phone: z
    .string("Le numéro de téléphone est obligatoire.")
    .trim()
    .min(6, "Numéro de téléphone invalide.")
    .max(40),
  role: z.enum(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"], {
    message: "Rôle utilisateur invalide.",
  }),
  password: z
    .string("Le mot de passe est obligatoire.")
    .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
    .max(200),
});

export const updateStaffUserRoleSchema = z.object({
  userId: z.string().trim().min(1, "Identifiant utilisateur manquant."),
  role: z.enum(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"], {
    message: "Rôle utilisateur invalide.",
  }),
});

export const resetStaffPasswordSchema = z.object({
  userId: z.string().trim().min(1, "Identifiant utilisateur manquant."),
  newPassword: z
    .string("Le nouveau mot de passe est obligatoire.")
    .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
    .max(200),
});

export const updateReservationSchema = z
  .object({
    reservationId: z
      .string()
      .trim()
      .min(1, "Identifiant de réservation manquant."),
    startDate: isoDateStringSchema,
    endDate: isoDateStringSchema,
    selectedResourceIds: z
      .array(z.string().trim().min(1))
      .min(1, "Veuillez sélectionner au moins une salle ou chambre."),
    selectedInventory: z.array(inventorySelectionLineSchema).default([]),
    notes: z.string().trim().max(2000).optional(),
    customTotalAmount: z.number().min(0).nullable().optional(),
    customCautionAmount: z.number().min(0).nullable().optional(),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: "Les dates de réservation sont invalides.",
  });

export const recordSettlementSchema = z.object({
  reservationId: z
    .string()
    .trim()
    .min(1, "Identifiant de réservation manquant."),
  type: z.enum(["CAUTION_REFUND", "PAYMENT_REFUND"], {
    message: "Type d'opération de règlement invalide.",
  }),
  amount: z.coerce
    .number("Montant invalide.")
    .positive("Le montant doit être supérieur à 0.")
    .max(1000000000),
  paymentMethod: z.enum(
    ["MOBILE_MONEY", "CASH", "BANK_TRANSFER", "CREDIT_CARD"],
    { message: "Mode de versement invalide." }
  ),
  reference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || undefined),
  notes: z.string().trim().max(500).optional(),
});

export const clientTrackingLookupSchema = z.object({
  reference: z
    .string("La référence de réservation est obligatoire.")
    .trim()
    .toUpperCase()
    .min(4, "Veuillez saisir une référence valide (ex: PLZ-... ).")
    .max(60),
  verifier: z
    .string("Veuillez renseigner votre email ou numéro de téléphone.")
    .trim()
    .min(4, "Saisissez votre email ou au moins les 4 derniers chiffres du téléphone.")
    .max(160),
});

export const checkoutPaymentSchema = z.object({
  reference: z
    .string("La référence de réservation est obligatoire.")
    .trim()
    .toUpperCase()
    .min(4)
    .max(60),
  verifier: z
    .string("Vérification d'identité requise.")
    .trim()
    .min(4)
    .max(160),
  amount: z.coerce
    .number("Montant invalide.")
    .positive("Le montant à régler doit être supérieur à 0.")
    .max(1000000000),
  paymentMethod: z.enum(["MOBILE_MONEY", "CREDIT_CARD"], {
    message: "Seuls Mobile Money et Carte Bancaire sont acceptés en ligne.",
  }),
});

export const paymentWebhookSchema = z.object({
  eventId: z.string().trim().min(1).max(120).optional(),
  transactionId: z
    .string("L'identifiant de transaction est obligatoire.")
    .trim()
    .min(3, "Identifiant de transaction invalide.")
    .max(120),
  reservationReference: z
    .string("La référence de réservation est obligatoire.")
    .trim()
    .toUpperCase()
    .min(4)
    .max(60),
  amount: z.coerce
    .number("Montant webhook invalide.")
    .positive("Le montant webhook doit être positif.")
    .max(1000000000),
  paymentMethod: z
    .enum(["MOBILE_MONEY", "CREDIT_CARD", "BANK_TRANSFER", "CASH"], {
      message: "Mode de paiement webhook invalide.",
    })
    .default("MOBILE_MONEY"),
  provider: z.string().trim().min(1).max(60).default("SIMULATION"),
  status: z.enum(["SUCCEEDED", "FAILED"], {
    message: "Statut webhook invalide.",
  }),
});

export const updateResourceImagesSchema = z.object({
  resourceId: z
    .string("Identifiant de ressource manquant.")
    .trim()
    .min(1, "Identifiant de ressource manquant."),
  images: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(500)
        .refine(
          (val) =>
            val.startsWith("https://") ||
            val.startsWith("http://") ||
            val.startsWith("/uploads/"),
          {
            message:
              "Chaque image doit être une URL http(s):// ou un fichier /uploads/.",
          }
        )
    )
    .max(12, "Maximum 12 photos par ressource."),
});
