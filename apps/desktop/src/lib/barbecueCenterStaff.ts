/**
 * Isolated Staff, Attendance & Salary Repository — ONLY for brbarbequecenter@gmail.com
 *
 * STRICT RULES:
 * - Refuses to read or write for any email other than brbarbequecenter@gmail.com.
 * - Uses dedicated Supabase tables (barbecue_center_staff, barbecue_center_attendance,
 *   barbecue_center_salary_payments) with seamless localStorage fallback so it works
 *   immediately even if the optional SQL migration has not yet been applied.
 * - NO CNIC field, NO Photo Upload field.
 */

import { supabase, isSupabaseConfigured } from './supabase';
import { BARBECUE_CENTER_EMAIL } from '@/config/barbecueItems';

export type StaffRole =
  | 'Manager'
  | 'Cashier'
  | 'Waiter'
  | 'Chef'
  | 'BBQ Chef'
  | 'Helper'
  | 'Rider'
  | 'Cleaner'
  | 'Tandoor Chef'
  | 'Other';

export type StaffDepartment = 'Kitchen' | 'Counter' | 'Service' | 'Delivery';
export type StaffShift = 'Morning' | 'Evening' | 'Night' | 'Full Day';
export type StaffStatus = 'Active' | 'Inactive' | 'On Leave';
export type AttendanceStatus = 'Present' | 'Absent' | 'Half Day' | 'Leave';
export type SalaryType = 'monthly' | 'daily';

export const STAFF_ROLES: readonly StaffRole[] = [
  'Manager',
  'Cashier',
  'Waiter',
  'Chef',
  'BBQ Chef',
  'Tandoor Chef',
  'Helper',
  'Rider',
  'Cleaner',
  'Other',
] as const;

export const STAFF_DEPARTMENTS: readonly StaffDepartment[] = [
  'Kitchen',
  'Counter',
  'Service',
  'Delivery',
] as const;

export const STAFF_SHIFTS: readonly StaffShift[] = [
  'Morning',
  'Evening',
  'Night',
  'Full Day',
] as const;

export const STAFF_STATUSES: readonly StaffStatus[] = [
  'Active',
  'Inactive',
  'On Leave',
] as const;

export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  'Present',
  'Absent',
  'Half Day',
  'Leave',
] as const;

export interface BbqStaffMember {
  id: string;
  user_email: string;
  full_name: string;
  phone: string;
  address: string;
  role: string;
  department: StaffDepartment;
  shift: StaffShift;
  duty_start: string;
  duty_end: string;
  joining_date: string;
  salary_type: SalaryType;
  monthly_salary: number;
  daily_wage: number;
  advance_taken: number;
  status: StaffStatus;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface BbqAttendanceRecord {
  id: string;
  user_email: string;
  staff_id: string;
  attendance_date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  check_in: string;
  check_out: string;
  overtime_hours: number;
  notes: string;
  updated_at: string;
}

export interface BbqSalaryPayment {
  id: string;
  user_email: string;
  staff_id: string;
  staff_name: string;
  role: string;
  month: string; // YYYY-MM
  base_salary: number;
  present_days: number;
  absent_days: number;
  half_days: number;
  leave_days: number;
  absent_deduction: number;
  advance_deduction: number;
  overtime_amount: number;
  net_paid: number;
  payment_method: string;
  paid_date: string; // YYYY-MM-DD
  notes: string;
  created_at: string;
}

const STORAGE_STAFF_KEY = 'genx:bbq_staff_v1';
const STORAGE_ATT_KEY = 'genx:bbq_attendance_v1';
const STORAGE_SAL_KEY = 'genx:bbq_salary_v1';

function isAuthorized(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function readLocal<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function isTableMissing(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table')
  );
}

// ── Staff CRUD ────────────────────────────────────────────────────────────────

export async function listBbqStaff(email: string | null | undefined): Promise<BbqStaffMember[]> {
  if (!isAuthorized(email)) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('barbecue_center_staff')
        .select('*')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const rows = data as BbqStaffMember[];
        writeLocal(STORAGE_STAFF_KEY, rows);
        return rows;
      }
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-staff] Supabase list warning:', error.message);
      }
    } catch {
      // fall back to local
    }
  }

  return readLocal<BbqStaffMember>(STORAGE_STAFF_KEY).filter(
    (s) => s.user_email === BARBECUE_CENTER_EMAIL
  );
}

export async function saveBbqStaff(
  email: string | null | undefined,
  input: Omit<BbqStaffMember, 'id' | 'user_email' | 'created_at' | 'updated_at'> & { id?: string }
): Promise<BbqStaffMember> {
  if (!isAuthorized(email)) {
    throw new Error('Unauthorized account for Barbecue Center staff module.');
  }

  const now = new Date().toISOString();
  const existingLocal = readLocal<BbqStaffMember>(STORAGE_STAFF_KEY);
  const existing = input.id ? existingLocal.find((s) => s.id === input.id) : undefined;

  const record: BbqStaffMember = {
    id: input.id || makeId('staff'),
    user_email: BARBECUE_CENTER_EMAIL,
    full_name: input.full_name.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    role: input.role.trim() || 'Waiter',
    department: input.department,
    shift: input.shift,
    duty_start: input.duty_start || '09:00',
    duty_end: input.duty_end || '21:00',
    joining_date: input.joining_date || new Date().toISOString().slice(0, 10),
    salary_type: input.salary_type === 'daily' ? 'daily' : 'monthly',
    monthly_salary: Number(input.monthly_salary) || 0,
    daily_wage: Number(input.daily_wage) || 0,
    advance_taken: Number(input.advance_taken) || 0,
    status: input.status,
    notes: input.notes.trim(),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  // Update local cache immediately
  const nextLocal = existing
    ? existingLocal.map((s) => (s.id === record.id ? record : s))
    : [record, ...existingLocal];
  writeLocal(STORAGE_STAFF_KEY, nextLocal);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_staff')
        .upsert(record, { onConflict: 'id' });
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-staff] Supabase upsert warning:', error.message);
      }
    } catch {
      // keep local copy
    }
  }

  return record;
}

