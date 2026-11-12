import { randomBytes, pbkdf2Sync } from "crypto";
import {
  PrismaClient,
  Role,
  ResourceType,
  ResourceStatus,
  InventoryCategory,
  StockMovementType,
} from "@prisma/client";

const prisma = new PrismaClient();

function hashSeedPassword(password: string): string {
  const iterations = 100000;
  const saltHex = randomBytes(16).toString("hex");
  const hashHex = pbkdf2Sync(
    password,
    Buffer.from(saltHex, "hex"),
    iterations,
    32,
    "sha256"
  ).toString("hex");
  return `pbkdf2$${iterations}$${saltHex}$${hashHex}`;
}

async function main() {
  console.log("🌱 Démarrage du seed de la base de données Complexe PLAZA...");

  // ---------------------------------------------------------------------------
  // 1. COMPTES DE TEST RBAC (Admin, Réceptionniste, Gestionnaire Stock, Client)
  // ---------------------------------------------------------------------------
  const staffSeeds = [
    {
      email: "admin@complexe-plaza.com",
      firstName: "Jean-Marc",
      lastName: "Kouassi",
      phone: "+225 07 00 00 00 01",
      plainPassword: process.env.ADMIN_PASSWORD || "PlazaAdmin!2026",
      role: Role.ADMIN,
      isCompany: false,
    },
    {
      email: "reception@complexe-plaza.com",
      firstName: "Awa",
      lastName: "Diallo",
      phone: "+225 07 00 00 00 02",
      plainPassword: process.env.RECEPTION_PASSWORD || "PlazaReception!2026",
      role: Role.RECEPTIONIST,
      isCompany: false,
    },
    {
      email: "stock@complexe-plaza.com",
      firstName: "Moussa",
      lastName: "Traoré",
      phone: "+225 07 00 00 00 03",
      plainPassword: process.env.STOCK_PASSWORD || "PlazaStock!2026",
      role: Role.STOCK_MANAGER,
      isCompany: false,
    },
    {
      email: "client.entreprise@ivoire-events.com",
      firstName: "Claire",
      lastName: "Bamba",
      phone: "+225 05 00 11 22 33",
      plainPassword: process.env.CLIENT_PASSWORD || "PlazaClient!2026",
      role: Role.CLIENT,
      isCompany: true,
      companyName: "Ivoire Events SARL",
      taxId: "CI-ABJ-2026-B-14589",
    },
  ];

  for (const acct of staffSeeds) {
    const { plainPassword, ...userFields } = acct;
    const userPayload = {
      ...userFields,
      passwordHash: hashSeedPassword(plainPassword),
    };
    await prisma.user.upsert({
      where: { email: userPayload.email },
      update: userPayload,
      create: userPayload,
    });
  }
  console.log(
    `✅ ${staffSeeds.length} comptes initialisés (ADMIN, RECEPTIONIST, STOCK_MANAGER, CLIENT) avec hachage PBKDF2-HMAC-SHA256.`
  );

  // ---------------------------------------------------------------------------
  // 2. RESSOURCES : 1 GRANDE SALLE DE MARIAGE + 3 CHAMBRES ÉQUIPÉES
  // ---------------------------------------------------------------------------
  const resources = [
    {
      name: "Grande Salle Impériale PLAZA",
      type: ResourceType.VENUE,
      description:
        "Grande salle de réception climatisée et modulable pour mariages, galas et célébrations d'envergure. Comprend une estrade d'honneur, un éclairage architectural LED, une loge mariés privée et un office traiteur.",
      capacity: 500,
      basePrice: 750000,
      weekendPrice: 950000,
      status: ResourceStatus.AVAILABLE,
      images: [
        "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80",
        "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?auto=format&fit=crop&w=1200&q=80",
      ],
    },
    {
      name: "Suite Exécutive 101 - Émeraude",
      type: ResourceType.ROOM,
      description:
        "Appartement-suite haut standing comprenant une chambre spacieuse (lit King Size), un salon privé climatisé avec coin repas et TV Smart, ainsi qu'une salle de douche moderne à l'italienne avec eau chaude.",
      capacity: 2,
      basePrice: 65000,
      weekendPrice: 80000,
      status: ResourceStatus.AVAILABLE,
      images: [
        "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=80",
      ],
    },
    {
      name: "Suite Exécutive 102 - Saphir",
      type: ResourceType.ROOM,
      description:
        "Hébergement tout confort pour courts et moyens séjours : chambre insonorisée, salon lumineux aménagé pour la détente ou le travail, et salle de douche privative complète.",
      capacity: 2,
      basePrice: 65000,
      weekendPrice: 80000,
      status: ResourceStatus.AVAILABLE,
      images: [
        "https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80",
      ],
    },
    {
      name: "Suite Prestige 201 - Diamant",
      type: ResourceType.ROOM,
      description:
        "Suite familiale et nuptiale avec grande chambre principale, vaste salon panoramique avec canapé convertible et salle de douche contemporaine double vasque. Idéale pour les mariés ou séjours prolongés.",
      capacity: 4,
      basePrice: 85000,
      weekendPrice: 105000,
      status: ResourceStatus.AVAILABLE,
      images: [
        "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80",
      ],
    },
  ];

  for (const resource of resources) {
    await prisma.resource.upsert({
      where: { name: resource.name },
      update: resource,
      create: resource,
    });
  }
  console.log(
    `✅ ${resources.length} ressources initialisées (1 Grande Salle + 3 Suites équipées).`
  );

  // ---------------------------------------------------------------------------
  // 3. MATÉRIEL NON-CONSOMMABLE (EQUIPMENT)
  // Chaises, Assiettes, Verres, Fourchettes, Cuillères, Couteaux
  // ---------------------------------------------------------------------------
  const equipmentItems = [
    {
      name: "Chaise Napoléon Dorée (avec coussin)",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 1500,
      replacementCost: 25000,
      totalQuantity: 600,
      availableQty: 600,
      minStockAlert: 100,
    },
    {
      name: "Assiette Plate en Porcelaine Blanche (Liséré Or)",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 300,
      replacementCost: 3500,
      totalQuantity: 800,
      availableQty: 800,
      minStockAlert: 150,
    },
    {
      name: "Verre à Pied en Cristal (Eau & Vin)",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 250,
      replacementCost: 3000,
      totalQuantity: 1000,
      availableQty: 1000,
      minStockAlert: 200,
    },
    {
      name: "Fourchette de Table Inox 18/10",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 100,
      replacementCost: 1500,
      totalQuantity: 800,
      availableQty: 800,
      minStockAlert: 150,
    },
    {
      name: "Cuillère de Table Inox 18/10",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 100,
      replacementCost: 1500,
      totalQuantity: 800,
      availableQty: 800,
      minStockAlert: 150,
    },
    {
      name: "Couteau de Table Inox 18/10",
      category: InventoryCategory.EQUIPMENT,
      unitPrice: 150,
      replacementCost: 2000,
      totalQuantity: 800,
      availableQty: 800,
      minStockAlert: 150,
    },
  ];

  // ---------------------------------------------------------------------------
  // 4. BOISSONS & CONSOMMABLES (CONSUMABLE)
  // Eau, Sodas, Liqueurs
  // ---------------------------------------------------------------------------
  const consumableItems = [
    {
      name: "Eau Minérale Naturelle 1,5L (Bouteille)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 1000,
      replacementCost: null,
      totalQuantity: 500,
      availableQty: 500,
      minStockAlert: 80,
    },
    {
      name: "Eau Minérale Format Réception 0,5L (Bouteille)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 500,
      replacementCost: null,
      totalQuantity: 800,
      availableQty: 800,
      minStockAlert: 120,
    },
    {
      name: "Soda Assorti 33cl (Coca-Cola, Fanta, Sprite)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 1000,
      replacementCost: null,
      totalQuantity: 600,
      availableQty: 600,
      minStockAlert: 100,
    },
    {
      name: "Soda Tonic & Ginger Ale 33cl",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 1200,
      replacementCost: null,
      totalQuantity: 250,
      availableQty: 250,
      minStockAlert: 50,
    },
    {
      name: "Whisky Écossais 12 Ans d'Âge (Bouteille 70cl)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 35000,
      replacementCost: null,
      totalQuantity: 40,
      availableQty: 40,
      minStockAlert: 10,
    },
    {
      name: "Champagne Brut Prestige (Bouteille 75cl)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 45000,
      replacementCost: null,
      totalQuantity: 60,
      availableQty: 60,
      minStockAlert: 15,
    },
    {
      name: "Liqueur Crème & Digestif Premium (Bouteille 70cl)",
      category: InventoryCategory.CONSUMABLE,
      unitPrice: 22000,
      replacementCost: null,
      totalQuantity: 30,
      availableQty: 30,
      minStockAlert: 8,
    },
  ];

  const allInventory = [...equipmentItems, ...consumableItems];

  for (const item of allInventory) {
    const upserted = await prisma.inventoryItem.upsert({
      where: { name: item.name },
      update: item,
      create: item,
    });

    // Crée un mouvement de stock initial uniquement s'il n'en existe aucun pour cet article
    const existingMovements = await prisma.stockMovement.count({
      where: { inventoryItemId: upserted.id },
    });

    if (existingMovements === 0) {
      await prisma.stockMovement.create({
        data: {
          inventoryItemId: upserted.id,
          type: StockMovementType.RESTOCK,
          quantity: item.totalQuantity,
          description: "Dotation initiale du stock à l'ouverture (Seed ERP)",
        },
      });
    }
  }

  console.log(
    `✅ ${equipmentItems.length} références de matériel et ${consumableItems.length} références de boissons initialisées avec leurs mouvements de stock.`
  );
  console.log("🔑 Comptes de test créés :");
  console.log(
    "   • ADMIN         : admin@complexe-plaza.com      / PlazaAdmin!2026"
  );
  console.log(
    "   • RECEPTIONIST  : reception@complexe-plaza.com  / PlazaReception!2026"
  );
  console.log(
    "   • STOCK_MANAGER : stock@complexe-plaza.com      / PlazaStock!2026"
  );
  console.log("🎉 Seed terminé avec succès !");
}

main()
  .catch((error) => {
    console.error("❌ Erreur lors du seed :", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
