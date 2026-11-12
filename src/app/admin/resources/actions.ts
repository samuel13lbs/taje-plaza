"use server";

import { revalidatePath } from "next/cache";
import {
  ReservationStatus,
  ResourceStatus,
  ResourceType,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireStaffRole } from "@/lib/auth";
import { runSerializableTransaction } from "@/lib/transactions";

export type ResourceActionState = {
  success: boolean;
  message: string;
};

/**
 * Met à jour le statut opérationnel d'une salle ou d'une chambre
 * (AVAILABLE, OCCUPIED, CLEANING, MAINTENANCE).
 */
export async function updateResourceStatus(
  resourceId: string,
  newStatus: ResourceStatus
): Promise<ResourceActionState> {
  try {
    await requireStaffRole(["ADMIN", "RECEPTIONIST"]);
    if (!resourceId) {
      return { success: false, message: "Identifiant de ressource manquant." };
    }

    const validStatuses: ResourceStatus[] = [
      ResourceStatus.AVAILABLE,
      ResourceStatus.OCCUPIED,
      ResourceStatus.CLEANING,
      ResourceStatus.MAINTENANCE,
    ];

    if (!validStatuses.includes(newStatus)) {
      return { success: false, message: "Statut de ressource invalide." };
    }

    const updated = await prisma.resource.update({
      where: { id: resourceId },
      data: { status: newStatus },
    });

    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/staff/rooms");
    revalidatePath("/staff");

    return {
      success: true,
      message: `Statut de "${updated.name}" mis à jour avec succès.`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateResourceStatus:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier le statut de la ressource.",
    };
  }
}

/**
 * Ajoute une nouvelle ressource (Grande Salle ou Chambre/Suite équipée).
 */
export async function createResource(
  formData: FormData
): Promise<ResourceActionState> {
  try {
    await requireStaffRole(["ADMIN"]);
    const name = (formData.get("name") as string)?.trim();
    const type = formData.get("type") as ResourceType;
    const description = (formData.get("description") as string)?.trim();
    const capacity = parseInt(formData.get("capacity") as string, 10);
    const basePrice = parseFloat(formData.get("basePrice") as string);
    const weekendPriceRaw = (formData.get("weekendPrice") as string)?.trim();
    const weekendPrice = weekendPriceRaw ? parseFloat(weekendPriceRaw) : null;
    const status =
      (formData.get("status") as ResourceStatus) || ResourceStatus.AVAILABLE;
    const imageUrl = (formData.get("imageUrl") as string)?.trim();

    if (!name || !description) {
      return {
        success: false,
        message: "Le nom et la description sont obligatoires.",
      };
    }

    if (type !== ResourceType.VENUE && type !== ResourceType.ROOM) {
      return { success: false, message: "Type de ressource invalide." };
    }

    if (isNaN(capacity) || capacity <= 0) {
      return {
        success: false,
        message: "La capacité doit être un nombre supérieur à 0.",
      };
    }

    if (isNaN(basePrice) || basePrice < 0) {
      return {
        success: false,
        message: "Le tarif de base doit être un montant valide.",
      };
    }

    if (weekendPrice !== null && (isNaN(weekendPrice) || weekendPrice < 0)) {
      return {
        success: false,
        message: "Le tarif week-end doit être un montant valide.",
      };
    }

    await prisma.resource.create({
      data: {
        name,
        type,
        description,
        capacity,
        basePrice,
        weekendPrice,
        status,
        images: imageUrl
          ? [imageUrl]
          : [
              type === ResourceType.VENUE
                ? "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=80"
                : "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=80",
            ],
      },
    });

    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/staff/rooms");
    revalidatePath("/staff");

    return {
      success: true,
      message: `La ressource "${name}" a été créée avec succès.`,
    };
  } catch (error: unknown) {
    console.error("Erreur createResource:", error);
    return {
      success: false,
      message:
        error instanceof Error && error.message.includes("Unique constraint")
          ? "Une salle ou chambre avec ce nom existe déjà."
          : error instanceof Error
          ? error.message
          : "Erreur lors de la création de la ressource.",
    };
  }
}

/**
 * Modifie les tarifs de base et caractéristiques d'une salle ou chambre.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN (interdit au Réceptionniste).
 */
