export interface SerializedStockMovement {
  id: string;
  inventoryItemId: string;
  type: "RESTOCK" | "CONSUMPTION" | "DAMAGE" | "CORRECTION";
  quantity: number;
  description: string | null;
  createdAt: string;
}

export interface SerializedInventoryItem {
  id: string;
  name: string;
  category: "EQUIPMENT" | "CONSUMABLE";
  unitPrice: number;
  replacementCost: number | null;
  totalQuantity: number;
  availableQty: number;
  minStockAlert: number;
  updatedAt: string;
  stockMovements: SerializedStockMovement[];
}

export interface SerializedResourceBlock {
  id: string;
  resourceId: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface SerializedResource {
  id: string;
  name: string;
  type: "VENUE" | "ROOM";
  description: string;
  capacity: number;
  basePrice: number;
  weekendPrice: number | null;
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "CLEANING";
  images: string[];
  blocks: SerializedResourceBlock[];
}

export interface SerializedPayment {
  id: string;
  invoiceId: string;
  amount: number;
  paymentMethod: "CASH" | "MOBILE_MONEY" | "CREDIT_CARD" | "BANK_TRANSFER";
  reference: string | null;
  paidAt: string;
}

export interface SerializedInvoice {
  id: string;
  invoiceNumber: string;
  amountDue: number;
  amountPaid: number;
  paymentStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "REFUNDED";
  issuedAt: string;
  payments: SerializedPayment[];
}

export interface SerializedReservationItem {
  id: string;
  resourceId: string;
  resourceName: string;
  resourceType: "VENUE" | "ROOM";
  startDate: string;
  endDate: string;
  price: number;
}

export interface SerializedReservationEquipment {
  id: string;
  inventoryItemId: string;
  name: string;
  category: "EQUIPMENT" | "CONSUMABLE";
  quantity: number;
  unitPrice: number;
  replacementCost: number | null;
}

export interface SerializedDamageReport {
  id: string;
  reservationId: string;
  inventoryItemId: string;
  itemName: string;
  brokenQty: number;
  lostQty: number;
  deductedAmount: number;
  notes: string | null;
  createdAt: string;
}

export interface SerializedCautionSettlement {
  id: string;
  reservationId: string;
  type: "CAUTION_REFUND" | "PAYMENT_REFUND";
  amount: number;
  paymentMethod: "CASH" | "MOBILE_MONEY" | "CREDIT_CARD" | "BANK_TRANSFER";
  reference: string | null;
  notes: string | null;
  processedBy: string;
  settledAt: string;
}

export interface SerializedStaffUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: "ADMIN" | "RECEPTIONIST" | "STOCK_MANAGER";
  isActive: boolean;
  tokenVersion: number;
  createdAt: string;
}

export interface SerializedAuditLog {
  id: string;
  actorId: string | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata: string | null;
  createdAt: string;
}

export interface SerializedReservation {
  id: string;
  reference: string;
  status: "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  totalAmount: number;
  depositPaid: number;
  cautionPaid: number;
  notes: string | null;
  expiresAt?: string | null;
  createdAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    isCompany: boolean;
    companyName: string | null;
    taxId: string | null;
  };
  items: SerializedReservationItem[];
  equipments: SerializedReservationEquipment[];
  invoices: SerializedInvoice[];
  damageReports: SerializedDamageReport[];
  settlements?: SerializedCautionSettlement[];
}

