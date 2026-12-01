"use server";

import { revalidatePath } from "next/cache";
import { ReservationStatus, ResourceStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireActiveStaffRole } from "@/lib/staff-guard";
import { runSerializableTransaction } from "@/lib/transactions";
import { formatZodError, staffReportRoomIssueSchema } from "@/lib/validation";

export interface StaffRoomActionResult {
  success: boolean;
  message: string;
  hasConflictWarning?: boolean;
  createdBlock?: {
    id: string;
    resourceId: string;
    startDate: string;
    endDate: string;
    reason: string;
  };
}

/**
 * Passe en 1 clic une chambre de CLEANING (Ménage) à AVAILABLE (Disponible).
 */
export async function staffCompleteCleaningAction(
  resourceId: string
): Promise<StaffRoomActionResult> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]);

    if (!resourceId) {
      return { success: false, message: "Identifiant de chambre manquant." };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const room = await tx.resource.findUnique({
        where: { id: resourceId },
      });

      if (!room || room.type !== "ROOM") {
        throw new Error("Chambre introuvable.");
      }

      if (room.status !== ResourceStatus.CLEANING) {
        throw new Error(
          `Action impossible : "${room.name}" est au statut ${room.status} (attendu : CLEANING).`
        );
      }

      return tx.resource.update({
        where: { id: resourceId },
        data: { status: ResourceStatus.AVAILABLE },
      });
    });

    revalidatePath("/staff/rooms");
    revalidatePath("/staff");
    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/booking");

    return {
      success: true,
      message: `"${updated.name}" est maintenant prête et Disponible (AVAILABLE).`,
    };
  } catch (error: unknown) {
    console.error("Erreur staffCompleteCleaningAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de valider la fin du ménage.",
    };
  }
}

/**
 * Passe une chambre en statut CLEANING (ex: après départ client ou après réparation).
 * Si la chambre quitte le statut MAINTENANCE, clôture les blocages techniques en cours.
 */
export async function staffMoveRoomToCleaningAction(
  resourceId: string
): Promise<StaffRoomActionResult> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]);

    if (!resourceId) {
      return { success: false, message: "Identifiant de chambre manquant." };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const room = await tx.resource.findUnique({
        where: { id: resourceId },
      });

      if (!room || room.type !== "ROOM") {
        throw new Error("Chambre introuvable.");
      }

      if (room.status === ResourceStatus.CLEANING) {
        return room;
      }

      const now = new Date();
      if (room.status === ResourceStatus.MAINTENANCE) {
        // Clôture les blocages actifs ou futurs liés à l'intervention terminée
        await tx.resourceBlock.updateMany({
          where: {
            resourceId: room.id,
            startDate: { lt: now },
            endDate: { gt: now },
          },
          data: { endDate: now },
        });
        await tx.resourceBlock.deleteMany({
          where: {
            resourceId: room.id,
            startDate: { gte: now },
          },
        });
      }

      return tx.resource.update({
        where: { id: resourceId },
        data: { status: ResourceStatus.CLEANING },
      });
    });

    revalidatePath("/staff/rooms");
    revalidatePath("/staff");
    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/booking");

    return {
      success: true,
      message: `"${updated.name}" passée en statut Ménage (CLEANING).`,
    };
  } catch (error: unknown) {
    console.error("Erreur staffMoveRoomToCleaningAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de passer la chambre en ménage.",
    };
  }
}

/**
 * Signale un problème technique sur une chambre depuis le terrain :
 * - Passe le statut de la chambre à MAINTENANCE
 * - Crée automatiquement un ResourceBlock bloquant les nouvelles réservations.
 */
export async function staffReportRoomIssueAction(
  formData: FormData
): Promise<StaffRoomActionResult> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]);

    const parsed = staffReportRoomIssueSchema.safeParse({
      resourceId: formData.get("resourceId"),
      reason: formData.get("reason"),
      durationDays: formData.get("durationDays") || "2",
    });

    if (!parsed.success) {
      return {
        success: false,
        message: formatZodError(parsed.error),
      };
    }

    const { resourceId, reason: rawReason, durationDays } = parsed.data;
    const startDate = new Date();
    const endDate = new Date(
      startDate.getTime() + durationDays * 24 * 60 * 60 * 1000
    );

    const outcome = await runSerializableTransaction(async (tx) => {
      const room = await tx.resource.findUnique({
        where: { id: resourceId },
      });

      if (!room || room.type !== "ROOM") {
        throw new Error("Chambre introuvable.");
      }

      const conflictingReservation = await tx.reservationItem.findFirst({
        where: {
          resourceId: room.id,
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

      await tx.resource.update({
        where: { id: room.id },
        data: { status: ResourceStatus.MAINTENANCE },
      });

      const createdBlock = await tx.resourceBlock.create({
        data: {
          resourceId: room.id,
          startDate,
          endDate,
          reason: rawReason,
        },
      });

      return {
        roomName: room.name,
        conflictRef: conflictingReservation?.reservation.reference || null,
        createdBlock: {
          id: createdBlock.id,
          resourceId: createdBlock.resourceId,
          startDate: createdBlock.startDate.toISOString(),
          endDate: createdBlock.endDate.toISOString(),
          reason: createdBlock.reason,
        },
      };
    });

    revalidatePath("/staff/rooms");
    revalidatePath("/staff");
    revalidatePath("/admin/resources");
    revalidatePath("/admin");
    revalidatePath("/booking");

    const baseMsg = `Problème signalé sur "${outcome.roomName}" : statut passé à MAINTENANCE et blocage créé (${durationDays} j.).`;

    return {
      success: true,
      hasConflictWarning: Boolean(outcome.conflictRef),
      createdBlock: outcome.createdBlock,
      message: outcome.conflictRef
        ? `${baseMsg} ⚠️ Attention : chevauchement détecté avec le dossier #${outcome.conflictRef}, prévenez la réception.`
        : baseMsg,
    };
  } catch (error: unknown) {
    console.error("Erreur staffReportRoomIssueAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de signaler le problème technique.",
    };
  }
}
