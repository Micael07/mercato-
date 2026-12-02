// Categorias de fornecedores: CNAE principal (automático, via CNPJ) e categorias secundárias (manuais).

export const SUGGESTED_CATEGORIES = [
  "Logística", "Transporte", "Engenharia civil", "Engenharia ambiental", "Projetos", "Materiais de construção",
  "Serviços gerais", "Tecnologia", "Alimentos", "Bebidas", "Limpeza", "Embalagens", "Manutenção", "Consultoria",
];

export const MAX_CATEGORIES = 15;
export const MAX_CATEGORY_LENGTH = 40;

/** Limpa, remove duplicadas (sem diferenciar maiúsculas/acentos) e limita a lista. */
export function normalizeCategories(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,;\n]/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const label = String(item ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_CATEGORY_LENGTH);
    if (!label) continue;
    const key = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= MAX_CATEGORIES) break;
  }
  return out;
}

/** 4711302 → 4711-3/02 */
export function formatCnae(code: string | null | undefined): string {
  const d = String(code ?? "").replace(/\D/g, "");
  return d.length === 7 ? `${d.slice(0, 4)}-${d[4]}/${d.slice(5)}` : d;
}

export function cnaeLabel(code: string | null | undefined, description: string | null | undefined): string {
  const c = formatCnae(code);
  const d = String(description ?? "").trim();
  return [c, d].filter(Boolean).join(" · ");
}
