import { NextRequest, NextResponse } from "next/server";
import { saveUploadedResourceImage } from "@/lib/media-storage";
import { requireActiveStaffRole } from "@/lib/staff-guard";

export async function POST(request: NextRequest) {
  try {
    await requireActiveStaffRole(["ADMIN"]);
  } catch (error: unknown) {
    const msg =
      error instanceof Error ? error.message : "Accès non autorisé.";
    const status = msg.startsWith("Session") ? 401 : 403;
    return NextResponse.json({ success: false, message: msg }, { status });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "Aucun fichier image reçu." },
        { status: 400 }
      );
    }

    const saved = await saveUploadedResourceImage(file);
    return NextResponse.json({
      success: true,
      url: saved.url,
      provider: saved.provider,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Échec de l'upload de l'image.",
      },
      { status: 400 }
    );
  }
}
