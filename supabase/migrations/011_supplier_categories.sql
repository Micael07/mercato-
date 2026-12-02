-- Migração 011: categorias de fornecedores (CNAE principal vindo da consulta do CNPJ + categorias secundárias manuais).
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS cnae_code varchar(10);
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS cnae_description varchar(250);
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS categories text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS suppliers_categories_idx ON public.suppliers USING gin (categories);
