import { NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, suppliers } from "@/db";
import { requireApiAuth } from "@/lib/auth";
import { isValidCnpj, lookupCnpj } from "@/lib/cnpj";

export const dynamic = "force-dynamic";
const BATCH = 12;

/** Preenche o CNAE principal dos fornecedores PJ já cadastrados que ainda não têm (até 12 por chamada). */
export async function POST(req: Request) {
  const auth = await requireApiAuth(req, "purchases.manage");
  if ("error" in auth) return auth.error;
  const { ctx } = auth;

  const pending = await db
    .select({ id: suppliers.id, document: suppliers.document })
    .from(suppliers)
    .where(and(eq(suppliers.companyId, ctx.company.id), isNull(suppliers.cnaeCode), sql`length(${suppliers.document}) = 14`));
  const valid = pending.filter((p) => isValidCnpj(p.document));

  let updated = 0;
  let failed = 0;
  for (const row of valid.slice(0, BATCH)) {
    const res = await lookupCnpj(row.document, { timeoutMs: 6000 });
    if (res.ok && res.data.cnaeCode) {
      await db
        .update(suppliers)
        .set({ cnaeCode: res.data.cnaeCode, cnaeDescription: res.data.cnaeDescription || null, updatedAt: new Date() })
        .where(and(eq(suppliers.id, row.id), eq(suppliers.companyId, ctx.company.id)));
      updated += 1;
    } else {
      failed += 1;
    }
  }
  return NextResponse.json({ updated, failed, remaining: Math.max(0, valid.length - updated) });
}
