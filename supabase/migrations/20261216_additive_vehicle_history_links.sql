-- ==============================================================================
-- ADDITIVE MIGRATION: Safe vehicle_id & vehicle columns for Vehicle History
-- STRICT LIVE SAFETY: No tables/columns dropped, renamed, or truncated.
-- ==============================================================================

ALTER TABLE IF EXISTS pos_orders
  ADD COLUMN IF NOT EXISTS vehicle_id TEXT;

ALTER TABLE IF EXISTS pos_orders
  ADD COLUMN IF NOT EXISTS vehicle_plate_number TEXT;

ALTER TABLE IF EXISTS pos_orders
  ADD COLUMN IF NOT EXISTS vehicle_make_model TEXT;

ALTER TABLE IF EXISTS pos_orders
  ADD COLUMN IF NOT EXISTS vehicle_mileage TEXT;

ALTER TABLE IF EXISTS auto_care_invoices
  ADD COLUMN IF NOT EXISTS vehicle_id TEXT;

ALTER TABLE IF EXISTS auto_care_invoices
  ADD COLUMN IF NOT EXISTS vehicle_plate_number TEXT;

CREATE INDEX IF NOT EXISTS idx_pos_orders_vehicle_id
  ON pos_orders (tenant_id, vehicle_id);

CREATE INDEX IF NOT EXISTS idx_pos_orders_created_desc
  ON pos_orders (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_invoices_vehicle_id
  ON auto_care_invoices (tenant_id, vehicle_id);