export async function deleteBbqStaff(
  email: string | null | undefined,
  staffId: string
): Promise<void> {
  if (!isAuthorized(email)) return;

  const nextLocal = readLocal<BbqStaffMember>(STORAGE_STAFF_KEY).filter((s) => s.id !== staffId);
  writeLocal(STORAGE_STAFF_KEY, nextLocal);

  const nextAtt = readLocal<BbqAttendanceRecord>(STORAGE_ATT_KEY).filter(
    (a) => a.staff_id !== staffId
  );
  writeLocal(STORAGE_ATT_KEY, nextAtt);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_staff')
        .delete()
        .eq('id', staffId)
        .eq('user_email', BARBECUE_CENTER_EMAIL);
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-staff] Supabase delete warning:', error.message);
      }
    } catch {
      // local already cleaned
    }
  }
}

// ── Attendance CRUD ───────────────────────────────────────────────────────────

export async function listBbqAttendance(
  email: string | null | undefined
): Promise<BbqAttendanceRecord[]> {
  if (!isAuthorized(email)) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('barbecue_center_attendance')
        .select('*')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .order('attendance_date', { ascending: false });

      if (!error && data) {
        const rows = data as BbqAttendanceRecord[];
        writeLocal(STORAGE_ATT_KEY, rows);
        return rows;
      }
    } catch {
      // fallback
    }
  }

  return readLocal<BbqAttendanceRecord>(STORAGE_ATT_KEY).filter(
    (a) => a.user_email === BARBECUE_CENTER_EMAIL
  );
}

export async function upsertBbqAttendance(
  email: string | null | undefined,
  input: Omit<BbqAttendanceRecord, 'id' | 'user_email' | 'updated_at'>
): Promise<BbqAttendanceRecord> {
  if (!isAuthorized(email)) {
    throw new Error('Unauthorized account for Barbecue Center attendance.');
  }

  const now = new Date().toISOString();
  const list = readLocal<BbqAttendanceRecord>(STORAGE_ATT_KEY);
  const existing = list.find(
    (a) => a.staff_id === input.staff_id && a.attendance_date === input.attendance_date
  );

  const record: BbqAttendanceRecord = {
    id: existing?.id || makeId('att'),
    user_email: BARBECUE_CENTER_EMAIL,
    staff_id: input.staff_id,
    attendance_date: input.attendance_date,
    status: input.status,
    check_in: input.check_in || '',
    check_out: input.check_out || '',
    overtime_hours: Number(input.overtime_hours) || 0,
    notes: input.notes || '',
    updated_at: now,
  };

  const next = existing
    ? list.map((a) => (a.id === record.id ? record : a))
    : [record, ...list];
  writeLocal(STORAGE_ATT_KEY, next);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_attendance')
        .upsert(record, { onConflict: 'user_email,staff_id,attendance_date' });
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-staff] Supabase attendance upsert warning:', error.message);
      }
    } catch {
      // fallback saved locally
    }
  }

  return record;
}

// ── Salary Payments CRUD ──────────────────────────────────────────────────────

export async function listBbqSalaryPayments(
  email: string | null | undefined
): Promise<BbqSalaryPayment[]> {
  if (!isAuthorized(email)) return [];

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('barbecue_center_salary_payments')
        .select('*')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const rows = data as BbqSalaryPayment[];
        writeLocal(STORAGE_SAL_KEY, rows);
        return rows;
      }
    } catch {
      // fallback
    }
  }

  return readLocal<BbqSalaryPayment>(STORAGE_SAL_KEY).filter(
    (p) => p.user_email === BARBECUE_CENTER_EMAIL
  );
}

export async function recordBbqSalaryPayment(
  email: string | null | undefined,
  input: Omit<BbqSalaryPayment, 'id' | 'user_email' | 'created_at'>,
  resetAdvance = true
): Promise<BbqSalaryPayment> {
  if (!isAuthorized(email)) {
    throw new Error('Unauthorized account for Barbecue Center salary payment.');
  }

  const record: BbqSalaryPayment = {
    ...input,
    id: makeId('sal'),
    user_email: BARBECUE_CENTER_EMAIL,
    created_at: new Date().toISOString(),
  };

  const list = readLocal<BbqSalaryPayment>(STORAGE_SAL_KEY);
  writeLocal(STORAGE_SAL_KEY, [record, ...list]);

  // Reduce staff's outstanding advance_taken if advance was deducted
  if (resetAdvance && input.advance_deduction > 0) {
    const staffList = readLocal<BbqStaffMember>(STORAGE_STAFF_KEY);
    const target = staffList.find((s) => s.id === input.staff_id);
    if (target) {
      const remaining = Math.max(0, Number(target.advance_taken || 0) - Number(input.advance_deduction || 0));
      await saveBbqStaff(email, { ...target, advance_taken: remaining });
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase
        .from('barbecue_center_salary_payments')
        .insert(record);
      if (error && !isTableMissing(error)) {
        console.warn('[bbq-staff] Supabase salary insert warning:', error.message);
      }
    } catch {
      // local saved
    }
  }

  return record;
}
