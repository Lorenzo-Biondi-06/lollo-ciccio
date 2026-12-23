-- Add configurable presale commission tiers to global Lollo & Ciccio app_settings.
-- Empty array [] preserves the historical flat presale_commission behavior.
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS presale_tiers jsonb NOT NULL DEFAULT '[]'::jsonb;
