-- Migração 012: foto do produto (imagem reduzida guardada no banco, servida pela API autenticada).
CREATE TABLE IF NOT EXISTS public.product_images (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  mime_type varchar(40) NOT NULL,
  data bytea NOT NULL,
  size_bytes integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_images_company_idx ON public.product_images (company_id);
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_updated_at timestamptz;
