"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Edit3, FileSpreadsheet, FileText, Loader2, Plus, RefreshCw, Search, TriangleAlert, X } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { useToast } from "@/components/ui/toast";
import { downloadExcelXml, formatCnpjCpf, formatCurrency } from "@/lib/format";
import { downloadReportPdf } from "@/lib/report-pdf";
import { SUGGESTED_CATEGORIES, cnaeLabel, formatCnae, normalizeCategories } from "@/lib/supplier-categories";
import {
  Badge,
  Button,
  Drawer,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/ui/primitives";
import { ColumnDef, DataTable } from "@/components/ui/data-table";

interface SupplierRow {
  id: string;
  code: string;
  personType: string;
  document: string | null;
  legalName: string;
  tradeName: string | null;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  zipCode: string | null;
  city: string | null;
  state: string | null;
  paymentTerms: string | null;
  notes: string | null;
  cnaeCode: string | null;
  cnaeDescription: string | null;
  categories: string[];
  status: string;
}

interface ReportRow {
  code: string; personType: string; document: string | null; legalName: string; tradeName: string | null;
  contactName: string | null; phone: string | null; whatsapp: string | null; email: string | null;
  address: string | null; zipCode: string | null; city: string | null; state: string | null;
  paymentTerms: string | null; notes: string | null; status: string; createdAt: string;
  cnaeCode: string | null; cnaeDescription: string | null; categories: string[];
  ordersCount: number; purchasedTotal: number; lastPurchaseAt: string | null; payableOpen: number; payableOverdue: number;
}

const fmtDate = (value: string | null) => (value ? new Date(value).toLocaleDateString("pt-BR") : "");

const EMPTY_FORM = {
  id: "",
  personType: "PJ",
  document: "",
  legalName: "",
  tradeName: "",
  contactName: "",
  phone: "",
  whatsapp: "",
  email: "",
  zipCode: "",
  address: "",
  city: "",
  state: "",
  paymentTerms: "",
  notes: "",
  cnaeCode: "",
  cnaeDescription: "",
  categories: [] as string[],
};

export default function FornecedoresPage() {
  const { session, hasPermission } = useSession();
  const { toast } = useToast();

  const [items, setItems] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [lookup, setLookup] = useState<{
    state: "idle" | "loading" | "ok" | "warn" | "error";
    message: string;
  }>({ state: "idle", message: "" });
  const [categoryFilter, setCategoryFilter] = useState("");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [cnaeBusy, setCnaeBusy] = useState(false);
  const [exporting, setExporting] = useState<"xls" | "pdf" | null>(null);
  const lastLookup = React.useRef("");

  const maskDocument = (value: string) => {
    const d = value.replace(/\D/g, "").slice(0, 14);
    if (d.length <= 11) {
      return d
        .replace(/^(\d{3})(\d)/, "$1.$2")
        .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
        .replace(/\.(\d{3})(\d)/, ".$1-$2");
    }
    return d
      .replace(/^(\d{2})(\d)/, "$1.$2")
      .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1/$2")
      .replace(/(\d{4})(\d)/, "$1-$2");
  };

  const openDrawer = (next: typeof EMPTY_FORM) => {
    lastLookup.current = "";
    setLookup({ state: "idle", message: "" });
    setForm(next);
    setDrawerOpen(true);
  };

  const fetchCnpj = async (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (digits.length !== 14) return;
    lastLookup.current = digits;
    setLookup({ state: "loading", message: "Consultando CNPJ..." });
    try {
      const res = await fetch(`/api/suppliers/cnpj/${digits}`);
      const body = await res.json();
      if (lastLookup.current !== digits) return;
      if (!res.ok) {
        setLookup({ state: "error", message: body.error ?? "Falha na consulta." });
        return;
      }
      const d = body.data;
      setForm((f) => ({
        ...f,
        personType: "PJ",
        document: maskDocument(digits),
        legalName: d.legalName || f.legalName,
        tradeName: d.tradeName || f.tradeName,
        phone: f.phone || d.phone || "",
        email: f.email || d.email || "",
        zipCode: d.zipCode || f.zipCode,
        address: d.address || f.address,
        city: d.city || f.city,
        state: d.state || f.state,
        cnaeCode: d.cnaeCode || f.cnaeCode,
        cnaeDescription: d.cnaeDescription || f.cnaeDescription,
      }));
      if (body.existing && !form.id) {
        setLookup({
          state: "warn",
          message: `Este CNPJ já está cadastrado como "${body.existing.legalName}".`,
        });
      } else if (!d.active) {
        setLookup({
          state: "warn",
          message: `Dados preenchidos, mas a situação cadastral é ${d.situation || "não ativa"}. Confira antes de comprar.`,
        });
      } else {
        setLookup({
          state: "ok",
          message: "Dados preenchidos pela Receita. Confira e complete o que faltar.",
        });
      }
    } catch {
      setLookup({ state: "error", message: "Sem conexão para consultar o CNPJ." });
    }
  };

  const fetchCnae = async () => {
    const digits = form.document.replace(/\D/g, "");
    if (digits.length !== 14) return;
    setCnaeBusy(true);
    try {
      const res = await fetch(`/api/suppliers/cnpj/${digits}`);
      const body = await res.json();
      if (!res.ok) { toast({ type: "error", title: body.error ?? "Falha na consulta." }); return; }
      if (!body.data.cnaeCode) { toast({ type: "error", title: "A consulta não retornou o CNAE deste CNPJ." }); return; }
      setForm((f) => ({ ...f, cnaeCode: body.data.cnaeCode, cnaeDescription: body.data.cnaeDescription }));
    } catch {
      toast({ type: "error", title: "Sem conexão para consultar o CNPJ." });
    } finally {
      setCnaeBusy(false);
    }
  };

  const addTags = (raw: string) => {
    const next = normalizeCategories([...form.categories, ...raw.split(/[,;]/)]);
    setForm((f) => ({ ...f, categories: next }));
    setTagDraft("");
  };

  const syncCnae = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/suppliers/cnae-sync", { method: "POST" });
      const body = await res.json();
      if (!res.ok) { toast({ type: "error", title: body.error ?? "Falha ao atualizar." }); return; }
      toast({ type: body.updated ? "success" : "error", title: body.updated ? `${body.updated} fornecedor(es) com CNAE atualizado.${body.failed ? ` ${body.failed} não encontrado(s) na base pública.` : ""}` : "Nenhum CNAE pôde ser obtido agora. Tente novamente em instantes." });
      void load();
    } finally {
      setSyncing(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await fetch(`/api/suppliers${qs}`);
      if (res.ok) {
        const list = ((await res.json()).items ?? []) as SupplierRow[];
        setItems(list);
        if (!q.trim()) setAllTags(normalizeCategories(list.flatMap((r) => r.categories ?? [])).sort((a, b) => a.localeCompare(b, "pt-BR")));
      }
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load, session?.company.id]);

  const exportReport = async (kind: "xls" | "pdf") => {
    setExporting(kind);
    try {
      const res = await fetch("/api/suppliers/report", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const rows = ((await res.json()).items ?? []) as ReportRow[];
      if (!rows.length) { toast({ type: "error", title: "Nenhum fornecedor cadastrado para exportar." }); return; }
      const stamp = new Date().toISOString().slice(0, 10);
      const status = (r: ReportRow) => (r.status === "active" ? "Ativo" : "Inativo");
      if (kind === "xls") {
        downloadExcelXml(`fornecedores-${stamp}`, "Fornecedores",
          ["Código", "Tipo", "CPF/CNPJ", "Razão social / Nome", "Nome fantasia", "Contato", "Telefone", "WhatsApp", "E-mail", "Endereço", "CEP", "Cidade", "UF", "Categorias secundárias", "Cond. pagamento", "Situação", "Cadastrado em", "Pedidos", "Total comprado (R$)", "Última compra", "A pagar em aberto (R$)", "Vencido (R$)", "Observações"],
          rows.map((r) => [r.code, r.personType, formatCnpjCpf(r.document), r.legalName, r.tradeName, r.contactName, r.phone, r.whatsapp, r.email, r.address, r.zipCode, r.city, r.state, (r.categories ?? []).join("; "), r.paymentTerms, status(r), fmtDate(r.createdAt), r.ordersCount, r.purchasedTotal, fmtDate(r.lastPurchaseAt), r.payableOpen, r.payableOverdue, r.notes]));
      } else {
        const sum = (pick: (r: ReportRow) => number) => rows.reduce((a, r) => a + pick(r), 0);
        await downloadReportPdf(`fornecedores-${stamp}`, {
          company: session?.company.tradeName ?? "",
          cnpj: formatCnpjCpf(session?.company.cnpj),
          establishment: session?.establishment.name ?? "",
          title: "Relatório de fornecedores",
          periodText: `${rows.length} fornecedor(es) cadastrado(s) · ${rows.filter((r) => r.status === "active").length} ativo(s)`,
          emittedAt: new Date().toLocaleString("pt-BR"),
          emittedBy: session?.user.name ?? "",
          header: ["Código", "Fornecedor", "CPF/CNPJ", "Contato", "Telefone", "E-mail", "Cidade/UF", "Categorias", "Situação", "Pedidos", "Total comprado", "A pagar"],
          rows: rows.map((r) => [r.code, r.tradeName && r.tradeName !== r.legalName ? `${r.tradeName} (${r.legalName})` : r.legalName, formatCnpjCpf(r.document), r.contactName ?? "", r.phone ?? "", r.email ?? "", [r.city, r.state].filter(Boolean).join("/"), (r.categories ?? []).join(", "), status(r), String(r.ordersCount), formatCurrency(r.purchasedTotal), formatCurrency(r.payableOpen)]),
          totalRow: ["Total", "", "", "", "", "", "", "", "", String(sum((r) => r.ordersCount)), formatCurrency(sum((r) => r.purchasedTotal)), formatCurrency(sum((r) => r.payableOpen))],
          rightAligned: [false, false, false, false, false, false, false, false, false, true, true, true],
        });
      }
    } catch {
      toast({ type: "error", title: "Não foi possível gerar o relatório. Tente novamente." });
    } finally {
      setExporting(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/suppliers", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ type: "error", title: data.error });
        return;
      }
      toast({
        type: "success",
        title: isEdit ? "Fornecedor atualizado!" : "Fornecedor cadastrado!",
      });
      setDrawerOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnDef<SupplierRow>[] = [
    {
      key: "code",
      header: "Código",
      render: (r) => <span className="font-mono font-semibold">{r.code}</span>,
    },
    {
      key: "legalName",
      header: "Fornecedor",
      sortable: true,
      sortValue: (r) => r.tradeName || r.legalName,
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.tradeName || r.legalName}
          </p>
          <p className="text-[11px] text-slate-500">{r.legalName}</p>
        </div>
      ),
    },
    {
      key: "document",
      header: "CPF / CNPJ",
      render: (r) => (
        <span className="font-mono">{formatCnpjCpf(r.document)}</span>
      ),
    },
    {
      key: "contact",
      header: "Contato",
      render: (r) => (
        <div className="text-[11px]">
          <p>{r.contactName || "—"}</p>
          <p className="text-slate-500">{r.phone || r.whatsapp || ""}</p>
        </div>
      ),
    },
    {
      key: "email",
      header: "E-mail",
      sortable: true,
      sortValue: (r) => r.email || "",
      render: (r) =>
        r.email ? (
          <a href={`mailto:${r.email}`} className="text-[12px] text-sky-700 hover:underline" onClick={(e) => e.stopPropagation()}>{r.email}</a>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: "cnae",
      header: "CNAE principal",
      render: (r) =>
        r.cnaeDescription ? (
          <p className="max-w-[240px] text-[11px] leading-snug text-slate-600" title={cnaeLabel(r.cnaeCode, r.cnaeDescription)}>
            <span className="font-mono text-[10px] text-slate-400">{formatCnae(r.cnaeCode)}</span> {r.cnaeDescription}
          </p>
        ) : (
          <span className="text-[11px] text-slate-400">Não informado</span>
        ),
    },
    {
      key: "categories",
      header: "Categorias secundárias",
      render: (r) =>
        (r.categories ?? []).length > 0 ? (
          <div className="flex max-w-[240px] flex-wrap gap-1">{r.categories.map((c) => <span key={c} className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] text-sky-800">{c}</span>)}</div>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
    {
      key: "paymentTerms",
      header: "Cond. Pagamento",
      render: (r) => r.paymentTerms || "—",
    },
    {
      key: "status",
      header: "Situação",
      render: (r) => (
        <Badge tone={r.status === "active" ? "success" : "neutral"}>
          {r.status === "active" ? "Ativo" : "Inativo"}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Ações",
      align: "right",
      hideable: false,
      render: (r) =>
        hasPermission("purchases.manage") ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              openDrawer({
                id: r.id,
                personType: r.personType,
                document: r.document ? maskDocument(r.document) : "",
                legalName: r.legalName,
                tradeName: r.tradeName ?? "",
                contactName: r.contactName ?? "",
                phone: r.phone ?? "",
                whatsapp: r.whatsapp ?? "",
                email: r.email ?? "",
                zipCode: r.zipCode ?? "",
                address: r.address ?? "",
                city: r.city ?? "",
                state: r.state ?? "",
                paymentTerms: r.paymentTerms ?? "",
                notes: r.notes ?? "",
                cnaeCode: r.cnaeCode ?? "",
                cnaeDescription: r.cnaeDescription ?? "",
                categories: r.categories ?? [],
              });
            }}
          >
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Fornecedores</h1>
          <p className="text-xs text-slate-500">
            Cadastro de distribuidores, fabricantes e condições comerciais
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" loading={exporting === "xls"} disabled={exporting !== null} onClick={() => void exportReport("xls")}>
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Relatório Excel
          </Button>
          <Button variant="outline" size="sm" loading={exporting === "pdf"} disabled={exporting !== null} onClick={() => void exportReport("pdf")}>
            <FileText className="h-3.5 w-3.5" />
            Relatório PDF
          </Button>
          {hasPermission("purchases.manage") && (
            <Button onClick={() => openDrawer(EMPTY_FORM)}>
              <Plus className="h-4 w-4" />
              Novo Fornecedor
            </Button>
          )}
        </div>
      </div>

      <DataTable
        data={categoryFilter ? items.filter((r) => (r.categories ?? []).includes(categoryFilter)) : items}
        columns={columns}
        rowKey={(r) => r.id}
        loading={loading}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar razão social, fantasia, CNPJ ou e-mail..."
              className="h-8 w-72 pl-8 text-xs"
            />
          </div>
          {allTags.length > 0 && (
            <Select aria-label="Filtrar por categoria" className="!h-8 !w-48 !text-xs" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">Todas as categorias</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
          {hasPermission("purchases.manage") && items.some((r) => !r.cnaeCode && (r.document ?? "").length === 14) && (
            <Button variant="outline" size="sm" loading={syncing} onClick={() => void syncCnae()} title="Busca o CNAE principal na Receita para os fornecedores PJ que ainda não têm">
              <RefreshCw className="h-3.5 w-3.5" />
              Preencher CNAE dos cadastrados
            </Button>
          )}
          </div>
        }
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={form.id ? "Editar Fornecedor" : "Novo Fornecedor"}
        footer={
          <>
            <Button variant="outline" onClick={() => setDrawerOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="supplier-form" loading={submitting}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="supplier-form" onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Tipo">
              <Select
                value={form.personType}
                onChange={(e) => setForm({ ...form, personType: e.target.value })}
              >
                <option value="PJ">PJ</option>
                <option value="PF">PF</option>
              </Select>
            </Field>
            <div className="col-span-2">
              <Field label="CNPJ / CPF" hint={form.personType === "PJ" && !form.id ? "Digite o CNPJ e os dados são preenchidos sozinhos." : undefined}>
                <div className="flex gap-2">
                  <Input
                    inputMode="numeric"
                    value={form.document}
                    placeholder={form.personType === "PJ" ? "00.000.000/0000-00" : "000.000.000-00"}
                    onChange={(e) => {
                      const masked = maskDocument(e.target.value);
                      setForm({ ...form, document: masked });
                      if (lookup.state !== "idle") setLookup({ state: "idle", message: "" });
                      if (form.personType === "PJ" && masked.replace(/\D/g, "").length === 14 && !form.id) {
                        void fetchCnpj(masked);
                      }
                    }}
                  />
                  {form.personType === "PJ" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={form.document.replace(/\D/g, "").length !== 14 || lookup.state === "loading"}
                      onClick={() => void fetchCnpj(form.document)}
                    >
                      {lookup.state === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                      Buscar
                    </Button>
                  )}
                </div>
              </Field>
            </div>
          </div>
          {lookup.state !== "idle" && (
            <p
              role="status"
              className={`flex items-start gap-1.5 rounded border px-2.5 py-2 text-xs ${
                lookup.state === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : lookup.state === "loading"
                    ? "border-slate-200 bg-slate-50 text-slate-600"
                    : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {lookup.state === "ok" ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" /> : lookup.state === "loading" ? <Loader2 className="mt-px h-3.5 w-3.5 shrink-0 animate-spin" /> : <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />}
              {lookup.message}
            </p>
          )}
          <Field label="Razão Social / Nome" required>
            <Input
              required
              value={form.legalName}
              onChange={(e) => setForm({ ...form, legalName: e.target.value })}
            />
          </Field>
          <Field label="Nome Fantasia">
            <Input
              value={form.tradeName}
              onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
            />
          </Field>
          <Field label="Categoria principal (CNAE)" hint={form.personType === "PJ" ? "Preenchida automaticamente pela consulta do CNPJ." : "Disponível apenas para pessoa jurídica."}>
            <div className="flex items-center gap-2">
              <div className="min-h-[34px] flex-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
                {form.cnaeDescription ? <><span className="font-mono text-[11px] text-slate-500">{formatCnae(form.cnaeCode)}</span> · {form.cnaeDescription}</> : <span className="text-slate-400">Ainda não preenchida</span>}
              </div>
              {form.personType === "PJ" && form.document.replace(/\D/g, "").length === 14 && (
                <Button type="button" variant="outline" size="sm" loading={cnaeBusy} onClick={() => void fetchCnae()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {form.cnaeDescription ? "Atualizar" : "Buscar"}
                </Button>
              )}
            </div>
          </Field>
          <Field label="Categorias secundárias" hint="Digite e pressione Enter. Ex.: logística, engenharia civil, projetos.">
            <div className="rounded border border-slate-200 bg-white p-1.5">
              {form.categories.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {form.categories.map((c) => (
                    <span key={c} className="inline-flex items-center gap-1 rounded-full bg-sky-50 py-0.5 pr-1 pl-2 text-[11px] text-sky-800">
                      {c}
                      <button type="button" aria-label={`Remover ${c}`} className="rounded-full p-0.5 hover:bg-sky-100" onClick={() => setForm((f) => ({ ...f, categories: f.categories.filter((x) => x !== c) }))}><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              <Input
                list="supplier-category-options"
                value={tagDraft}
                placeholder="Adicionar categoria..."
                className="h-8 border-0 text-xs shadow-none"
                onChange={(e) => { const v = e.target.value; if (v.includes(",") || v.includes(";")) addTags(v); else setTagDraft(v); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (tagDraft.trim()) addTags(tagDraft); } }}
                onBlur={() => { if (tagDraft.trim()) addTags(tagDraft); }}
              />
              <datalist id="supplier-category-options">
                {normalizeCategories([...allTags, ...SUGGESTED_CATEGORIES]).filter((o) => !form.categories.includes(o)).map((o) => <option key={o} value={o} />)}
              </datalist>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contato">
              <Input
                value={form.contactName}
                onChange={(e) =>
                  setForm({ ...form, contactName: e.target.value })
                }
              />
            </Field>
            <Field label="Condições de pagamento">
              <Input
                value={form.paymentTerms}
                onChange={(e) =>
                  setForm({ ...form, paymentTerms: e.target.value })
                }
                placeholder="Ex.: 28/56 dias"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Telefone">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <Field label="E-mail">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="CEP">
              <Input
                inputMode="numeric"
                value={form.zipCode}
                onChange={(e) => setForm({ ...form, zipCode: e.target.value })}
              />
            </Field>
            <div className="col-span-2">
              <Field label="Endereço">
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Rua, número, bairro"
                />
              </Field>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Field label="Cidade">
                <Input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </Field>
            </div>
            <Field label="UF">
              <Input
                maxLength={2}
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Observações">
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </Field>
        </form>
      </Drawer>
    </div>
  );
}
