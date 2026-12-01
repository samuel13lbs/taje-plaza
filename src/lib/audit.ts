import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  FALLBACK_AUDIT_LOGS,
  SerializedAuditLog,
} from "@/lib/fallback-data";
import { isDemoFallbackEnabled } from "@/lib/runtime-config";

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface WriteAuditLogInput {
  actorId?: string | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown> | null;
}

/**
 * Enregistre une entrée d'audit traçable dans PostgreSQL.
 * Tolère l'absence de base en mode démo si `isDemoFallbackEnabled()` est actif.
 */
export async function writeAuditLog(
  db: DbClient,
  input: WriteAuditLogInput
): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorId: input.actorId || null,
        actorEmail: input.actorEmail,
        actorName: input.actorName,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        summary: input.summary,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      console.error("Erreur writeAuditLog :", error);
    }
  }
}

export async function getRecentAuditLogs(
  limit: number = 60
): Promise<{ logs: SerializedAuditLog[]; usingFallbackData: boolean }> {
  const safeLimit = Math.min(200, Math.max(1, limit));

  try {
    const rows = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: safeLimit,
    });

    return {
      logs: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorEmail: row.actorEmail,
        actorName: row.actorName,
        actorRole: row.actorRole,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        summary: row.summary,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      })),
      usingFallbackData: false,
    };
  } catch (error) {
    if (!isDemoFallbackEnabled()) {
      throw error;
    }
    return {
      logs: FALLBACK_AUDIT_LOGS.slice(0, safeLimit),
      usingFallbackData: true,
    };
  }
}
