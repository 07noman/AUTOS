-- ==============================================================================
-- BARBECUE CENTER (brbarbequecenter@gmail.com) — ISOLATED ADDITIVE SETUP
--
-- RULES:
-- 1. Does NOT modify global products, stock_movements, or any other user's data.
-- 2. Adds custom_bill_enabled (default 0) to app_settings.
--    Sets custom_bill_enabled = 1 ONLY for brbarbequecenter@gmail.com.
-- 3. Creates separate table barbecue_center_inventory with strict RLS.
--
-- HOW TO APPLY: Run in Supabase Dashboard -> SQL Editor.
-- Safe to re-run (idempotent).
-- ==============================================================================

-- 1. Add per-account flag to existing app_settings table (default 0 for ALL users)
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS custom_bill_enabled integer NOT NULL DEFAULT 0;

-- Ensure everyone else remains 0
UPDATE public.app_settings
  SET custom_bill_enabled = 0
  WHERE custom_bill_enabled IS NULL;

-- Enable custom_bill_enabled = 1 ONLY for brbarbequecenter@gmail.com
INSERT INTO public.app_settings (user_id, is_passcode_enabled, hidden_modules, custom_bill_enabled)
SELECT u.id, false, '{}', 1
FROM auth.users u
WHERE lower(u.email) = 'brbarbequecenter@gmail.com'
ON CONFLICT (user_id) DO UPDATE
  SET custom_bill_enabled = 1,
      updated_at = now();

-- 2. Create isolated inventory table ONLY for Barbecue Center
CREATE TABLE IF NOT EXISTS public.barbecue_center_inventory (
  id bigserial PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  item_name_urdu text NOT NULL,
  qty_kg numeric(12, 3) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT barbecue_center_inventory_email_item_unique UNIQUE (user_email, item_name_urdu)
);

CREATE INDEX IF NOT EXISTS idx_barbecue_center_inventory_email
  ON public.barbecue_center_inventory (user_email);

-- 3. Enable strict RLS — ONLY brbarbequecenter@gmail.com can access this table
ALTER TABLE public.barbecue_center_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "BBQ owner select inventory" ON public.barbecue_center_inventory;
DROP POLICY IF EXISTS "BBQ owner insert inventory" ON public.barbecue_center_inventory;
DROP POLICY IF EXISTS "BBQ owner update inventory" ON public.barbecue_center_inventory;
DROP POLICY IF EXISTS "BBQ owner delete inventory" ON public.barbecue_center_inventory;

CREATE POLICY "BBQ owner select inventory"
  ON public.barbecue_center_inventory
  FOR SELECT TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner insert inventory"
  ON public.barbecue_center_inventory
  FOR INSERT TO authenticated
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner update inventory"
  ON public.barbecue_center_inventory
  FOR UPDATE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  )
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner delete inventory"
  ON public.barbecue_center_inventory
  FOR DELETE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

-- 4. Seed the exact 16 hardcoded Urdu items at 0 KG for brbarbequecenter@gmail.com
INSERT INTO public.barbecue_center_inventory (user_email, item_name_urdu, qty_kg)
VALUES
  ('brbarbequecenter@gmail.com', 'چکن تکہ بوٹی', 0),
  ('brbarbequecenter@gmail.com', 'چکن ملائی بوٹی', 0),
  ('brbarbequecenter@gmail.com', 'چکن ریشمی کباب', 0),
  ('brbarbequecenter@gmail.com', 'چکن گرین ریشمی کباب', 0),
  ('brbarbequecenter@gmail.com', 'سوجی کا حلوہ', 0),
  ('brbarbequecenter@gmail.com', 'گلاب جامن', 0),
  ('brbarbequecenter@gmail.com', 'جلیبی', 0),
  ('brbarbequecenter@gmail.com', 'پوری پراٹھا', 0),
  ('brbarbequecenter@gmail.com', 'چپاتی', 0),
  ('brbarbequecenter@gmail.com', 'لائف تندور', 0),
  ('brbarbequecenter@gmail.com', 'آلو کی بھجیا مکس', 0),
  ('brbarbequecenter@gmail.com', 'چنا پوری', 0),
  ('brbarbequecenter@gmail.com', 'فل مشن', 0),
  ('brbarbequecenter@gmail.com', 'چکن و چائنیز رول', 0),
  ('brbarbequecenter@gmail.com', 'مشن لگ', 0),
  ('brbarbequecenter@gmail.com', 'مشن جماعتیں', 0)
ON CONFLICT (user_email, item_name_urdu) DO NOTHING;

-- Verify:
-- SELECT user_id, custom_bill_enabled FROM public.app_settings;
-- SELECT id, user_email, item_name_urdu, qty_kg, updated_at FROM public.barbecue_center_inventory WHERE user_email = 'brbarbequecenter@gmail.com' ORDER BY id;
