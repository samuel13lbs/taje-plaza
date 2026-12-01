"use server";

import { revalidatePath } from "next/cache";
import {
  ResourceStatus,
  ResourceType,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { sanitizeResourceImageUrls } from "@/lib/media-storage";
import { requireActiveStaffRole } from "@/lib/staff-guard";
import { buildActiveReservationWhere } from "@/lib/reservation-expiry";
import { runSerializableTransaction } from "@/lib/transactions";
import {
  createResourceBlockSchema,
  createResourceSchema,
  formatZodError,
  updateResourceImagesSchema,
  updateResourcePricingSchema,
} from "@/lib/validation";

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
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);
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
    await requireActiveStaffRole(["ADMIN"]);
    const parsed = createResourceSchema.safeParse({
      name: formData.get("name"),
      type: formData.get("type"),
      description: formData.get("description"),
      capacity: formData.get("capacity"),
      basePrice: formData.get("basePrice"),
      weekendPrice: formData.get("weekendPrice"),
      status: (formData.get("status") as string) || ResourceStatus.AVAILABLE,
      imageUrl: (formData.get("imageUrl") as string) || undefined,
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const {
      name,
      type,
      description,
      capacity,
      basePrice,
      weekendPrice,
      status,
      imageUrl,
    } = parsed.data;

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
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const parsed = updateResourcePricingSchema.safeParse({
      resourceId: formData.get("resourceId"),
      name: formData.get("name"),
      description: formData.get("description"),
      capacity: formData.get("capacity"),
      basePrice: formData.get("basePrice"),
      weekendPrice: formData.get("weekendPrice"),
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const {
      resourceId,
      name,
      description,
      capacity,
      basePrice,
      weekendPrice,
    } = parsed.data;

    const updated = await runSerializableTransaction(async (tx) => {
      const prev = await tx.resource.findUnique({ where: { id: resourceId } });
      if (!prev) {
        throw new Error("Ressource introuvable.");
      }

      const res = await tx.resource.update({
        where: { id: resourceId },
        data: {
          name,
          description,
          capacity,
          basePrice,
          weekendPrice,
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "RESOURCE_PRICING_UPDATED",
        entityType: "Resource",
        entityId: res.id,
        summary: `Tarif modifié pour "${res.name}" : ${Number(prev.basePrice)} → ${basePrice} FCFA (WE: ${weekendPrice ?? "aucun"})`,
        metadata: {
          previousBasePrice: Number(prev.basePrice),
          nextBasePrice: basePrice,
          weekendPrice,
        },
      });

      return res;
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
    const actor = await requireActiveStaffRole(["ADMIN"]);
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

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "RESOURCE_DELETED",
        entityType: "Resource",
        entityId: resource.id,
        summary: `Suppression définitive de la ressource "${resource.name}"`,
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
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);
    const parsed = createResourceBlockSchema.safeParse({
      resourceId: formData.get("resourceId"),
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      reason: formData.get("reason"),
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { resourceId, startDate: startDateRaw, endDate: endDateRaw, reason } =
      parsed.data;

    const startDate = new Date(startDateRaw);
    const endDate = new Date(endDateRaw);

    await runSerializableTransaction(async (tx) => {
      // Vérifie qu'aucune réservation active (CONFIRMED, IN_PROGRESS ou PENDING non expirée) ne chevauche ce blocage
      const conflictingReservation = await tx.reservationItem.findFirst({
        where: {
          resourceId,
          startDate: { lt: endDate },
          endDate: { gt: startDate },
          reservation: buildActiveReservationWhere(new Date()),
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

/**
 * Met à jour la galerie photos multi-images d'une ressource (`Resource.images`).
 * STRICTEMENT RÉSERVÉ AU RÔLE ADMIN.
 */
export async function updateResourceImagesAction(
  formData: FormData
): Promise<ResourceActionState> {
  try {
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const resourceId = String(formData.get("resourceId") || "");
    const imagesJson = String(formData.get("imagesJson") || "[]");

    let rawImages: unknown = [];
    try {
      rawImages = JSON.parse(imagesJson);
    } catch {
      return { success: false, message: "Format JSON de la galerie invalide." };
    }

    const parsed = updateResourceImagesSchema.safeParse({
      resourceId,
      images: Array.isArray(rawImages) ? sanitizeResourceImageUrls(rawImages) : [],
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const existing = await tx.resource.findUnique({
        where: { id: parsed.data.resourceId },
      });
      if (!existing) {
        throw new Error("Ressource introuvable.");
      }

      const res = await tx.resource.update({
        where: { id: parsed.data.resourceId },
        data: { images: parsed.data.images },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "RESOURCE_IMAGES_UPDATED",
        entityType: "Resource",
        entityId: res.id,
        summary: `Galerie photos de "${res.name}" mise à jour (${parsed.data.images.length} photo(s)).`,
        metadata: { count: parsed.data.images.length },
      });

      return res;
    });

    revalidatePath("/admin/resources");
    revalidatePath("/");
    revalidatePath("/booking");

    return {
      success: true,
      message: `Galerie photos de "${updated.name}" enregistrée (${parsed.data.images.length} photo(s)).`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateResourceImagesAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de mettre à jour la galerie photos.",
    };
  }
}
