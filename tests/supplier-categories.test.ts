import { describe, expect, it } from "vitest";
import { cnaeLabel, formatCnae, normalizeCategories } from "@/lib/supplier-categories";
import { normalizeBrasilApi, normalizeCnpjWs } from "@/lib/cnpj";

describe("categorias de fornecedores", () => {
  it("normaliza, remove duplicadas sem diferenciar acento/maiúscula e limita", () => {
    expect(normalizeCategories(["  Logística ", "logistica", "Engenharia  civil", "", "Projetos"])).toEqual(["Logística", "Engenharia civil", "Projetos"]);
    expect(normalizeCategories("a, b; A\nc")).toEqual(["a", "b", "c"]);
    expect(normalizeCategories(undefined)).toEqual([]);
    expect(normalizeCategories(Array.from({ length: 30 }, (_, i) => `c${i}`))).toHaveLength(15);
    expect(normalizeCategories(["x".repeat(80)])[0]).toHaveLength(40);
  });
  it("formata CNAE", () => {
    expect(formatCnae("4711302")).toBe("4711-3/02");
    expect(cnaeLabel("4711302", "Comércio varejista")).toBe("4711-3/02 · Comércio varejista");
    expect(cnaeLabel(null, null)).toBe("");
  });
  it("extrai CNAE principal da BrasilAPI e da CNPJ.ws", () => {
    const a = normalizeBrasilApi("11222333000181", { razao_social: "X", cnae_fiscal: 4930201, cnae_fiscal_descricao: "Transporte rodoviário" });
    expect(a.cnaeCode).toBe("4930201");
    expect(a.cnaeDescription).toBe("Transporte rodoviário");
    expect(normalizeBrasilApi("11222333000181", { razao_social: "X" }).cnaeCode).toBe("");
    const b = normalizeCnpjWs("11222333000181", { razao_social: "X", estabelecimento: { atividade_principal: { subclasse: "4930-2/01", descricao: "Transporte" } } });
    expect(b.cnaeCode).toBe("4930201");
  });
});
