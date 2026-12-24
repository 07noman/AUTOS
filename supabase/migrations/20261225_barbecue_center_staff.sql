-- ==============================================================================
-- BARBECUE CENTER STAFF MODULE (brbarbequecenter@gmail.com) — ISOLATED SETUP
--
-- RULES:
-- 1. Does NOT modify any global table or any other user's data.
-- 2. Strict CHECK + RLS locks ALL 3 tables ONLY to brbarbequecenter@gmail.com.
-- 3. No CNIC column, no Photo column.
-- 4. Safe to re-run (idempotent).
-- ==============================================================================

-- 1. Staff Directory
CREATE TABLE IF NOT EXISTS public.barbecue_center_staff (
  id text PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  full_name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'Waiter',
  department text NOT NULL DEFAULT 'Service',
  shift text NOT NULL DEFAULT 'Full Day',
  duty_start text NOT NULL DEFAULT '09:00',
  duty_end text NOT NULL DEFAULT '21:00',
  joining_date text NOT NULL DEFAULT '',
  salary_type text NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily')),
  monthly_salary numeric(12, 2) NOT NULL DEFAULT 0,
  daily_wage numeric(12, 2) NOT NULL DEFAULT 0,
  advance_taken numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'On Leave')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bbq_staff_email ON public.barbecue_center_staff (user_email);

ALTER TABLE public.barbecue_center_staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "BBQ owner select staff" ON public.barbecue_center_staff;
DROP POLICY IF EXISTS "BBQ owner insert staff" ON public.barbecue_center_staff;
DROP POLICY IF EXISTS "BBQ owner update staff" ON public.barbecue_center_staff;
DROP POLICY IF EXISTS "BBQ owner delete staff" ON public.barbecue_center_staff;

CREATE POLICY "BBQ owner select staff" ON public.barbecue_center_staff FOR SELECT TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner insert staff" ON public.barbecue_center_staff FOR INSERT TO authenticated
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner update staff" ON public.barbecue_center_staff FOR UPDATE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com')
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner delete staff" ON public.barbecue_center_staff FOR DELETE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');

-- 2. Daily Attendance
CREATE TABLE IF NOT EXISTS public.barbecue_center_attendance (
  id text PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  staff_id text NOT NULL REFERENCES public.barbecue_center_staff(id) ON DELETE CASCADE,
  attendance_date text NOT NULL,
  status text NOT NULL CHECK (status IN ('Present', 'Absent', 'Half Day', 'Leave')),
  check_in text NOT NULL DEFAULT '',
  check_out text NOT NULL DEFAULT '',
  overtime_hours numeric(6, 2) NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bbq_attendance_unique UNIQUE (user_email, staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_bbq_att_email_date ON public.barbecue_center_attendance (user_email, attendance_date);

ALTER TABLE public.barbecue_center_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "BBQ owner select attendance" ON public.barbecue_center_attendance;
DROP POLICY IF EXISTS "BBQ owner insert attendance" ON public.barbecue_center_attendance;
DROP POLICY IF EXISTS "BBQ owner update attendance" ON public.barbecue_center_attendance;
DROP POLICY IF EXISTS "BBQ owner delete attendance" ON public.barbecue_center_attendance;

CREATE POLICY "BBQ owner select attendance" ON public.barbecue_center_attendance FOR SELECT TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner insert attendance" ON public.barbecue_center_attendance FOR INSERT TO authenticated
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner update attendance" ON public.barbecue_center_attendance FOR UPDATE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com')
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner delete attendance" ON public.barbecue_center_attendance FOR DELETE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');

-- 3. Salary Payments
CREATE TABLE IF NOT EXISTS public.barbecue_center_salary_payments (
  id text PRIMARY KEY,
  user_email text NOT NULL CHECK (lower(user_email) = 'brbarbequecenter@gmail.com'),
  staff_id text NOT NULL REFERENCES public.barbecue_center_staff(id) ON DELETE CASCADE,
  staff_name text NOT NULL,
  role text NOT NULL DEFAULT '',
  month text NOT NULL,
  base_salary numeric(12, 2) NOT NULL DEFAULT 0,
  present_days numeric(6, 2) NOT NULL DEFAULT 0,
  absent_days numeric(6, 2) NOT NULL DEFAULT 0,
  half_days numeric(6, 2) NOT NULL DEFAULT 0,
  leave_days numeric(6, 2) NOT NULL DEFAULT 0,
  absent_deduction numeric(12, 2) NOT NULL DEFAULT 0,
  advance_deduction numeric(12, 2) NOT NULL DEFAULT 0,
  overtime_amount numeric(12, 2) NOT NULL DEFAULT 0,
  net_paid numeric(12, 2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'Cash',
  paid_date text NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bbq_salary_email_month ON public.barbecue_center_salary_payments (user_email, month);

ALTER TABLE public.barbecue_center_salary_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "BBQ owner select salary" ON public.barbecue_center_salary_payments;
DROP POLICY IF EXISTS "BBQ owner insert salary" ON public.barbecue_center_salary_payments;
DROP POLICY IF EXISTS "BBQ owner update salary" ON public.barbecue_center_salary_payments;
DROP POLICY IF EXISTS "BBQ owner delete salary" ON public.barbecue_center_salary_payments;

CREATE POLICY "BBQ owner select salary" ON public.barbecue_center_salary_payments FOR SELECT TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner insert salary" ON public.barbecue_center_salary_payments FOR INSERT TO authenticated
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner update salary" ON public.barbecue_center_salary_payments FOR UPDATE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com')
  WITH CHECK (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
CREATE POLICY "BBQ owner delete salary" ON public.barbecue_center_salary_payments FOR DELETE TO authenticated
  USING (lower(user_email) = 'brbarbequecenter@gmail.com' AND lower(coalesce(auth.jwt() ->> 'email', '')) = 'brbarbequecenter@gmail.com');