export const FALLBACK_INVENTORY_ITEMS: SerializedInventoryItem[] = [
  {
    id: "seed-eq-1",
    name: "Chaise Napoléon Dorée (avec coussin)",
    category: "EQUIPMENT",
    unitPrice: 1500,
    replacementCost: 25000,
    totalQuantity: 600,
    availableQty: 600,
    minStockAlert: 100,
    updatedAt: new Date().toISOString(),
    stockMovements: [
      {
        id: "mov-1",
        inventoryItemId: "seed-eq-1",
        type: "RESTOCK",
        quantity: 600,
        description: "Dotation initiale du stock à l'ouverture (Seed ERP)",
        createdAt: new Date().toISOString(),
      },
    ],
  },
  {
    id: "seed-eq-2",
    name: "Assiette Plate en Porcelaine Blanche (Liséré Or)",
    category: "EQUIPMENT",
    unitPrice: 300,
    replacementCost: 3500,
    totalQuantity: 800,
    availableQty: 140,
    minStockAlert: 150,
    updatedAt: new Date().toISOString(),
    stockMovements: [
      {
        id: "mov-2",
        inventoryItemId: "seed-eq-2",
        type: "RESTOCK",
        quantity: 800,
        description: "Dotation initiale du stock à l'ouverture",
        createdAt: new Date().toISOString(),
      },
    ],
  },
  {
    id: "seed-eq-3",
    name: "Verre à Pied en Cristal (Eau & Vin)",
    category: "EQUIPMENT",
    unitPrice: 250,
    replacementCost: 3000,
    totalQuantity: 1000,
    availableQty: 1000,
    minStockAlert: 200,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-eq-4",
    name: "Fourchette de Table Inox 18/10",
    category: "EQUIPMENT",
    unitPrice: 100,
    replacementCost: 1500,
    totalQuantity: 800,
    availableQty: 800,
    minStockAlert: 150,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-eq-5",
    name: "Cuillère de Table Inox 18/10",
    category: "EQUIPMENT",
    unitPrice: 100,
    replacementCost: 1500,
    totalQuantity: 800,
    availableQty: 800,
    minStockAlert: 150,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-eq-6",
    name: "Couteau de Table Inox 18/10",
    category: "EQUIPMENT",
    unitPrice: 150,
    replacementCost: 2000,
    totalQuantity: 800,
    availableQty: 800,
    minStockAlert: 150,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-cons-1",
    name: "Eau Minérale Naturelle 1,5L (Bouteille)",
    category: "CONSUMABLE",
    unitPrice: 1000,
    replacementCost: null,
    totalQuantity: 500,
    availableQty: 500,
    minStockAlert: 80,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-cons-2",
    name: "Soda Assorti 33cl (Coca-Cola, Fanta, Sprite)",
    category: "CONSUMABLE",
    unitPrice: 1000,
    replacementCost: null,
    totalQuantity: 600,
    availableQty: 85,
    minStockAlert: 100,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-cons-3",
    name: "Whisky Écossais 12 Ans d'Âge (Bouteille 70cl)",
    category: "CONSUMABLE",
    unitPrice: 35000,
    replacementCost: null,
    totalQuantity: 40,
    availableQty: 8,
    minStockAlert: 10,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-cons-4",
    name: "Champagne Brut Prestige (Bouteille 75cl)",
    category: "CONSUMABLE",
    unitPrice: 45000,
    replacementCost: null,
    totalQuantity: 60,
    availableQty: 60,
    minStockAlert: 15,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
  {
    id: "seed-cons-5",
    name: "Liqueur Crème & Digestif Premium (Bouteille 70cl)",
    category: "CONSUMABLE",
    unitPrice: 22000,
    replacementCost: null,
    totalQuantity: 30,
    availableQty: 30,
    minStockAlert: 8,
    updatedAt: new Date().toISOString(),
    stockMovements: [],
  },
];

export const FALLBACK_RESOURCES: SerializedResource[] = [
  {
    id: "seed-res-venue-1",
    name: "Grande Salle Impériale PLAZA",
    type: "VENUE",
    description:
      "Grande salle de réception climatisée et modulable pour mariages, galas et célébrations d'envergure. Comprend une estrade d'honneur, un éclairage architectural LED, une loge mariés privée et un office traiteur.",
    capacity: 500,
    basePrice: 750000,
    weekendPrice: 950000,
    status: "AVAILABLE",
    images: [
      "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80",
    ],
    blocks: [],
  },
  {
    id: "seed-res-room-1",
    name: "Suite Exécutive 101 - Émeraude",
    type: "ROOM",
    description:
      "Appartement-suite haut standing comprenant une chambre spacieuse (lit King Size), un salon privé climatisé avec coin repas et TV Smart, ainsi qu'une salle de douche moderne à l'italienne avec eau chaude.",
    capacity: 2,
    basePrice: 65000,
    weekendPrice: 80000,
    status: "AVAILABLE",
    images: [
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=80",
    ],
    blocks: [],
  },
  {
    id: "seed-res-room-2",
    name: "Suite Exécutive 102 - Saphir",
    type: "ROOM",
    description:
      "Hébergement tout confort pour courts et moyens séjours : chambre insonorisée, salon lumineux aménagé pour la détente ou le travail, et salle de douche privative complète.",
    capacity: 2,
    basePrice: 65000,
    weekendPrice: 80000,
    status: "OCCUPIED",
    images: [
      "https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80",
    ],
    blocks: [],
  },
  {
    id: "seed-res-room-3",
    name: "Suite Prestige 201 - Diamant",
    type: "ROOM",
    description:
      "Suite familiale et nuptiale avec grande chambre principale, vaste salon panoramique avec canapé convertible et salle de douche contemporaine double vasque. Idéale pour les mariés ou séjours prolongés.",
    capacity: 4,
    basePrice: 85000,
    weekendPrice: 105000,
    status: "CLEANING",
    images: [
      "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80",
    ],
    blocks: [],
  },
];

function addDaysISO(offsetDays: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString();
}

export const FALLBACK_RESERVATIONS: SerializedReservation[] = [
  {
    id: "seed-booking-1",
    reference: "PLZ-261024-8421",
    status: "PENDING",
    totalAmount: 1745000,
    depositPaid: 0,
    cautionPaid: 1625000,
    notes:
      "Mariage de 300 convives avec disposition impériale, estrade mariés éclairée et suite nuptiale.",
    expiresAt: addDaysISO(2),
    createdAt: new Date().toISOString(),
    user: {
      id: "seed-user-1",
      firstName: "Claire",
      lastName: "Bamba",
      email: "client.entreprise@ivoire-events.com",
      phone: "+225 05 00 11 22 33",
      isCompany: true,
      companyName: "Ivoire Events SARL",
      taxId: "CI-ABJ-2026-B-14589",
    },
    items: [
      {
        id: "seed-ri-1",
        resourceId: "seed-res-venue-1",
        resourceName: "Grande Salle Impériale PLAZA",
        resourceType: "VENUE",
        startDate: addDaysISO(3),
        endDate: addDaysISO(4),
        price: 750000,
      },
      {
        id: "seed-ri-2",
        resourceId: "seed-res-room-3",
        resourceName: "Suite Prestige 201 - Diamant",
        resourceType: "ROOM",
        startDate: addDaysISO(3),
        endDate: addDaysISO(5),
        price: 170000,
      },
    ],
    equipments: [
      {
        id: "seed-re-1",
        inventoryItemId: "seed-eq-1",
        name: "Chaise Napoléon Dorée (avec coussin)",
        category: "EQUIPMENT",
        quantity: 200,
        unitPrice: 1500,
        replacementCost: 25000,
      },
      {
        id: "seed-re-2",
        inventoryItemId: "seed-eq-2",
        name: "Assiette Plate en Porcelaine Blanche (Liséré Or)",
        category: "EQUIPMENT",
        quantity: 250,
        unitPrice: 300,
        replacementCost: 3500,
      },
      {
        id: "seed-re-3",
        inventoryItemId: "seed-eq-3",
        name: "Verre à Pied en Cristal (Eau & Vin)",
        category: "EQUIPMENT",
        quantity: 250,
        unitPrice: 250,
        replacementCost: 3000,
      },
      {
        id: "seed-re-3b",
        inventoryItemId: "seed-eq-4",
        name: "Fourchette de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 250,
        unitPrice: 100,
        replacementCost: 1500,
      },
      {
        id: "seed-re-3c",
        inventoryItemId: "seed-eq-5",
        name: "Cuillère de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 250,
        unitPrice: 100,
        replacementCost: 1500,
      },
      {
        id: "seed-re-3d",
        inventoryItemId: "seed-eq-6",
        name: "Couteau de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 250,
        unitPrice: 150,
        replacementCost: 2000,
      },
      {
        id: "seed-re-4",
        inventoryItemId: "seed-cons-1",
        name: "Eau Minérale Naturelle 1,5L (Bouteille)",
        category: "CONSUMABLE",
        quantity: 120,
        unitPrice: 1000,
        replacementCost: null,
      },
      {
        id: "seed-re-5",
        inventoryItemId: "seed-cons-4",
        name: "Champagne Brut Prestige (Bouteille 75cl)",
        category: "CONSUMABLE",
        quantity: 6,
        unitPrice: 45000,
        replacementCost: null,
      },
    ],
    invoices: [
      {
        id: "seed-inv-1",
        invoiceNumber: "FAC-261024-8421",
        amountDue: 1745000,
        amountPaid: 0,
        paymentStatus: "UNPAID",
        issuedAt: new Date().toISOString(),
        payments: [],
      },
    ],
    damageReports: [],
  },
  {
    id: "seed-booking-2",
    reference: "PLZ-261019-3105",
    status: "CONFIRMED",
    totalAmount: 215000,
    depositPaid: 100000,
    cautionPaid: 0,
    notes: "Séjour professionnel de 3 nuits avec rafraîchissements en suite.",
    createdAt: new Date().toISOString(),
    user: {
      id: "seed-user-2",
      firstName: "Marc",
      lastName: "Konan",
      email: "marc.konan@exemple.ci",
      phone: "+225 07 44 55 66 77",
      isCompany: false,
      companyName: null,
      taxId: null,
    },
    items: [
      {
        id: "seed-ri-3",
        resourceId: "seed-res-room-2",
        resourceName: "Suite Exécutive 102 - Saphir",
        resourceType: "ROOM",
        startDate: addDaysISO(0),
        endDate: addDaysISO(3),
        price: 195000,
      },
    ],
    equipments: [
      {
        id: "seed-re-6",
        inventoryItemId: "seed-cons-1",
        name: "Eau Minérale Naturelle 1,5L (Bouteille)",
        category: "CONSUMABLE",
        quantity: 10,
        unitPrice: 1000,
        replacementCost: null,
      },
      {
        id: "seed-re-7",
        inventoryItemId: "seed-cons-2",
        name: "Soda Assorti 33cl (Coca-Cola, Fanta, Sprite)",
        category: "CONSUMABLE",
        quantity: 10,
        unitPrice: 1000,
        replacementCost: null,
      },
    ],
    invoices: [
      {
        id: "seed-inv-2",
        invoiceNumber: "FAC-261019-3105",
        amountDue: 215000,
        amountPaid: 100000,
        paymentStatus: "PARTIALLY_PAID",
        issuedAt: new Date().toISOString(),
        payments: [
          {
            id: "seed-pay-1",
            invoiceId: "seed-inv-2",
            amount: 100000,
            paymentMethod: "MOBILE_MONEY",
            reference: "OM-CI-98234112",
            paidAt: new Date().toISOString(),
          },
        ],
      },
    ],
    damageReports: [],
  },
  {
    id: "seed-booking-3",
    reference: "PLZ-261112-5902",
    status: "IN_PROGRESS",
    totalAmount: 1087500,
    depositPaid: 1087500,
    cautionPaid: 1331250,
    notes:
      "Mariage Touré (150 convives) — Fin de réception, pointage retour du matériel prêt à être effectué.",
    createdAt: addDaysISO(-5),
    user: {
      id: "seed-user-3",
      firstName: "Aminata",
      lastName: "Touré",
      email: "aminata.toure@exemple.ci",
      phone: "+225 01 22 33 44 55",
      isCompany: false,
      companyName: null,
      taxId: null,
    },
    items: [
      {
        id: "seed-ri-4",
        resourceId: "seed-res-venue-1",
        resourceName: "Grande Salle Impériale PLAZA",
        resourceType: "VENUE",
        startDate: addDaysISO(-1),
        endDate: addDaysISO(0),
        price: 750000,
      },
    ],
    equipments: [
      {
        id: "seed-re-8",
        inventoryItemId: "seed-eq-1",
        name: "Chaise Napoléon Dorée (avec coussin)",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 1500,
        replacementCost: 25000,
      },
      {
        id: "seed-re-9",
        inventoryItemId: "seed-eq-2",
        name: "Assiette Plate en Porcelaine Blanche (Liséré Or)",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 300,
        replacementCost: 3500,
      },
      {
        id: "seed-re-10",
        inventoryItemId: "seed-eq-3",
        name: "Verre à Pied en Cristal (Eau & Vin)",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 250,
        replacementCost: 3000,
      },
      {
        id: "seed-re-11",
        inventoryItemId: "seed-eq-4",
        name: "Fourchette de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 100,
        replacementCost: 1500,
      },
      {
        id: "seed-re-12",
        inventoryItemId: "seed-eq-5",
        name: "Cuillère de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 100,
        replacementCost: 1500,
      },
      {
        id: "seed-re-13",
        inventoryItemId: "seed-eq-6",
        name: "Couteau de Table Inox 18/10",
        category: "EQUIPMENT",
        quantity: 150,
        unitPrice: 150,
        replacementCost: 2000,
      },
    ],
    invoices: [
      {
        id: "seed-inv-3",
        invoiceNumber: "FAC-261112-5902",
        amountDue: 1087500,
        amountPaid: 1087500,
        paymentStatus: "PAID",
        issuedAt: addDaysISO(-5),
        payments: [
          {
            id: "seed-pay-2",
            invoiceId: "seed-inv-3",
            amount: 1087500,
            paymentMethod: "BANK_TRANSFER",
            reference: "VIR-2026-5902",
            paidAt: addDaysISO(-4),
          },
        ],
      },
    ],
    damageReports: [],
    settlements: [],
  },
];

export const FALLBACK_STAFF_USERS: SerializedStaffUser[] = [
  {
    id: "staff-admin-01",
    firstName: "Jean-Marc",
    lastName: "Kouassi",
    email: "admin@complexe-plaza.com",
    phone: "+225 07 00 00 00 01",
    role: "ADMIN",
    isActive: true,
    tokenVersion: 0,
    createdAt: addDaysISO(-30),
  },
  {
    id: "staff-reception-01",
    firstName: "Awa",
    lastName: "Diallo",
    email: "reception@complexe-plaza.com",
    phone: "+225 07 00 00 00 02",
    role: "RECEPTIONIST",
    isActive: true,
    tokenVersion: 0,
    createdAt: addDaysISO(-30),
  },
  {
    id: "staff-stock-01",
    firstName: "Moussa",
    lastName: "Traoré",
    email: "stock@complexe-plaza.com",
    phone: "+225 07 00 00 00 03",
    role: "STOCK_MANAGER",
    isActive: true,
    tokenVersion: 0,
    createdAt: addDaysISO(-30),
  },
];

export const FALLBACK_AUDIT_LOGS: SerializedAuditLog[] = [
  {
    id: "audit-seed-1",
    actorId: "staff-admin-01",
    actorEmail: "admin@complexe-plaza.com",
    actorName: "Jean-Marc Kouassi",
    actorRole: "ADMIN",
    action: "PAYMENT_RECORDED",
    entityType: "Reservation",
    entityId: "seed-booking-3",
    summary: "Encaissement intégral 1 087 500 FCFA sur #PLZ-261112-5902 (VIR-2026-5902)",
    metadata: null,
    createdAt: addDaysISO(-4),
  },
  {
    id: "audit-seed-2",
    actorId: "staff-reception-01",
    actorEmail: "reception@complexe-plaza.com",
    actorName: "Awa Diallo",
    actorRole: "RECEPTIONIST",
    action: "STATUS_CHANGED",
    entityType: "Reservation",
    entityId: "seed-booking-2",
    summary: "Confirmation dossier #PLZ-261019-3105 suite à l'acompte Mobile Money",
    metadata: null,
    createdAt: addDaysISO(-2),
  },
];
