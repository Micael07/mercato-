import { describe, expect, it } from "vitest";
import { detectImageMime, productImageUrl } from "@/lib/product-image";

describe("foto de produto", () => {
  it("identifica o formato pelos bytes", () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(detectImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("recusa arquivos que não são imagem", () => {
    expect(detectImageMime(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(detectImageMime(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(detectImageMime(new Uint8Array([]))).toBeNull();
  });
  it("monta a URL versionada só quando há foto", () => {
    expect(productImageUrl("abc", null)).toBeNull();
    expect(productImageUrl("abc", "2026-12-03T10:00:00.000Z")).toBe(`/api/products/abc/image?v=${Date.parse("2026-12-03T10:00:00.000Z")}`);
  });
});
