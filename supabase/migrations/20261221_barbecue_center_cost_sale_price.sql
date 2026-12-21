-- ==============================================================================
-- BARBECUE CENTER — ADD COST PRICE, SALE PRICE, MIN STOCK, & CUSTOM ITEMS
-- Account: brbarbequecenter@gmail.com ONLY (0% impact on all other accounts)
--
-- HOW TO APPLY: Run in Supabase Dashboard -> SQL Editor.
-- Safe to re-run (idempotent).
-- ==============================================================================

ALTER TABLE public.barbecue_center_inventory
  ADD COLUMN IF NOT EXISTS cost_price numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sale_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS min_stock_kg numeric(12, 3) NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS is_custom boolean NOT NULL DEFAULT false;

-- Populate initial sale_price for the 16 default hardcoded items only where NULL
UPDATE public.barbecue_center_inventory AS inv
SET sale_price = v.rate
FROM (VALUES
  ('چکن تکہ بوٹی', 1200::numeric),
  ('چکن ملائی بوٹی', 1200::numeric),
  ('چکن ریشمی کباب', 1200::numeric),
  ('چکن گرین ریشمی کباب', 1200::numeric),
  ('سوجی کا حلوہ', 600::numeric),
  ('گلاب جامن', 600::numeric),
  ('جلیبی', 600::numeric),
  ('پوری پراٹھا', 800::numeric),
  ('چپاتی', 800::numeric),
  ('لائف تندور', 0::numeric),
  ('آلو کی بھجیا مکس', 600::numeric),
  ('چنا پوری', 1000::numeric),
  ('فل مشن', 1200::numeric),
  ('چکن و چائنیز رول', 1200::numeric),
  ('مشن لگ', 1200::numeric),
  ('مشن جماعتیں', 1200::numeric)
) AS v(item_name_urdu, rate)
WHERE inv.user_email = 'brbarbequecenter@gmail.com'
  AND inv.item_name_urdu = v.item_name_urdu
  AND inv.sale_price IS NULL;

-- Verify:
-- SELECT id, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom
-- FROM public.barbecue_center_inventory
-- WHERE user_email = 'brbarbequecenter@gmail.com'
-- ORDER BY is_custom ASC, id ASC;
