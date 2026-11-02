import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

/**
 * Exécute une transaction Prisma en isolation SERIALIZABLE avec nouvelles tentatives automatiques.
 *
 * Pourquoi : en READ COMMITTED (défaut PostgreSQL), le schéma « vérifier puis insérer »
 * (anti-surbooking, contrôle de stock) peut laisser passer deux requêtes simultanées.
 * En SERIALIZABLE, PostgreSQL détecte le conflit et annule l'une des deux transactions
 * (code Prisma P2034) ; on la rejoue alors, et elle voit cette fois la réservation concurrente.
 */
export async function runSerializableTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxAttempts = 4
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 15000,
      });
    } catch (error) {
      const isSerializationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034";

      if (!isSerializationConflict || attempt >= maxAttempts) {
        throw error;
      }

      // Petite attente progressive avant de rejouer la transaction
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}
