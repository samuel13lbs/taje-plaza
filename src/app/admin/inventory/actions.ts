"use server";

import { revalidatePath } from "next/cache";
import { InventoryCategory, StockMovementType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireStaffRole } from "@/lib/auth";
import { runSerializableTransaction } from "@/lib/transactions";

export type ActionState = {
  success: boolean;
  message: string;
};

/**
 * Ajoute un nouvel article d'inventaire (Matériel ou Consommable)
 * et génère automatiquement le mouvement de stock initial (RESTOCK) dans une transaction.
 */
export async function createInventoryItem(
  formData: FormData
): Promise<ActionState> {
  try {
    await requireStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const name = (formData.get("name") as string)?.trim();
    const categoryRaw = formData.get("category") as string;
    const unitPrice = parseFloat(formData.get("unitPrice") as string);
    const replacementCostRaw = formData.get("replacementCost") as string;
    const initialQuantity = parseInt(
      (formData.get("totalQuantity") as string) || "0",
      10
    );
    const minStockAlert = parseInt(
      (formData.get("minStockAlert") as string) || "10",
      10
    );

    if (!name) {
      return { success: false, message: "Le nom de l'article est obligatoire." };
    }

    if (
      categoryRaw !== InventoryCategory.EQUIPMENT &&
      categoryRaw !== InventoryCategory.CONSUMABLE
    ) {
      return { success: false, message: "Catégorie d'inventaire invalide." };
    }

    if (isNaN(unitPrice) || unitPrice < 0) {
      return {
        success: false,
        message: "Le prix unitaire doit être un montant valide.",
      };
    }

    if (isNaN(initialQuantity) || initialQuantity < 0) {
      return {
        success: false,
        message: "La quantité initiale doit être supérieure ou égale à 0.",
      };
    }

    const replacementCost =
      categoryRaw === InventoryCategory.EQUIPMENT && replacementCostRaw
        ? parseFloat(replacementCostRaw)
        : null;

    await prisma.$transaction(async (tx) => {
      const createdItem = await tx.inventoryItem.create({
        data: {
          name,
          category: categoryRaw as InventoryCategory,
          unitPrice,
          replacementCost,
          totalQuantity: initialQuantity,
          availableQty: initialQuantity,
          minStockAlert: isNaN(minStockAlert) ? 10 : minStockAlert,
        },
      });

      if (initialQuantity > 0) {
        await tx.stockMovement.create({
          data: {
            inventoryItemId: createdItem.id,
            type: StockMovementType.RESTOCK,
            quantity: initialQuantity,
            description: "Stock initial à la création de l'article",
          },
        });
      }
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin");

    return {
      success: true,
      message: `L'article "${name}" a été ajouté avec succès.`,
    };
  } catch (error: unknown) {
    console.error("Erreur createInventoryItem:", error);
    const errMessage =
      error instanceof Error && error.message.includes("Unique constraint")
        ? "Un article portant ce nom existe déjà dans l'inventaire."
        : error instanceof Error
        ? error.message
        : "Impossible d'ajouter l'article. Vérifiez la connexion à la base de données.";
    return { success: false, message: errMessage };
  }
}

/**
 * Réapprovisionne un article existant (Matériel ou Consommable)
 * et enregistre automatiquement une entrée StockMovement (type RESTOCK) via prisma.$transaction.
 */
export async function restockInventoryItem(
  formData: FormData
): Promise<ActionState> {
  try {
    await requireStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const inventoryItemId = formData.get("inventoryItemId") as string;
    const quantity = parseInt(formData.get("quantity") as string, 10);
    const description =
      (formData.get("description") as string)?.trim() ||
      "Réapprovisionnement manuel du stock";

    if (!inventoryItemId) {
      return { success: false, message: "Identifiant d'article manquant." };
    }

    if (isNaN(quantity) || quantity <= 0) {
      return {
        success: false,
        message: "La quantité à réapprovisionner doit être supérieure à 0.",
      };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({
        where: { id: inventoryItemId },
      });

      if (!item) {
        throw new Error("Article introuvable dans l'inventaire.");
      }

      const updatedItem = await tx.inventoryItem.update({
        where: { id: inventoryItemId },
        data: {
          totalQuantity: { increment: quantity },
          availableQty: { increment: quantity },
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryItemId,
          type: StockMovementType.RESTOCK,
          quantity,
          description,
        },
      });

      return updatedItem;
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin");

    return {
      success: true,
      message: `+${quantity} unités ajoutées à "${updated.name}". Nouveau stock disponible : ${updated.availableQty}.`,
    };
  } catch (error: unknown) {
    console.error("Erreur restockInventoryItem:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Erreur lors du réapprovisionnement.",
    };
  }
}

/**
 * Enregistre une sortie de stock (consommation boissons ou perte/casse directe)
 * avec mouvement négatif dans StockMovement.
 */
export async function recordStockOut(
  formData: FormData
): Promise<ActionState> {
  try {
    await requireStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const inventoryItemId = formData.get("inventoryItemId") as string;
    const quantity = parseInt(formData.get("quantity") as string, 10);
    const movementTypeRaw =
      (formData.get("type") as StockMovementType) ||
      StockMovementType.CONSUMPTION;
    const description =
      (formData.get("description") as string)?.trim() ||
      "Sortie de stock enregistrée depuis le back-office";

    const allowedStockOutTypes: StockMovementType[] = [
      StockMovementType.CONSUMPTION,
      StockMovementType.DAMAGE,
      StockMovementType.CORRECTION,
    ];
    const movementType = allowedStockOutTypes.includes(movementTypeRaw)
      ? movementTypeRaw
      : StockMovementType.CONSUMPTION;

    if (!inventoryItemId || isNaN(quantity) || quantity <= 0) {
      return {
        success: false,
        message: "Veuillez saisir une quantité valide supérieure à 0.",
      };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({
        where: { id: inventoryItemId },
      });

      if (!item) {
        throw new Error("Article introuvable.");
      }

      if (item.availableQty < quantity) {
        throw new Error(
          `Stock disponible insuffisant (${item.availableQty} en stock, ${quantity} demandés).`
        );
      }

      const updatedItem = await tx.inventoryItem.update({
        where: { id: inventoryItemId },
        data: {
          availableQty: { decrement: quantity },
          totalQuantity: { decrement: quantity },
        },
      });

      await tx.stockMovement.create({
        data: {
          inventoryItemId,
          type: movementType,
          quantity: -Math.abs(quantity),
          description,
        },
      });

      return updatedItem;
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin");

    return {
      success: true,
      message: `Sortie de ${quantity} unités enregistrée pour "${updated.name}".`,
    };
  } catch (error: unknown) {
    console.error("Erreur recordStockOut:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Erreur lors de la sortie de stock.",
    };
  }
}

/**
 * Modifie les tarifs (prix unitaire, coût de remplacement) et seuil d'alerte d'un article.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function updateInventoryPricingAction(
  formData: FormData
): Promise<ActionState> {
  try {
    await requireStaffRole(["ADMIN"]);
    const inventoryItemId = (formData.get("inventoryItemId") as string)?.trim();
    const name = (formData.get("name") as string)?.trim();
    const unitPrice = parseFloat(formData.get("unitPrice") as string);
    const replacementCostRaw = formData.get("replacementCost") as string;
    const minStockAlert = parseInt(
      (formData.get("minStockAlert") as string) || "10",
      10
    );

    if (!inventoryItemId || !name) {
      return {
        success: false,
        message: "Identifiant et désignation de l'article obligatoires.",
      };
    }

    if (isNaN(unitPrice) || unitPrice < 0) {
      return {
        success: false,
        message: "Le prix unitaire doit être un montant valide.",
      };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const existing = await tx.inventoryItem.findUnique({
        where: { id: inventoryItemId },
      });
      if (!existing) {
        throw new Error("Article introuvable dans l'inventaire.");
      }

      const replacementCost =
        existing.category === InventoryCategory.EQUIPMENT &&
        replacementCostRaw !== ""
          ? parseFloat(replacementCostRaw)
          : existing.replacementCost;

      if (
        replacementCost !== null &&
        (isNaN(Number(replacementCost)) || Number(replacementCost) < 0)
      ) {
        throw new Error("Le coût de remplacement doit être valide.");
      }

      return tx.inventoryItem.update({
        where: { id: inventoryItemId },
        data: {
          name,
          unitPrice,
          replacementCost,
          minStockAlert: isNaN(minStockAlert) ? existing.minStockAlert : minStockAlert,
        },
      });
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin");
    revalidatePath("/booking");

    return {
      success: true,
      message: `Tarifs de "${updated.name}" mis à jour (${unitPrice.toLocaleString("fr-FR")} FCFA).`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateInventoryPricingAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier le tarif de l'article.",
    };
  }
}

/**
 * Supprime un article d'inventaire s'il n'est rattaché à aucune réservation ni casse.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function deleteInventoryItemAction(
  inventoryItemId: string
): Promise<ActionState> {
  try {
    await requireStaffRole(["ADMIN"]);
    if (!inventoryItemId) {
      return { success: false, message: "Identifiant d'article manquant." };
    }

    const deletedName = await runSerializableTransaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({
        where: { id: inventoryItemId },
        include: {
          reservationEquipments: { take: 1, select: { id: true } },
          damageReports: { take: 1, select: { id: true } },
        },
      });

      if (!item) {
        throw new Error("Article introuvable.");
      }

      if (
        item.reservationEquipments.length > 0 ||
        item.damageReports.length > 0
      ) {
        throw new Error(
          `Suppression refusée : "${item.name}" est utilisé dans des réservations ou rapports d'état des lieux.`
        );
      }

      await tx.stockMovement.deleteMany({
        where: { inventoryItemId },
      });

      await tx.inventoryItem.delete({
        where: { id: inventoryItemId },
      });

      return item.name;
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin");
    revalidatePath("/booking");

    return {
      success: true,
      message: `L'article "${deletedName}" a été supprimé de l'inventaire.`,
    };
  } catch (error: unknown) {
    console.error("Erreur deleteInventoryItemAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de supprimer cet article.",
    };
  }
}
