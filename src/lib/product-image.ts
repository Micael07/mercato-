// Foto de produto: validação do arquivo recebido (a imagem já chega reduzida pelo navegador).

export const PRODUCT_IMAGE_MAX_BYTES = 600 * 1024;
export type ProductImageMime = "image/jpeg" | "image/png" | "image/webp";

/** Identifica o formato pelos bytes iniciais, sem confiar no Content-Type enviado. */
export function detectImageMime(bytes: Uint8Array): ProductImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  )
    return "image/png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  )
    return "image/webp";
  return null;
}

export function productImageUrl(id: string, updatedAt: string | Date | null | undefined): string | null {
  if (!updatedAt) return null;
  const v = new Date(updatedAt).getTime();
  return `/api/products/${id}/image?v=${v}`;
}
