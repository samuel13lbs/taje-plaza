import prisma from "@/lib/prisma";
import {
  AdminSessionPayload,
  requireStaffRole,
  StaffRole,
} from "@/lib/auth";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";

/**
 * Garde serveur Node (hors Edge middleware) vérifiant :
 * 1. Signature HMAC et rôle de la session (`requireStaffRole`)
 * 2. Compte toujours actif (`User.isActive === true`)
 * 3. Jeton non révoqué (`User.tokenVersion === session.tv`) et rôle en base toujours autorisé.
 */
export async function requireActiveStaffRole(
  allowedRoles: StaffRole[] = ["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"]
): Promise<AdminSessionPayload> {
  const session = await requireStaffRole(allowedRoles);

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.sub },
      select: {
        id: true,
        isActive: true,
        tokenVersion: true,
        role: true,
      },
    });

    if (!dbUser) {
      if (isDemoFallbackEnabled()) {
        return session;
      }
      throw new Error(
        "Session invalide : compte utilisateur introuvable. Veuillez vous reconnecter."
      );
    }

    if (!dbUser.isActive) {
      throw new Error(
        "Accès refusé : votre compte a été désactivé par l'administrateur."
      );
    }

    if (
      typeof session.tv === "number" &&
      dbUser.tokenVersion !== session.tv
    ) {
      throw new Error(
        "Session expirée ou révoquée suite à une mise à jour de sécurité. Veuillez vous reconnecter."
      );
    }

    if (!allowedRoles.includes(dbUser.role as StaffRole)) {
      throw new Error(
        `Accès refusé : votre rôle (${dbUser.role}) n'est plus habilité pour cette opération.`
      );
    }

    return {
      ...session,
      role: dbUser.role as StaffRole,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith("Accès refusé") ||
        error.message.startsWith("Session"))
    ) {
      throw error;
    }
    if (isDemoFallbackEnabled()) {
      return session;
    }
    throw error;
  }
}
