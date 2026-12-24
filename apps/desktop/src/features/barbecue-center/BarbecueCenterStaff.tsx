/**
 * BarbecueCenterStaff — Complete Staff Management Module
 * STRICTLY ISOLATED for brbarbequecenter@gmail.com ONLY.
 *
 * Features:
 * 1. Staff List & Add/Edit/Delete/View Profile (NO CNIC, NO Photo Upload)
 * 2. Daily Attendance & Duty (Present/Absent/Half Day/Leave, Check-In/Out, Monthly summary)
 * 3. Salary & Payment (Monthly/Daily calculation, Advance/Absent deductions, Overtime,
 *    Pay Salary, Salary Slip Print A5 / Small 80mm, Payment History)
 * 4. Reports (All Staff, Attendance, Salary, Performance/Duty) + Export CSV/Excel & Print/PDF
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Edit2,
  Trash2,
  Eye,
  CalendarCheck,
  Wallet,
  BarChart3,
  Printer,
  Download,
  X,
  CheckCircle2,
  Clock,
  Phone,
  MapPin,
  ArrowLeft,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { BARBECUE_CENTER_META } from '@/config/barbecueItems';
import {
  ATTENDANCE_STATUSES,
  STAFF_DEPARTMENTS,
  STAFF_ROLES,
  STAFF_SHIFTS,
  STAFF_STATUSES,
  deleteBbqStaff,
  listBbqAttendance,
  listBbqSalaryPayments,
  listBbqStaff,
  recordBbqSalaryPayment,
  saveBbqStaff,
  upsertBbqAttendance,
  type AttendanceStatus,
  type BbqAttendanceRecord,
  type BbqSalaryPayment,
  type BbqStaffMember,
  type SalaryType,
  type StaffDepartment,
  type StaffShift,
  type StaffStatus,
} from '@/lib/barbecueCenterStaff';

type StaffTab = 'list' | 'attendance' | 'salary' | 'reports';
type ReportType = 'all_staff' | 'attendance' | 'salary' | 'performance';

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function currentMonthIso(): string {
  return todayIso().slice(0, 7);
}

function fmtRs(val: number): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 'Rs 0';
  return `Rs ${Math.round(n).toLocaleString('en-PK')}`;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csvRows = [
    headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
    ...rows.map((r) =>
      r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
    ),
  ];
  // UTF-8 BOM so Excel opens Urdu/symbols cleanly
  const blob = new Blob(['\uFEFF' + csvRows.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function printHtmlPopup(html: string) {
  const win = window.open('', '_blank', 'width=860,height=920');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // ignore
      }
    }, 300);
    return;
  }
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 400);
}

function printSalarySlip(payment: BbqSalaryPayment, format: 'A5' | '80mm') {
  const isThermal = format === '80mm';
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Salary Slip - ${escapeHtml(payment.staff_name)}</title>
  <style>
    @page { size: ${isThermal ? '80mm auto' : 'A5 portrait'}; margin: ${isThermal ? '3mm' : '8mm'}; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
    .slip { max-width: ${isThermal ? '74mm' : '132mm'}; margin: 0 auto; border: 2px solid #c00000; padding: ${isThermal ? '8px' : '16px'}; }
    .hdr { text-align: center; border-bottom: 2px solid #c00000; padding-bottom: 8px; margin-bottom: 10px; }
    .hdr h1 { margin: 0; color: #c00000; font-size: ${isThermal ? '16px' : '22px'}; }
    .hdr p { margin: 2px 0 0; font-size: ${isThermal ? '10px' : '12px'}; color: #444; }
    .row { display: flex; justify-content: space-between; font-size: ${isThermal ? '11px' : '13px'}; padding: 4px 0; border-bottom: 1px dashed #ddd; }
    .row strong { color: #111; }
    .net { display: flex; justify-content: space-between; margin-top: 8px; padding: 8px; background: #fff5f5; border: 1.5px solid #c00000; font-size: ${isThermal ? '13px' : '16px'}; font-weight: bold; color: #c00000; }
    .sigs { display: flex; justify-content: space-between; margin-top: 28px; font-size: ${isThermal ? '10px' : '11px'}; }
    .sig-line { width: 42%; border-top: 1px solid #333; text-align: center; padding-top: 4px; }
  </style>
</head>
<body>
  <div class="slip">
    <div class="hdr">
      <h1>${escapeHtml(BARBECUE_CENTER_META.businessNameTop)} ${escapeHtml(BARBECUE_CENTER_META.businessNameSub)}</h1>
      <p>STAFF SALARY SLIP — ${escapeHtml(payment.month)}</p>
      <p>${escapeHtml(BARBECUE_CENTER_META.contactNo)}</p>
    </div>
    <div class="row"><span>Staff Name:</span><strong>${escapeHtml(payment.staff_name)}</strong></div>
    <div class="row"><span>Role:</span><strong>${escapeHtml(payment.role)}</strong></div>
    <div class="row"><span>Payment Date:</span><strong>${escapeHtml(payment.paid_date)}</strong></div>
    <div class="row"><span>Method:</span><strong>${escapeHtml(payment.payment_method)}</strong></div>
    <div class="row"><span>Attendance (P / A / H / L):</span><strong>${payment.present_days} / ${payment.absent_days} / ${payment.half_days} / ${payment.leave_days}</strong></div>
    <div class="row"><span>Base Salary / Wage:</span><strong>${fmtRs(payment.base_salary)}</strong></div>
    <div class="row"><span>Overtime (+):</span><strong>${fmtRs(payment.overtime_amount)}</strong></div>
    <div class="row"><span>Absent Deduction (-):</span><strong>${fmtRs(payment.absent_deduction)}</strong></div>
    <div class="row"><span>Advance Deduction (-):</span><strong>${fmtRs(payment.advance_deduction)}</strong></div>
    <div class="net"><span>Net Paid</span><span>${fmtRs(payment.net_paid)}</span></div>
    ${payment.notes ? `<p style="font-size:11px;color:#555;margin-top:8px;">Note: ${escapeHtml(payment.notes)}</p>` : ''}
    <div class="sigs">
      <div class="sig-line">Authorized Signature</div>
      <div class="sig-line">Staff Signature</div>
    </div>
  </div>
</body>
</html>`;
  printHtmlPopup(html);
}

interface StaffFormState {
  id?: string;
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
  monthly_salary: string;
  daily_wage: string;
  advance_taken: string;
  status: StaffStatus;
  notes: string;
}

const EMPTY_FORM: StaffFormState = {
  full_name: '',
  phone: '',
  address: '',
  role: 'BBQ Chef',
  department: 'Kitchen',
  shift: 'Full Day',
  duty_start: '12:00',
  duty_end: '23:00',
  joining_date: todayIso(),
  salary_type: 'monthly',
  monthly_salary: '',
  daily_wage: '',
  advance_taken: '0',
  status: 'Active',
  notes: '',
};

export function BarbecueCenterStaff() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const email = user?.email ?? '';

  const [tab, setTab] = useState<StaffTab>('list');
  const [staff, setStaff] = useState<BbqStaffMember[]>([]);
  const [attendance, setAttendance] = useState<BbqAttendanceRecord[]>([]);
  const [payments, setPayments] = useState<BbqSalaryPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Filters (Staff List)
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('All');
  const [filterShift, setFilterShift] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [form, setForm] = useState<StaffFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);
  const [viewMember, setViewMember] = useState<BbqStaffMember | null>(null);

  // Attendance state
  const [attDate, setAttDate] = useState(todayIso());
  const [attMonth, setAttMonth] = useState(currentMonthIso());

  // Salary state
  const [salaryMonth, setSalaryMonth] = useState(currentMonthIso());
  const [payModalMember, setPayModalMember] = useState<BbqStaffMember | null>(null);
  const [payForm, setPayForm] = useState({
    absentDeduction: 0,
    advanceDeduction: 0,
    overtimeAmount: 0,
    paymentMethod: 'Cash',
    paidDate: todayIso(),
    notes: '',
  });
  const [lastSlip, setLastSlip] = useState<BbqSalaryPayment | null>(null);

  // Reports state
  const [reportType, setReportType] = useState<ReportType>('all_staff');
  const [reportDate, setReportDate] = useState(todayIso());
  const [reportMonth, setReportMonth] = useState(currentMonthIso());

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const reloadAll = async () => {
    setLoading(true);
    try {
      const [s, a, p] = await Promise.all([
        listBbqStaff(email),
        listBbqAttendance(email),
        listBbqSalaryPayments(email),
      ]);
      setStaff(s);
      setAttendance(a);
      setPayments(p);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reloadAll();
  }, [email]);

  // ── Filtered Staff ──────────────────────────────────────────────────────────
  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((m) => {
      if (q) {
        const hit =
          m.full_name.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (filterRole !== 'All' && m.role !== filterRole) return false;
      if (filterShift !== 'All' && m.shift !== filterShift) return false;
      if (filterStatus !== 'All' && m.status !== filterStatus) return false;
      return true;
    });
  }, [staff, search, filterRole, filterShift, filterStatus]);

  // KPI metrics
  const kpis = useMemo(() => {
    const activeCount = staff.filter((s) => s.status === 'Active').length;
    const totalAdvance = staff.reduce((acc, s) => acc + Number(s.advance_taken || 0), 0);
    const todayPresent = attendance.filter(
      (a) => a.attendance_date === todayIso() && a.status === 'Present'
    ).length;
    const monthPaid = payments
      .filter((p) => p.month === salaryMonth)
      .reduce((acc, p) => acc + Number(p.net_paid || 0), 0);
    return { total: staff.length, activeCount, totalAdvance, todayPresent, monthPaid };
  }, [staff, attendance, payments, salaryMonth]);

  // ── Helpers for Attendance / Salary Stats ───────────────────────────────────
  const getMonthAttendanceStats = (staffId: string, month: string) => {
    const recs = attendance.filter(
      (a) => a.staff_id === staffId && a.attendance_date.startsWith(month)
    );
    const present = recs.filter((r) => r.status === 'Present').length;
    const absent = recs.filter((r) => r.status === 'Absent').length;
    const halfDay = recs.filter((r) => r.status === 'Half Day').length;
    const leave = recs.filter((r) => r.status === 'Leave').length;
    const overtimeHours = recs.reduce((acc, r) => acc + Number(r.overtime_hours || 0), 0);
    return { present, absent, halfDay, leave, overtimeHours, totalMarked: recs.length };
  };

  const getDailyAttRecord = (staffId: string, date: string) =>
    attendance.find((a) => a.staff_id === staffId && a.attendance_date === date);

  // ── Handlers ────────────────────────────────────────────────────────────────
  const openAddModal = () => {
    setForm({ ...EMPTY_FORM, joining_date: todayIso() });
    setShowFormModal(true);
  };

  const openEditModal = (m: BbqStaffMember) => {
    setForm({
      id: m.id,
      full_name: m.full_name,
      phone: m.phone,
      address: m.address,
      role: m.role,
      department: m.department,
      shift: m.shift,
      duty_start: m.duty_start,
      duty_end: m.duty_end,
      joining_date: m.joining_date,
      salary_type: m.salary_type,
      monthly_salary: String(m.monthly_salary || ''),
      daily_wage: String(m.daily_wage || ''),
      advance_taken: String(m.advance_taken || 0),
      status: m.status,
      notes: m.notes || '',
    });
    setShowFormModal(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      showNotice('Please enter Full Name.');
      return;
    }
    setSavingForm(true);
    try {
      await saveBbqStaff(email, {
        id: form.id,
        full_name: form.full_name,
        phone: form.phone,
        address: form.address,
        role: form.role,
        department: form.department,
        shift: form.shift,
        duty_start: form.duty_start,
        duty_end: form.duty_end,
        joining_date: form.joining_date,
        salary_type: form.salary_type,
        monthly_salary: Number(form.monthly_salary) || 0,
        daily_wage: Number(form.daily_wage) || 0,
        advance_taken: Number(form.advance_taken) || 0,
        status: form.status,
        notes: form.notes,
      });
      setShowFormModal(false);
      await reloadAll();
      showNotice(form.id ? 'Staff member updated!' : 'New staff member added!');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteStaff = async (m: BbqStaffMember) => {
    if (!window.confirm(`Delete staff member "${m.full_name}"? Their attendance records will also be removed.`)) {
      return;
    }
    await deleteBbqStaff(email, m.id);
    await reloadAll();
    showNotice('Staff member deleted.');
  };

  const handleMarkAttendance = async (
    staffId: string,
    patch: Partial<{
      status: AttendanceStatus;
      check_in: string;
      check_out: string;
      overtime_hours: number;
      notes: string;
    }>
  ) => {
    const existing = getDailyAttRecord(staffId, attDate);
    await upsertBbqAttendance(email, {
      staff_id: staffId,
      attendance_date: attDate,
      status: patch.status ?? existing?.status ?? 'Present',
      check_in: patch.check_in ?? existing?.check_in ?? '12:00',
      check_out: patch.check_out ?? existing?.check_out ?? '',
      overtime_hours: patch.overtime_hours ?? existing?.overtime_hours ?? 0,
      notes: patch.notes ?? existing?.notes ?? '',
    });
    const updated = await listBbqAttendance(email);
    setAttendance(updated);
    showNotice('Attendance saved.');
  };

  const openPaySalaryModal = (m: BbqStaffMember) => {
    const stats = getMonthAttendanceStats(m.id, salaryMonth);
    const perDay = m.salary_type === 'daily' ? Number(m.daily_wage || 0) : Number(m.monthly_salary || 0) / 30;
    const autoAbsentDed =
      m.salary_type === 'monthly'
        ? Math.round((stats.absent + stats.halfDay * 0.5) * perDay)
        : 0;
    const autoOt = Math.round(stats.overtimeHours * (perDay / 8));
    setPayModalMember(m);
    setPayForm({
      absentDeduction: autoAbsentDed,
      advanceDeduction: Number(m.advance_taken || 0),
      overtimeAmount: autoOt,
      paymentMethod: 'Cash',
      paidDate: todayIso(),
      notes: '',
    });
  };

  const handleConfirmPaySalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalMember) return;
    const stats = getMonthAttendanceStats(payModalMember.id, salaryMonth);
    const base =
      payModalMember.salary_type === 'daily'
        ? Number(payModalMember.daily_wage || 0) * (stats.present + stats.halfDay * 0.5)
        : Number(payModalMember.monthly_salary || 0);
    const net = Math.max(
      0,
      Math.round(
        base +
          Number(payForm.overtimeAmount || 0) -
          Number(payForm.absentDeduction || 0) -
          Number(payForm.advanceDeduction || 0)
      )
    );

    const slip = await recordBbqSalaryPayment(email, {
      staff_id: payModalMember.id,
      staff_name: payModalMember.full_name,
      role: payModalMember.role,
      month: salaryMonth,
      base_salary: Math.round(base),
      present_days: stats.present,
      absent_days: stats.absent,
      half_days: stats.halfDay,
      leave_days: stats.leave,
      absent_deduction: Number(payForm.absentDeduction) || 0,
      advance_deduction: Number(payForm.advanceDeduction) || 0,
      overtime_amount: Number(payForm.overtimeAmount) || 0,
      net_paid: net,
      payment_method: payForm.paymentMethod,
      paid_date: payForm.paidDate,
      notes: payForm.notes,
    });

    setPayModalMember(null);
    setLastSlip(slip);
    await reloadAll();
    showNotice(`Salary paid to ${slip.staff_name} (${fmtRs(slip.net_paid)})!`);
  };

  // ── Report Data Builder ─────────────────────────────────────────────────────
  const reportData = useMemo(() => {
    if (reportType === 'all_staff') {
      return {
        title: 'All Staff Report',
        headers: ['Name', 'Phone', 'Role', 'Department', 'Shift', 'Timing', 'Joining', 'Salary Type', 'Salary/Wage', 'Advance', 'Status'],
        rows: staff.map((s) => [
          s.full_name,
          s.phone,
          s.role,
          s.department,
          s.shift,
          `${s.duty_start}-${s.duty_end}`,
          s.joining_date,
          s.salary_type === 'daily' ? 'Daily Wage' : 'Monthly',
          s.salary_type === 'daily' ? s.daily_wage : s.monthly_salary,
          s.advance_taken,
          s.status,
        ]),
      };
    }

    if (reportType === 'attendance') {
      const monthRecs = attendance.filter(
        (a) =>
          (reportDate ? a.attendance_date === reportDate : true) ||
          a.attendance_date.startsWith(reportMonth)
      );
      const filtered = reportMonth
        ? attendance.filter((a) => a.attendance_date.startsWith(reportMonth))
        : monthRecs;
      return {
        title: `Attendance Report (${reportMonth})`,
        headers: ['Date', 'Staff Name', 'Role', 'Status', 'Check-In', 'Check-Out', 'Overtime (hrs)'],
        rows: filtered.map((a) => {
          const member = staff.find((s) => s.id === a.staff_id);
          return [
            a.attendance_date,
            member?.full_name || 'Unknown',
            member?.role || '',
            a.status,
            a.check_in,
            a.check_out,
            a.overtime_hours,
          ];
        }),
      };
    }

    if (reportType === 'salary') {
      return {
        title: `Salary Report (${reportMonth})`,
        headers: ['Staff Name', 'Role', 'Base', 'Absent Ded.', 'Advance Ded.', 'Overtime (+)', 'Net Paid', 'Paid Date', 'Status'],
        rows: staff.map((s) => {
          const paidRec = payments.find((p) => p.staff_id === s.id && p.month === reportMonth);
          if (paidRec) {
            return [
              s.full_name,
              s.role,
              paidRec.base_salary,
              paidRec.absent_deduction,
              paidRec.advance_deduction,
              paidRec.overtime_amount,
              paidRec.net_paid,
              paidRec.paid_date,
              'Paid',
            ];
          }
          return [
            s.full_name,
            s.role,
            s.salary_type === 'daily' ? s.daily_wage : s.monthly_salary,
            0,
            s.advance_taken,
            0,
            0,
            '-',
            'Unpaid',
          ];
        }),
      };
    }

    // performance
    return {
      title: `Staff Performance / Duty Report (${reportMonth})`,
      headers: ['Staff Name', 'Role', 'Shift', 'Present', 'Absent', 'Half Day', 'Leave', 'Overtime Hrs', 'Attendance %'],
      rows: staff.map((s) => {
        const st = getMonthAttendanceStats(s.id, reportMonth);
        const pct = st.totalMarked > 0 ? Math.round(((st.present + st.halfDay * 0.5) / st.totalMarked) * 100) : 0;
        return [
          s.full_name,
          s.role,
          s.shift,
          st.present,
          st.absent,
          st.halfDay,
          st.leave,
          st.overtimeHours,
          `${pct}%`,
        ];
      }),
    };
  }, [reportType, reportMonth, reportDate, staff, attendance, payments]);

  const handlePrintReport = () => {
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(reportData.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; }
    h1 { color: #c00000; margin: 0 0 4px; font-size: 20px; }
    p { margin: 0 0 12px; color: #555; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #c00000; color: #fff; padding: 6px; border: 1px solid #c00000; text-align: left; }
    td { padding: 5px 6px; border: 1px solid #ddd; }
    tr:nth-child(even) td { background: #fafafa; }
  </style>
</head>
<body>
  <h1>${escapeHtml(BARBECUE_CENTER_META.businessNameTop)} ${escapeHtml(BARBECUE_CENTER_META.businessNameSub)}</h1>
  <p>${escapeHtml(reportData.title)} — Generated on ${escapeHtml(todayIso())}</p>
  <table>
    <thead><tr>${reportData.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>
      ${
        reportData.rows.length === 0
          ? `<tr><td colspan="${reportData.headers.length}" style="text-align:center;padding:12px;">No records found</td></tr>`
          : reportData.rows
              .map(
                (r) =>
                  `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`
              )
              .join('')
      }
    </tbody>
  </table>
</body>
</html>`;
    printHtmlPopup(html);
  };

  return (
    <div className="min-h-screen bg-slate-100 p-3 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        {/* Top Toast */}
        {toast && (
          <div className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-xl">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#c00000] flex items-center gap-2">
                <Users className="h-5 w-5" />
                <span>Staff Management — BABU RAJPUT BAR BQ CENTER</span>
              </h1>
              <p className="text-xs text-slate-500">
                Complete staff directory, daily attendance, salary &amp; slips, and reports (brbarbequecenter@gmail.com only)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center gap-1.5 rounded-lg bg-[#c00000] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-red-800 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Add New Staff</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-500">Total Staff</div>
            <div className="mt-1 text-2xl font-black text-slate-900">
              {kpis.total} <span className="text-xs font-semibold text-emerald-600">({kpis.activeCount} Active)</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-500">Present Today</div>
            <div className="mt-1 text-2xl font-black text-emerald-600">{kpis.todayPresent}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-500">Pending Advances</div>
            <div className="mt-1 text-2xl font-black text-amber-600">{fmtRs(kpis.totalAdvance)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-500">Paid ({salaryMonth})</div>
            <div className="mt-1 text-2xl font-black text-[#c00000]">{fmtRs(kpis.monthPaid)}</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
          {(
            [
              { id: 'list', label: 'Staff List', icon: Users },
              { id: 'attendance', label: 'Attendance & Duty', icon: CalendarCheck },
              { id: 'salary', label: 'Salary & Payment', icon: Wallet },
              { id: 'reports', label: 'Reports & Export', icon: BarChart3 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#c00000] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: STAFF LIST ── */}
        {tab === 'list' && (
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by Name, Role, or Phone..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs font-medium outline-none focus:border-[#c00000]"
                />
              </div>

              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#c00000]"
              >
                <option value="All">All Roles</option>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>

              <select
                value={filterShift}
                onChange={(e) => setFilterShift(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#c00000]"
              >
                <option value="All">All Shifts</option>
                {STAFF_SHIFTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#c00000]"
              >
                <option value="All">All Status</option>
                {STAFF_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Staff Name</th>
                    <th className="px-4 py-3 font-bold">Role / Dept</th>
                    <th className="px-4 py-3 font-bold">Duty / Shift</th>
                    <th className="px-4 py-3 font-bold">Salary / Wage</th>
                    <th className="px-4 py-3 font-bold">Advance</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={7} className="py-10 text-center text-slate-500">Loading staff...</td></tr>
                  ) : filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No staff members found. Click <strong>Add New Staff</strong> to add your first team member.
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{m.full_name}</div>
                          <div className="text-[11px] text-slate-500">{m.phone || 'No phone'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{m.role}</div>
                          <div className="text-[11px] text-slate-500">{m.department}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{m.shift}</div>
                          <div className="text-[11px] text-slate-500">{m.duty_start} - {m.duty_end}</div>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {m.salary_type === 'daily'
                            ? `${fmtRs(m.daily_wage)} / day`
                            : `${fmtRs(m.monthly_salary)} / mo`}
                        </td>
                        <td className="px-4 py-3 font-semibold text-amber-700">
                          {fmtRs(m.advance_taken)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              m.status === 'Active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : m.status === 'On Leave'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {m.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewMember(m)}
                              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="View Profile"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(m)}
                              className="rounded-md border border-blue-200 p-1.5 text-blue-600 hover:bg-blue-50 cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteStaff(m)}
                              className="rounded-md border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 2: ATTENDANCE & DUTY ── */}
        {tab === 'attendance' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Attendance Date:</span>
                  <input
                    type="date"
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#c00000]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Monthly Summary:</span>
                  <input
                    type="month"
                    value={attMonth}
                    onChange={(e) => setAttMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#c00000]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Staff</th>
                      <th className="px-4 py-3 font-bold">Mark Status ({attDate})</th>
                      <th className="px-4 py-3 font-bold">Check-In</th>
                      <th className="px-4 py-3 font-bold">Check-Out</th>
                      <th className="px-4 py-3 font-bold">Overtime (hrs)</th>
                      <th className="px-4 py-3 font-bold">Month ({attMonth})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-500">Add staff first to mark attendance.</td></tr>
                    ) : (
                      staff.map((m) => {
                        const rec = getDailyAttRecord(m.id, attDate);
                        const stats = getMonthAttendanceStats(m.id, attMonth);
                        return (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900">{m.full_name}</div>
                              <div className="text-[11px] text-slate-500">{m.role} • {m.shift}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {ATTENDANCE_STATUSES.map((st) => {
                                  const active = rec?.status === st;
                                  const color =
                                    st === 'Present'
                                      ? active ? 'bg-emerald-600 text-white border-emerald-600' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                      : st === 'Absent'
                                      ? active ? 'bg-rose-600 text-white border-rose-600' : 'border-rose-300 text-rose-700 hover:bg-rose-50'
                                      : st === 'Half Day'
                                      ? active ? 'bg-amber-500 text-white border-amber-500' : 'border-amber-300 text-amber-700 hover:bg-amber-50'
                                      : active ? 'bg-blue-600 text-white border-blue-600' : 'border-blue-300 text-blue-700 hover:bg-blue-50';
                                  return (
                                    <button
                                      key={st}
                                      type="button"
                                      onClick={() => void handleMarkAttendance(m.id, { status: st })}
                                      className={`rounded-md border px-2 py-1 text-[10px] font-bold transition cursor-pointer ${color}`}
                                    >
                                      {st}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="time"
                                value={rec?.check_in || ''}
                                onChange={(e) => void handleMarkAttendance(m.id, { check_in: e.target.value })}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="time"
                                value={rec?.check_out || ''}
                                onChange={(e) => void handleMarkAttendance(m.id, { check_out: e.target.value })}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                min={0}
                                step={0.5}
                                value={rec?.overtime_hours ?? 0}
                                onChange={(e) =>
                                  void handleMarkAttendance(m.id, { overtime_hours: Number(e.target.value) || 0 })
                                }
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-4 py-3 text-[11px] font-semibold text-slate-700">
                              <span className="text-emerald-700">P:{stats.present}</span>{' '}
                              <span className="text-rose-700">A:{stats.absent}</span>{' '}
                              <span className="text-amber-700">H:{stats.halfDay}</span>{' '}
                              <span className="text-blue-700">L:{stats.leave}</span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 3: SALARY & PAYMENT ── */}
        {tab === 'salary' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-3">
                <div className="text-sm font-bold text-slate-800">Monthly Salary Calculation</div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Salary Month:</span>
                  <input
                    type="month"
                    value={salaryMonth}
                    onChange={(e) => setSalaryMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#c00000]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Staff</th>
                      <th className="px-4 py-3 font-bold">Salary / Wage</th>
                      <th className="px-4 py-3 font-bold">Attendance</th>
                      <th className="px-4 py-3 font-bold">Advance</th>
                      <th className="px-4 py-3 font-bold">Status ({salaryMonth})</th>
                      <th className="px-4 py-3 font-bold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-500">No staff found.</td></tr>
                    ) : (
                      staff.map((m) => {
                        const stats = getMonthAttendanceStats(m.id, salaryMonth);
                        const paid = payments.find((p) => p.staff_id === m.id && p.month === salaryMonth);
                        return (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900">{m.full_name}</div>
                              <div className="text-[11px] text-slate-500">{m.role}</div>
                            </td>
                            <td className="px-4 py-3 font-bold text-slate-900">
                              {m.salary_type === 'daily' ? `${fmtRs(m.daily_wage)}/day` : `${fmtRs(m.monthly_salary)}/mo`}
                            </td>
                            <td className="px-4 py-3 text-[11px] font-semibold">
                              P:{stats.present} | A:{stats.absent} | H:{stats.halfDay} | L:{stats.leave}
                            </td>
                            <td className="px-4 py-3 font-bold text-amber-700">{fmtRs(m.advance_taken)}</td>
                            <td className="px-4 py-3">
                              {paid ? (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Paid ({fmtRs(paid.net_paid)})
                                </span>
                              ) : (
                                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                                  Unpaid
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {paid ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => printSalarySlip(paid, 'A5')}
                                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                    >
                                      Slip A5
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => printSalarySlip(paid, '80mm')}
                                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                    >
                                      Slip 80mm
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openPaySalaryModal(m)}
                                    className="rounded-lg bg-[#c00000] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-red-800 cursor-pointer"
                                  >
                                    Pay Salary
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment History */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold text-slate-800">
                Salary Payment History
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Date</th>
                      <th className="px-4 py-2.5 font-bold">Month</th>
                      <th className="px-4 py-2.5 font-bold">Staff</th>
                      <th className="px-4 py-2.5 font-bold">Base</th>
                      <th className="px-4 py-2.5 font-bold">Deductions</th>
                      <th className="px-4 py-2.5 font-bold">Overtime</th>
                      <th className="px-4 py-2.5 font-bold">Net Paid</th>
                      <th className="px-4 py-2.5 font-bold text-right">Print Slip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.length === 0 ? (
                      <tr><td colSpan={8} className="py-8 text-center text-slate-500">No salary payments recorded yet.</td></tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">{p.paid_date}</td>
                          <td className="px-4 py-2.5 font-semibold">{p.month}</td>
                          <td className="px-4 py-2.5 font-bold">{p.staff_name}</td>
                          <td className="px-4 py-2.5">{fmtRs(p.base_salary)}</td>
                          <td className="px-4 py-2.5 text-rose-700">{fmtRs(p.absent_deduction + p.advance_deduction)}</td>
                          <td className="px-4 py-2.5 text-emerald-700">{fmtRs(p.overtime_amount)}</td>
                          <td className="px-4 py-2.5 font-extrabold text-[#c00000]">{fmtRs(p.net_paid)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => printSalarySlip(p, 'A5')}
                              className="mr-1 rounded border border-slate-300 px-2 py-0.5 text-[10px] font-bold hover:bg-slate-100 cursor-pointer"
                            >
                              A5
                            </button>
                            <button
                              type="button"
                              onClick={() => printSalarySlip(p, '80mm')}
                              className="rounded border border-slate-300 px-2 py-0.5 text-[10px] font-bold hover:bg-slate-100 cursor-pointer"
                            >
                              80mm
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 4: REPORTS & EXPORT ── */}
        {tab === 'reports' && (
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all_staff', label: 'All Staff Report' },
                    { id: 'attendance', label: 'Attendance Report' },
                    { id: 'salary', label: 'Salary Report' },
                    { id: 'performance', label: 'Performance / Duty' },
                  ] as const
                ).map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => setReportType(rt.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      reportType === rt.id
                        ? 'border-[#c00000] bg-[#c00000] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {rt.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {reportType !== 'all_staff' && (
                  <input
                    type="month"
                    value={reportMonth}
                    onChange={(e) => {
                      setReportMonth(e.target.value);
                      setReportDate(`${e.target.value}-01`);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  />
                )}
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      `bbq-${reportType}-${reportMonth}.csv`,
                      reportData.headers,
                      reportData.rows
                    )
                  }
                  className="flex items-center gap-1 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel (CSV)</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="flex items-center gap-1 rounded-lg bg-[#c00000] px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </div>

            <div className="p-4 overflow-x-auto">
              <h2 className="mb-3 text-sm font-extrabold text-slate-800">{reportData.title}</h2>
              <table className="w-full text-left text-xs border border-slate-200">
                <thead className="bg-slate-100 text-slate-700 text-[11px] uppercase">
                  <tr>
                    {reportData.headers.map((h) => (
                      <th key={h} className="border border-slate-200 px-3 py-2 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportData.rows.length === 0 ? (
                    <tr>
                      <td colSpan={reportData.headers.length} className="py-8 text-center text-slate-500">
                        No data available for this report.
                      </td>
                    </tr>
                  ) : (
                    reportData.rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        {r.map((cell, j) => (
                          <td key={j} className="border border-slate-200 px-3 py-2">{String(cell ?? '')}</td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ── MODAL: ADD / EDIT STAFF (NO CNIC, NO PHOTO) ── */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <form
            onSubmit={(e) => void handleSaveStaff(e)}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#c00000] px-5 py-3 text-white">
              <h2 className="text-sm font-extrabold">
                {form.id ? 'Edit Staff Member' : 'Add New Staff Member'}
              </h2>
              <button type="button" onClick={() => setShowFormModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Full Name *</label>
                <input
                  required
                  type="text"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="e.g. Muhammad Ali"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Phone / WhatsApp No</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0300-1234567"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-slate-700">Address</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Street / Colony / City"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Job Role / Designation</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[#c00000]"
                >
                  {STAFF_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Department</label>
                <select
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value as StaffDepartment })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[#c00000]"
                >
                  {STAFF_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Duty / Shift</label>
                <select
                  value={form.shift}
                  onChange={(e) => setForm({ ...form, shift: e.target.value as StaffShift })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[#c00000]"
                >
                  {STAFF_SHIFTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Start Time</label>
                  <input
                    type="time"
                    value={form.duty_start}
                    onChange={(e) => setForm({ ...form, duty_start: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 outline-none focus:border-[#c00000]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">End Time</label>
                  <input
                    type="time"
                    value={form.duty_end}
                    onChange={(e) => setForm({ ...form, duty_end: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 outline-none focus:border-[#c00000]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Joining Date</label>
                <input
                  type="date"
                  value={form.joining_date}
                  onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StaffStatus })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[#c00000]"
                >
                  {STAFF_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Salary Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, salary_type: 'monthly' })}
                    className={`rounded-lg border py-2 font-bold cursor-pointer ${
                      form.salary_type === 'monthly'
                        ? 'border-[#c00000] bg-red-50 text-[#c00000]'
                        : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    Monthly Salary
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, salary_type: 'daily' })}
                    className={`rounded-lg border py-2 font-bold cursor-pointer ${
                      form.salary_type === 'daily'
                        ? 'border-[#c00000] bg-red-50 text-[#c00000]'
                        : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    Daily Wage
                  </button>
                </div>
              </div>

              {form.salary_type === 'monthly' ? (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Monthly Salary (Rs)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.monthly_salary}
                    onChange={(e) => setForm({ ...form, monthly_salary: e.target.value })}
                    placeholder="e.g. 35000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Daily Wage (Rs)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.daily_wage}
                    onChange={(e) => setForm({ ...form, daily_wage: e.target.value })}
                    placeholder="e.g. 1500"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-slate-700">Advance Taken (Rs)</label>
                <input
                  type="number"
                  min={0}
                  value={form.advance_taken}
                  onChange={(e) => setForm({ ...form, advance_taken: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional note"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#c00000]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="rounded-lg bg-[#c00000] px-5 py-2 text-xs font-extrabold text-white hover:bg-red-800 cursor-pointer"
              >
                {savingForm ? 'Saving...' : form.id ? 'Update Staff' : 'Save Staff'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: VIEW PROFILE ── */}
      {viewMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#c00000] px-5 py-3 text-white">
              <h2 className="text-sm font-extrabold">Staff Profile</h2>
              <button type="button" onClick={() => setViewMember(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="text-lg font-black text-slate-900">{viewMember.full_name}</div>
              <div className="text-xs font-bold text-[#c00000]">
                {viewMember.role} • {viewMember.department} • {viewMember.status}
              </div>
              <div className="space-y-1.5 border-t pt-3 text-slate-700">
                <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-slate-400" /> {viewMember.phone || 'N/A'}</div>
                <div className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-slate-400" /> {viewMember.address || 'N/A'}</div>
                <div className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-slate-400" /> {viewMember.shift} ({viewMember.duty_start} - {viewMember.duty_end})</div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t pt-3">
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500 font-bold">Salary / Wage</div>
                  <div className="text-sm font-black text-slate-900">
                    {viewMember.salary_type === 'daily'
                      ? `${fmtRs(viewMember.daily_wage)}/day`
                      : `${fmtRs(viewMember.monthly_salary)}/mo`}
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2.5">
                  <div className="text-[10px] text-amber-700 font-bold">Advance Taken</div>
                  <div className="text-sm font-black text-amber-800">{fmtRs(viewMember.advance_taken)}</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-500">Joining Date: <strong>{viewMember.joining_date || 'N/A'}</strong></div>
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  const m = viewMember;
                  setViewMember(null);
                  openEditModal(m);
                }}
                className="rounded-lg bg-[#c00000] px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => setViewMember(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: PAY SALARY ── */}
      {payModalMember && (() => {
        const stats = getMonthAttendanceStats(payModalMember.id, salaryMonth);
        const base =
          payModalMember.salary_type === 'daily'
            ? Number(payModalMember.daily_wage || 0) * (stats.present + stats.halfDay * 0.5)
            : Number(payModalMember.monthly_salary || 0);
        const net = Math.max(
          0,
          Math.round(
            base +
              Number(payForm.overtimeAmount || 0) -
              Number(payForm.absentDeduction || 0) -
              Number(payForm.advanceDeduction || 0)
          )
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
            <form
              onSubmit={(e) => void handleConfirmPaySalary(e)}
              className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between bg-[#c00000] px-5 py-3 text-white">
                <h2 className="text-sm font-extrabold">Pay Salary — {payModalMember.full_name}</h2>
                <button type="button" onClick={() => setPayModalMember(null)} className="cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="rounded-lg bg-slate-50 border p-3">
                  <div className="flex justify-between font-bold">
                    <span>Month: {salaryMonth}</span>
                    <span>Base: {fmtRs(base)}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">
                    Present: {stats.present} | Absent: {stats.absent} | Half Day: {stats.halfDay} | Leave: {stats.leave}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Overtime Addition (+)</label>
                    <input
                      type="number"
                      min={0}
                      value={payForm.overtimeAmount}
                      onChange={(e) => setPayForm({ ...payForm, overtimeAmount: Number(e.target.value) || 0 })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Absent Deduction (-)</label>
                    <input
                      type="number"
                      min={0}
                      value={payForm.absentDeduction}
                      onChange={(e) => setPayForm({ ...payForm, absentDeduction: Number(e.target.value) || 0 })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Advance Deduction (-)</label>
                    <input
                      type="number"
                      min={0}
                      value={payForm.advanceDeduction}
                      onChange={(e) => setPayForm({ ...payForm, advanceDeduction: Number(e.target.value) || 0 })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">Payment Method</label>
                    <select
                      value={payForm.paymentMethod}
                      onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="JazzCash / Easypaisa">JazzCash / Easypaisa</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">Paid Date</label>
                  <input
                    type="date"
                    value={payForm.paidDate}
                    onChange={(e) => setPayForm({ ...payForm, paidDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>

                <div className="rounded-lg border-2 border-[#c00000] bg-red-50 px-4 py-3 flex items-center justify-between text-sm font-black text-[#c00000]">
                  <span>Net Payable</span>
                  <span>{fmtRs(net)}</span>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t bg-slate-50 px-5 py-3">
                <button type="button" onClick={() => setPayModalMember(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-[#c00000] px-5 py-2 text-xs font-extrabold text-white hover:bg-red-800 cursor-pointer">
                  Confirm &amp; Pay
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ── MODAL: PRINT SALARY SLIP AFTER PAYMENT ── */}
      {lastSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 text-center shadow-2xl space-y-4">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Salary Paid Successfully!</h3>
              <p className="text-xs text-slate-600 mt-1">
                {lastSlip.staff_name} — <strong>{fmtRs(lastSlip.net_paid)}</strong> ({lastSlip.month})
              </p>
            </div>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => printSalarySlip(lastSlip, 'A5')}
                className="rounded-lg bg-[#c00000] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Print Slip (A5)
              </button>
              <button
                type="button"
                onClick={() => printSalarySlip(lastSlip, '80mm')}
                className="rounded-lg border border-[#c00000] px-4 py-2 text-xs font-bold text-[#c00000] cursor-pointer"
              >
                Print Slip (80mm)
              </button>
            </div>
            <button
              type="button"
              onClick={() => setLastSlip(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BarbecueCenterStaff;
