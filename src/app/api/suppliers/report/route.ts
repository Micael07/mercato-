import { NextResponse } from "next/server";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db, suppliers, purchaseOrders, financialEntries } from "@/db";
import { requireApiAuth } from "@/lib/auth";
import { roundMoney, toNumber } from "@/lib/format";
import { dateInTz } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Relatório completo de fornecedores: cadastro + resumo de compras e contas a pagar. */
export async function GET(req: Request) {
  const auth = await requireApiAuth(req, "purchases.read");
  if ("error" in auth) return auth.error;
  const { ctx } = auth;

  const list = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.companyId, ctx.company.id))
    .orderBy(asc(suppliers.legalName));

  const orders = await db
    .select({
      supplierId: purchaseOrders.supplierId,
      count: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${purchaseOrders.total}), 0)`,
      last: sql<string | null>`max(${purchaseOrders.createdAt})`,
    })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.companyId, ctx.company.id),
        notInArray(purchaseOrders.status, ["draft", "cancelled"])
      )
    )
    .groupBy(purchaseOrders.supplierId);

  const today = dateInTz(new Date());
  const entries = await db
    .select({
      supplierId: financialEntries.supplierId,
      amount: financialEntries.amount,
      paid: financialEntries.paidAmount,
      dueDate: financialEntries.dueDate,
    })
    .from(financialEntries)
    .where(
      and(
        eq(financialEntries.companyId, ctx.company.id),
        eq(financialEntries.type, "payable"),
        inArray(financialEntries.status, ["open", "partial"])
      )
    );

  const orderMap = new Map(orders.map((o) => [o.supplierId, o]));
  const openMap = new Map<string, { open: number; overdue: number }>();
  for (const e of entries) {
    if (!e.supplierId) continue;
    const remaining = toNumber(e.amount) - toNumber(e.paid);
    const cur = openMap.get(e.supplierId) ?? { open: 0, overdue: 0 };
    cur.open += remaining;
    if (e.dueDate < today) cur.overdue += remaining;
    openMap.set(e.supplierId, cur);
  }

  const items = list.map((s) => {
    const o = orderMap.get(s.id);
    const f = openMap.get(s.id);
    return {
      code: s.code,
      personType: s.personType,
      document: s.document,
      legalName: s.legalName,
      tradeName: s.tradeName,
      contactName: s.contactName,
      phone: s.phone,
      whatsapp: s.whatsapp,
      email: s.email,
      address: s.address,
      zipCode: s.zipCode,
      city: s.city,
      state: s.state,
      paymentTerms: s.paymentTerms,
      cnaeCode: s.cnaeCode,
      cnaeDescription: s.cnaeDescription,
      categories: s.categories ?? [],
      notes: s.notes,
      status: s.status,
      createdAt: s.createdAt,
      ordersCount: o?.count ?? 0,
      purchasedTotal: roundMoney(toNumber(o?.total ?? 0)),
      lastPurchaseAt: o?.last ?? null,
      payableOpen: roundMoney(f?.open ?? 0),
      payableOverdue: roundMoney(f?.overdue ?? 0),
    };
  });

  return NextResponse.json({ items });
}
