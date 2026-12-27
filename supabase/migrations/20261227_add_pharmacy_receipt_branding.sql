-- Additive, backward-compatible migration for Pharmacy Receipt Branding.
-- Safe to run multiple times (IF NOT EXISTS).
-- Does NOT affect any other module or table.

ALTER TABLE public.pharmacy_settings
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS provider_details TEXT DEFAULT 'Powered by GENX Cloud POS';
