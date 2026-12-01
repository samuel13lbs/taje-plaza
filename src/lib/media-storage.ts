import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo

export const ALLOWED_IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/**
 * Inspecte les premiers octets (magic bytes) d'un fichier image pour éviter l'usurpation de Content-Type.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69 &&
    bytes[11] === 0x66
  ) {
    return "image/avif";
  }
  return null;
}

export function validateImageUpload(params: {
  mimeType: string;
  size: number;
  bytes: Uint8Array;
}): { ok: true; detectedMime: string; extension: string } | { ok: false; message: string } {
  if (params.size <= 0) {
    return { ok: false, message: "Le fichier image est vide." };
  }
  if (params.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      message: "La taille de l'image dépasse la limite autorisée de 5 Mo.",
    };
  }
  const detectedMime = detectImageMimeFromBytes(params.bytes);
  if (!detectedMime || !ALLOWED_IMAGE_MIME_EXT[detectedMime]) {
    return {
      ok: false,
      message: "Format image non supporté. Utilisez JPEG, PNG, WebP ou AVIF.",
    };
  }
  if (
    params.mimeType &&
    ALLOWED_IMAGE_MIME_EXT[params.mimeType] &&
    params.mimeType !== detectedMime
  ) {
    return {
      ok: false,
      message: "Le contenu binaire du fichier ne correspond pas à son extension.",
    };
  }
  return {
    ok: true,
    detectedMime,
    extension: ALLOWED_IMAGE_MIME_EXT[detectedMime],
  };
}

export function sanitizeResourceImageUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of urls) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (
      !trimmed.startsWith("https://") &&
      !trimmed.startsWith("http://") &&
      !trimmed.startsWith("/uploads/")
    ) {
      continue;
    }
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= 12) break;
  }
  return cleaned;
}

export async function saveUploadedResourceImage(file: File): Promise<{
  url: string;
  provider: "LOCAL";
}> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validateImageUpload({
    mimeType: file.type,
    size: file.size,
    bytes: new Uint8Array(buffer),
  });

  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "resources");
  await mkdir(uploadDir, { recursive: true });

  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${validation.extension}`;
  const fullPath = path.join(uploadDir, fileName);
  await writeFile(fullPath, buffer);

  return {
    url: `/uploads/resources/${fileName}`,
    provider: "LOCAL",
  };
}
