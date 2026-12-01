import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { getRecentAuditLogs } from "@/lib/audit";
import {
  FALLBACK_STAFF_USERS,
  SerializedStaffUser,
} from "@/lib/fallback-data";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";
import { UsersAuditManager } from "@/components/admin/UsersAuditManager";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await getAdminSession();
  if (!session || session.role !== "ADMIN") {
    redirect(
      "/forbidden?from=/admin/users&reason=" +
        encodeURIComponent(
          "La gestion des comptes utilisateurs et du journal d'audit est réservée à l'Administrateur."
        )
    );
  }

  let users: SerializedStaffUser[] = [];
  let usingFallbackData = false;

  try {
    const dbUsers = await prisma.user.findMany({
      where: {
        role: { in: ["ADMIN", "RECEPTIONIST", "STOCK_MANAGER"] },
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });

    users = dbUsers.map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone,
      role: u.role as SerializedStaffUser["role"],
      isActive: u.isActive,
      tokenVersion: u.tokenVersion,
      createdAt: u.createdAt.toISOString(),
    }));
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    users = FALLBACK_STAFF_USERS;
    usingFallbackData = true;
  }

  const auditRes = await getRecentAuditLogs(80);

  return (
    <UsersAuditManager
      initialUsers={users}
      initialAuditLogs={auditRes.logs}
      currentAdminId={session.sub}
      usingFallbackData={usingFallbackData || auditRes.usingFallbackData}
    />
  );
}
