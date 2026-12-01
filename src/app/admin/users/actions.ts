"use server";

import { revalidatePath } from "next/cache";
import { Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { hashPasswordPbkdf2 } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { requireActiveStaffRole } from "@/lib/staff-guard";
import { runSerializableTransaction } from "@/lib/transactions";
import {
  createStaffUserSchema,
  formatZodError,
  resetStaffPasswordSchema,
  updateStaffUserRoleSchema,
} from "@/lib/validation";

export type UserActionResult = {
  success: boolean;
  message: string;
};

export async function createStaffUserAction(
  formData: FormData
): Promise<UserActionResult> {
  try {
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const parsed = createStaffUserSchema.safeParse({
      firstName: formData.get("firstName"),
      lastName: formData.get("lastName"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      role: formData.get("role"),
      password: formData.get("password"),
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const { firstName, lastName, email, phone, role, password } = parsed.data;
    const passwordHash = await hashPasswordPbkdf2(password);

    const created = await runSerializableTransaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email } });
      if (existing) {
        throw new Error("Un compte avec cette adresse email existe déjà.");
      }

      const user = await tx.user.create({
        data: {
          firstName,
          lastName,
          email,
          phone,
          role: role as Role,
          passwordHash,
          isActive: true,
          tokenVersion: 0,
          isCompany: false,
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "USER_CREATED",
        entityType: "User",
        entityId: user.id,
        summary: `Création du compte ${role} : ${firstName} ${lastName} (${email})`,
        metadata: { email, role },
      });

      return user;
    });

    revalidatePath("/admin/users");
    return {
      success: true,
      message: `Compte "${created.firstName} ${created.lastName}" (${created.role}) créé avec succès.`,
    };
  } catch (error: unknown) {
    console.error("Erreur createStaffUserAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de créer le compte utilisateur.",
    };
  }
}

export async function updateStaffUserRoleAction(
  userId: string,
  nextRole: "ADMIN" | "RECEPTIONIST" | "STOCK_MANAGER"
): Promise<UserActionResult> {
  try {
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const parsed = updateStaffUserRoleSchema.safeParse({
      userId,
      role: nextRole,
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    if (parsed.data.userId === actor.sub) {
      return {
        success: false,
        message:
          "Action bloquée : vous ne pouvez pas modifier votre propre rôle.",
      };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: parsed.data.userId },
      });
      if (!target) {
        throw new Error("Compte utilisateur introuvable.");
      }

      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          role: parsed.data.role as Role,
          tokenVersion: { increment: 1 },
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "USER_ROLE_UPDATED",
        entityType: "User",
        entityId: user.id,
        summary: `Changement de rôle pour ${user.firstName} ${user.lastName} : ${target.role} → ${parsed.data.role}`,
        metadata: { previousRole: target.role, nextRole: parsed.data.role },
      });

      return user;
    });

    revalidatePath("/admin/users");
    return {
      success: true,
      message: `Rôle de ${updated.firstName} ${updated.lastName} mis à jour (${updated.role}). Ses sessions précédentes ont été révoquées.`,
    };
  } catch (error: unknown) {
    console.error("Erreur updateStaffUserRoleAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier le rôle utilisateur.",
    };
  }
}

export async function toggleStaffUserActiveAction(
  userId: string,
  nextActive: boolean
): Promise<UserActionResult> {
  try {
    const actor = await requireActiveStaffRole(["ADMIN"]);
    if (!userId) {
      return { success: false, message: "Identifiant utilisateur manquant." };
    }

    if (userId === actor.sub && !nextActive) {
      return {
        success: false,
        message:
          "Action bloquée : vous ne pouvez pas désactiver votre propre compte.",
      };
    }

    const updated = await runSerializableTransaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: userId } });
      if (!target) {
        throw new Error("Compte utilisateur introuvable.");
      }

      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          isActive: nextActive,
          tokenVersion: !nextActive ? { increment: 1 } : undefined,
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "USER_STATUS_UPDATED",
        entityType: "User",
        entityId: user.id,
        summary: `${nextActive ? "Réactivation" : "Désactivation"} du compte ${user.firstName} ${user.lastName} (${user.email})`,
        metadata: { isActive: nextActive },
      });

      return user;
    });

    revalidatePath("/admin/users");
    return {
      success: true,
      message: nextActive
        ? `Le compte ${updated.email} a été réactivé.`
        : `Le compte ${updated.email} a été désactivé et ses sessions révoquées.`,
    };
  } catch (error: unknown) {
    console.error("Erreur toggleStaffUserActiveAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de modifier le statut du compte.",
    };
  }
}

export async function resetStaffPasswordAction(
  formData: FormData
): Promise<UserActionResult> {
  try {
    const actor = await requireActiveStaffRole(["ADMIN"]);
    const parsed = resetStaffPasswordSchema.safeParse({
      userId: formData.get("userId"),
      newPassword: formData.get("newPassword"),
    });

    if (!parsed.success) {
      return { success: false, message: formatZodError(parsed.error) };
    }

    const passwordHash = await hashPasswordPbkdf2(parsed.data.newPassword);

    const updated = await runSerializableTransaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: parsed.data.userId },
      });
      if (!target) {
        throw new Error("Compte utilisateur introuvable.");
      }

      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.sub,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        action: "USER_PASSWORD_RESET",
        entityType: "User",
        entityId: user.id,
        summary: `Réinitialisation du mot de passe & révocation des sessions de ${user.firstName} ${user.lastName}`,
      });

      return user;
    });

    revalidatePath("/admin/users");
    return {
      success: true,
      message: `Mot de passe mis à jour pour ${updated.email}. Toutes ses sessions actives ont été révoquées.`,
    };
  } catch (error: unknown) {
    console.error("Erreur resetStaffPasswordAction:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Impossible de réinitialiser le mot de passe.",
    };
  }
}
