"use server";

import { requireActiveStaffRole } from "@/lib/staff-guard";
import {
  searchReservationsQuick,
  SearchableReservationSummary,
} from "@/lib/reservations-queries";
import { formatZodError, quickSearchSchema } from "@/lib/validation";

export type { SearchableReservationSummary };

export async function searchAdminReservationsAction(rawQuery: string): Promise<{
  success: boolean;
  results: SearchableReservationSummary[];
  message?: string;
}> {
  try {
    await requireActiveStaffRole(["ADMIN", "RECEPTIONIST"]);

    const parsed = quickSearchSchema.safeParse({ query: rawQuery ?? "" });
    if (!parsed.success) {
      return {
        success: false,
        results: [],
        message: formatZodError(parsed.error),
      };
    }

    const results = await searchReservationsQuick(parsed.data.query, 8);
    return { success: true, results };
  } catch (error: unknown) {
    return {
      success: false,
      results: [],
      message:
        error instanceof Error
          ? error.message
          : "Erreur lors de la recherche.",
    };
  }
}
