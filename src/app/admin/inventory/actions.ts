"use server";

import { revalidatePath } from "next/cache";
import { InventoryCategory, StockMovementType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireActiveStaffRole } from "@/lib/staff-guard";
import { runSerializableTransaction } from "@/lib/transactions";
import {
  createInventoryItemSchema,
  formatZodError,
  restockInventorySchema,
  stockOutSchema,
  updateInventoryPricingSchema,
} from "@/lib/validation";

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
    await requireActiveStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const parsed = createInventoryItemSchema.safeParse({
      name: formData.get("name"),
      category: formData.get("category"),
      unitPrice: formData.get("unitPrice"),
      replacementCost: formData.get("replacementCost"),
      totalQuantity: formData.get("totalQuantity") || "0",
      minStockAlert: formData.get("minStockAlert") || "10",
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const {
      name,
      category: categoryRaw,
      unitPrice,
      replacementCost,
      totalQuantity: initialQuantity,
      minStockAlert,
    } = parsed.data;

    await prisma.$transaction(async (tx) => {
      const createdItem = await tx.inventoryItem.create({
        data: {
          name,
          category: categoryRaw as InventoryCategory,
          unitPrice,
          replacementCost,
          totalQuantity: initialQuantity,
          availableQty: initialQuantity,
          minStockAlert,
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
    await requireActiveStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const parsed = restockInventorySchema.safeParse({
      inventoryItemId: formData.get("inventoryItemId"),
      quantity: formData.get("quantity"),
      description: (formData.get("description") as string) || undefined,
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const { inventoryItemId, quantity, description } = parsed.data;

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
    await requireActiveStaffRole(["ADMIN", "STOCK_MANAGER"]);
    const parsed = stockOutSchema.safeParse({
      inventoryItemId: formData.get("inventoryItemId"),
      quantity: formData.get("quantity"),
      type: (formData.get("type") as string) || StockMovementType.CONSUMPTION,
      description: (formData.get("description") as string) || undefined,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { inventoryItemId, quantity, type, description } = parsed.data;
    const movementType = type as StockMovementType;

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
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const parsed = updateInventoryPricingSchema.safeParse({
      inventoryItemId: formData.get("inventoryItemId"),
      name: formData.get("name"),
      unitPrice: formData.get("unitPrice"),
      replacementCost: formData.get("replacementCost"),
      minStockAlert: formData.get("minStockAlert") || undefined,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const {
      inventoryItemId,
      name,
      unitPrice,
      replacementCost: parsedReplacementCost,
      minStockAlert,
    } = parsed.data;

    const updated = await runSerializableTransaction(async (tx) => {
      const existing = await tx.inventoryItem.findUnique({
        where: { id: inventoryItemId },
      });
      if (!existing) {
        throw new Error("Article introuvable dans l'inventaire.");
      }

      const replacementCost =
        existing.category === InventoryCategory.EQUIPMENT &&
        parsedReplacementCost !== null
          ? parsedReplacementCost
          : existing.replacementCost;

      const res = await tx.inventoryItem.update({
        where: { id: inventoryItemId },
        data: {
          name,
          unitPrice,
          replacementCost,
          minStockAlert:
            typeof minStockAlert === "number"
              ? minStockAlert
              : existing.minStockAlert,
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "INVENTORY_PRICING_UPDATED",
        entityType: "InventoryItem",
        entityId: res.id,
        summary: `Tarif modifié pour "${res.name}" : ${Number(existing.unitPrice)} → ${unitPrice} FCFA`,
        metadata: {
          previousUnitPrice: Number(existing.unitPrice),
          nextUnitPrice: unitPrice,
          replacementCost: replacementCost !== null ? Number(replacementCost) : null,
        },
      });

      return res;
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
    const actor = await requireActiveStaffRole(["ADMIN"]);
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

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "INVENTORY_ITEM_DELETED",
        entityType: "InventoryItem",
        entityId: item.id,
        summary: `Suppression de l'article d'inventaire "${item.name}"`,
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
