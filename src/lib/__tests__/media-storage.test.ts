import { describe, expect, it } from "vitest";
import {
  detectImageMimeFromBytes,
  MAX_IMAGE_BYTES,
  sanitizeResourceImageUrls,
  validateImageUpload,
} from "@/lib/media-storage";

describe("media-storage.ts", () => {
  it("détecte les signatures binaires JPEG, PNG et WebP", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const txt = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]);

    expect(detectImageMimeFromBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(png)).toBe("image/png");
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");
    expect(detectImageMimeFromBytes(txt)).toBeNull();
  });

  it("valide taille, type MIME réel et assainit la liste d'images", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    expect(
      validateImageUpload({ mimeType: "image/png", size: 1024, bytes: png }).ok
    ).toBe(true);

    expect(
      validateImageUpload({
        mimeType: "image/jpeg",
        size: 1024,
        bytes: png,
      }).ok
    ).toBe(false);

    expect(
      validateImageUpload({
        mimeType: "image/png",
        size: MAX_IMAGE_BYTES + 1,
        bytes: png,
      }).ok
    ).toBe(false);

    const sanitized = sanitizeResourceImageUrls([
      "https://images.unsplash.com/photo-1",
      "https://images.unsplash.com/photo-1",
      "/uploads/resources/test.webp",
      "javascript:alert(1)",
      "",
    ]);
    expect(sanitized).toEqual([
      "https://images.unsplash.com/photo-1",
      "/uploads/resources/test.webp",
    ]);
  });
});
