import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, products, productImages } from "@/db";
import { requireApiAuth } from "@/lib/auth";
import { extractRequestMeta, recordAudit } from "@/lib/audit";
import { PRODUCT_IMAGE_MAX_BYTES, detectImageMime } from "@/lib/product-image";

export const dynamic = "force-dynamic";

async function findProduct(id: string, companyId: string) {
  const [prod] = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(and(eq(products.id, id), eq(products.companyId, companyId)))
    .limit(1);
  return prod;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req, "products.read");
  if ("error" in auth) return auth.error;
  const { id } = await params;

  const [img] = await db
    .select({ data: productImages.data, mimeType: productImages.mimeType, updatedAt: productImages.updatedAt })
    .from(productImages)
    .where(and(eq(productImages.productId, id), eq(productImages.companyId, auth.ctx.company.id)))
    .limit(1);
  if (!img) return new NextResponse(null, { status: 404 });

  const etag = `"${new Date(img.updatedAt).getTime()}"`;
  const headers = {
    ETag: etag,
    "Cache-Control": "private, max-age=86400",
    "Content-Type": img.mimeType,
    "X-Content-Type-Options": "nosniff",
  };
  if (req.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
  return new NextResponse(new Uint8Array(img.data), { headers });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req, "products.update");
  if ("error" in auth) return auth.error;
  const { ctx } = auth;
  const { id } = await params;

  const prod = await findProduct(id, ctx.company.id);
  if (!prod) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });

  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) return NextResponse.json({ error: "Nenhuma imagem enviada." }, { status: 400 });
  if (bytes.length > PRODUCT_IMAGE_MAX_BYTES)
    return NextResponse.json({ error: "A imagem é grande demais (máximo de 600 KB após a redução)." }, { status: 413 });
  const mime = detectImageMime(bytes);
  if (!mime) return NextResponse.json({ error: "Formato não aceito. Use JPG, PNG ou WebP." }, { status: 415 });

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(productImages)
      .values({ productId: id, companyId: ctx.company.id, mimeType: mime, data: Buffer.from(bytes), sizeBytes: bytes.length, updatedAt: now })
      .onConflictDoUpdate({
        target: productImages.productId,
        set: { mimeType: mime, data: Buffer.from(bytes), sizeBytes: bytes.length, updatedAt: now },
      });
    await tx.update(products).set({ imageUpdatedAt: now }).where(eq(products.id, id));
    await recordAudit(
      {
        companyId: ctx.company.id,
        establishmentId: ctx.establishment.id,
        userId: ctx.user.id,
        userName: ctx.user.name,
        action: "product_image_set",
        entity: "product",
        entityId: id,
        newData: { name: prod.name, sizeBytes: bytes.length },
        ...extractRequestMeta(req),
      },
      tx as unknown as typeof db
    );
  });
  return NextResponse.json({ imageUpdatedAt: now.toISOString() });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req, "products.update");
  if ("error" in auth) return auth.error;
  const { ctx } = auth;
  const { id } = await params;

  const prod = await findProduct(id, ctx.company.id);
  if (!prod) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });

  await db.transaction(async (tx) => {
    await tx.delete(productImages).where(and(eq(productImages.productId, id), eq(productImages.companyId, ctx.company.id)));
    await tx.update(products).set({ imageUpdatedAt: null }).where(eq(products.id, id));
    await recordAudit(
      {
        companyId: ctx.company.id,
        establishmentId: ctx.establishment.id,
        userId: ctx.user.id,
        userName: ctx.user.name,
        action: "product_image_removed",
        entity: "product",
        entityId: id,
        newData: { name: prod.name },
        ...extractRequestMeta(req),
      },
      tx as unknown as typeof db
    );
  });
  return NextResponse.json({ ok: true });
}
