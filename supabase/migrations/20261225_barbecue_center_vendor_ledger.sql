-- ==============================================================================
-- BARBECUE CENTER VENDOR PAYMENTS LEDGER (brbarbequecenter@gmail.com)
--
-- RULES:
-- 1. Does NOT modify any global table or any other user's data.
-- 2. Strict CHECK + RLS locks BOTH tables ONLY to brbarbequecenter@gmail.com.
-- 3. Safe to re-run (idempotent).
-- ==============================================================================

-- 1. Vendors / Parties Directory
CREATE TABLE IF NOT EXISTS public.barbecue_center_vendors (
  id text PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Grocery',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bbq_vendors_email
  ON public.barbecue_center_vendors (user_email);

ALTER TABLE public.barbecue_center_vendors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "BBQ owner select vendors" ON public.barbecue_center_vendors;
DROP POLICY IF EXISTS "BBQ owner insert vendors" ON public.barbecue_center_vendors;
DROP POLICY IF EXISTS "BBQ owner update vendors" ON public.barbecue_center_vendors;
DROP POLICY IF EXISTS "BBQ owner delete vendors" ON public.barbecue_center_vendors;

CREATE POLICY "BBQ owner select vendors" ON public.barbecue_center_vendors
  FOR SELECT TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner insert vendors" ON public.barbecue_center_vendors
  FOR INSERT TO authenticated
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner update vendors" ON public.barbecue_center_vendors
  FOR UPDATE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  )
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner delete vendors" ON public.barbecue_center_vendors
  FOR DELETE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

-- 2. Vendor Ledger Entries (Purchase = Debit / Payment = Credit)
CREATE TABLE IF NOT EXISTS public.barbecue_center_vendor_ledger_entries (
  id text PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  vendor_id text NOT NULL REFERENCES public.barbecue_center_vendors(id) ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('purchase', 'payment')),
  entry_date text NOT NULL,
  item_name text NOT NULL DEFAULT '',
  quantity numeric(12, 3) NOT NULL DEFAULT 0,
  rate numeric(12, 2) NOT NULL DEFAULT 0,
  amount numeric(12, 2) NOT NULL DEFAULT 0,
  invoice_no text NOT NULL DEFAULT '',
  payment_method text NOT NULL DEFAULT '',
  reference_no text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bbq_vendor_ledger_vendor_date
  ON public.barbecue_center_vendor_ledger_entries (user_email, vendor_id, entry_date);

ALTER TABLE public.barbecue_center_vendor_ledger_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "BBQ owner select vendor ledger" ON public.barbecue_center_vendor_ledger_entries;
DROP POLICY IF EXISTS "BBQ owner insert vendor ledger" ON public.barbecue_center_vendor_ledger_entries;
DROP POLICY IF EXISTS "BBQ owner update vendor ledger" ON public.barbecue_center_vendor_ledger_entries;
DROP POLICY IF EXISTS "BBQ owner delete vendor ledger" ON public.barbecue_center_vendor_ledger_entries;

CREATE POLICY "BBQ owner select vendor ledger" ON public.barbecue_center_vendor_ledger_entries
  FOR SELECT TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner insert vendor ledger" ON public.barbecue_center_vendor_ledger_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner update vendor ledger" ON public.barbecue_center_vendor_ledger_entries
  FOR UPDATE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  )
  WITH CHECK (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );

CREATE POLICY "BBQ owner delete vendor ledger" ON public.barbecue_center_vendor_ledger_entries
  FOR DELETE TO authenticated
  USING (
    lower(user_email) = 'brbarbequecenter@gmail.com'
    AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com'
  );