export async function updateResourcePricingAction(
  formData: FormData
): Promise<ResourceActionState> {
  try {
    await requireStaffRole(["ADMIN"]);
    const resourceId = (formData.get("resourceId") as string)?.trim();
    const name = (formData.get("name") as string)?.trim();
    const description = (formData.get("description") as string)?.trim();
    const capacity = parseInt(formData.get("capacity") as string, 10);
    const basePrice = parseFloat(formData.get("basePrice") as string);
    const weekendPriceRaw = (formData.get("weekendPrice") as string)?.trim();
    const weekendPrice = weekendPriceRaw ? parseFloat(weekendPriceRaw) : null;

    if (!resourceId || !name || !description) {
      return {
        success: false,
        message: "Identifiant, nom et description obligatoires.",
      };
    }

    if (isNaN(capacity) || capacity <= 0) {
      return {
        success: false,
        message: "La capacité doit être supérieure à 0.",
      };
    }

    if (isNaN(basePrice) || basePrice < 0) {
      return {
        success: false,
        message: "Le tarif de base doit être un montant valide.",
      };
    }

    if (weekendPrice !== null && (isNaN(weekendPrice) || weekendPrice < 0)) {
      return {
        success: false,
        message: "Le tarif week-end doit être un montant valide.",
      };
    }

    const updated = await prisma.resource.update({
      where: { id: resourceId },
      data: {
        name,
        description,
        capacity,
        basePrice,
        weekendPrice,
      },
    });

    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/booking");
    revalidatePath("/staff/rooms");

    return {
      success: true,
      message: `Tarif et fiche de "${updated.name}" mis à jour (${basePrice.toLocaleString("fr-FR")} FCFA).`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateResourcePricingAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier le tarif de cette ressource.",
    };
  }
}

/**
 * Supprime définitivement une ressource sans réservations liées.
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function deleteResourceAction(
  resourceId: string
): Promise<ResourceActionState> {
  try {
    await requireStaffRole(["ADMIN"]);
    if (!resourceId) {
      return { success: false, message: "Identifiant de ressource manquant." };
    }

    const deletedName = await runSerializableTransaction(async (tx) => {
      const resource = await tx.resource.findUnique({
        where: { id: resourceId },
        include: {
          reservationItems: { take: 1, select: { id: true } },
        },
      });

      if (!resource) {
        throw new Error("Ressource introuvable.");
      }

      if (resource.reservationItems.length > 0) {
        throw new Error(
          `Suppression refusée : "${resource.name}" est liée à des réservations existantes.`
        );
      }

      await tx.resourceBlock.deleteMany({
        where: { resourceId },
      });

      await tx.resource.delete({
        where: { id: resourceId },
      });

      return resource.name;
    });

    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/booking");
    revalidatePath("/staff/rooms");

    return {
      success: true,
      message: `La ressource "${deletedName}" a été supprimée.`,
    };
  } catch (error: unknown) {
    console.error("Erreur deleteResourceAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de supprimer cette ressource.",
    };
  }
}

/**
 * Programme un blocage de maintenance ou d'indisponibilité sur une ressource
 * pour empêcher tout surbooking sur la période.
 */
export async function createResourceBlock(
  formData: FormData
): Promise<ResourceActionState> {
  try {
    await requireStaffRole(["ADMIN", "RECEPTIONIST"]);
    const resourceId = formData.get("resourceId") as string;
    const startDateRaw = formData.get("startDate") as string;
    const endDateRaw = formData.get("endDate") as string;
    const reason = (formData.get("reason") as string)?.trim();

    if (!resourceId || !startDateRaw || !endDateRaw || !reason) {
      return {
        success: false,
        message: "Tous les champs du blocage de maintenance sont requis.",
      };
    }

    const startDate = new Date(startDateRaw);
    const endDate = new Date(endDateRaw);

    if (endDate <= startDate) {
      return {
        success: false,
        message: "La date de fin doit être postérieure à la date de début.",
      };
    }

    await runSerializableTransaction(async (tx) => {
      // Vérifie qu'aucune réservation active (PENDING, CONFIRMED ou IN_PROGRESS) ne chevauche ce blocage
      const conflictingReservation = await tx.reservationItem.findFirst({
        where: {
          resourceId,
          startDate: { lt: endDate },
          endDate: { gt: startDate },
          reservation: {
            status: {
              in: [
                ReservationStatus.PENDING,
                ReservationStatus.CONFIRMED,
                ReservationStatus.IN_PROGRESS,
              ],
            },
          },
        },
        include: { reservation: true },
      });

      if (conflictingReservation) {
        throw new Error(
          `Conflit détecté avec la réservation #${conflictingReservation.reservation.reference} (${conflictingReservation.reservation.status}).`
        );
      }

      await tx.resourceBlock.create({
        data: {
          resourceId,
          startDate,
          endDate,
          reason,
        },
      });
    });

    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/staff/rooms");
    revalidatePath("/staff");

    return {
      success: true,
      message: "Période de maintenance / blocage enregistrée avec succès.",
    };
  } catch (error: unknown) {
    console.error("Erreur createResourceBlock:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Erreur lors de l'enregistrement du blocage.",
    };
  }
}
