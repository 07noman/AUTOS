/**
 * BarbecueCenterA4Bill — Exact RTL Red (#c00000) Bill Template
 *
 * Matches the Babu Rajput Bar BQ Center printed bill pad reference image EXACTLY.
 * Fixed top logo & restaurant name cutting across ALL paper sizes:
 *   - A4, A5, A6, Thermal 80mm, Thermal 58mm, Letter, Legal
 *   - 1 Bill per page & 2 Bills on 1 Page (A4 stacked / A5 side-by-side)
 *
 * Used ONLY when user.email === 'brbarbequecenter@gmail.com' AND custom_bill_enabled === 1.
 */

import React, { useState } from 'react';
import { Printer, Settings2, X } from 'lucide-react';
import {
  BARBECUE_CENTER_META,
  URDU_FONT_FAMILY,
  type BarbecueOrderPayload,
} from '@/config/barbecueItems';

export type BarbecueBillPageSize = 'A4' | 'A5' | 'A6' | '80mm' | '58mm' | 'Letter' | 'Legal';
export type BarbecueBillLayout = '1-per-page' | '2-per-page';
export type BarbecueLogoSize = 'small' | 'medium' | 'large';
export type BarbecueHeaderAlign = 'center' | 'left';

export interface BarbecuePrintSettings {
  pageSize: BarbecueBillPageSize;
  layout: BarbecueBillLayout;
  showLogo: boolean;
  logoSize: BarbecueLogoSize;
  headerAlign: BarbecueHeaderAlign;
}

export const DEFAULT_BARBECUE_PRINT_SETTINGS: BarbecuePrintSettings = {
  pageSize: 'A4',
  layout: '1-per-page',
  showLogo: true,
  logoSize: 'medium',
  headerAlign: 'center',
};

export interface BarbecuePageSizeOption {
  id: BarbecueBillPageSize;
  label: string;
  pageCssSize: string;
  marginCss: string;
  maxWidth: string;
  previewHint: string;
  supportsTwoPerPage: boolean;
}

export const BARBECUE_PAGE_SIZES: readonly BarbecuePageSizeOption[] = [
  {
    id: 'A4',
    label: 'A4 (210×297 mm)',
    pageCssSize: 'A4 portrait',
    marginCss: '5mm 5mm 5mm 5mm',
    maxWidth: '198mm',
    previewHint: 'Full A4 sheet',
    supportsTwoPerPage: true,
  },
  {
    id: 'A5',
    label: 'A5 (148×210 mm)',
    pageCssSize: 'A5 portrait',
    marginCss: '5mm 5mm 5mm 5mm',
    maxWidth: '136mm',
    previewHint: 'Half-sheet A5',
    supportsTwoPerPage: true,
  },
  {
    id: 'A6',
    label: 'A6 (105×148 mm)',
    pageCssSize: 'A6 portrait',
    marginCss: '4mm 4mm 4mm 4mm',
    maxWidth: '96mm',
    previewHint: 'Compact A6 pad',
    supportsTwoPerPage: false,
  },
  {
    id: '80mm',
    label: 'Thermal 80mm',
    pageCssSize: '80mm auto',
    marginCss: '2mm 2mm 4mm 2mm',
    maxWidth: '74mm',
    previewHint: '80mm roll receipt',
    supportsTwoPerPage: false,
  },
  {
    id: '58mm',
    label: 'Thermal 58mm',
    pageCssSize: '58mm auto',
    marginCss: '2mm 1.5mm 4mm 1.5mm',
    maxWidth: '54mm',
    previewHint: '58mm roll receipt',
    supportsTwoPerPage: false,
  },
  {
    id: 'Letter',
    label: 'Letter (8.5×11 in)',
    pageCssSize: 'letter portrait',
    marginCss: '5mm 5mm 5mm 5mm',
    maxWidth: '202mm',
    previewHint: 'US Letter sheet',
    supportsTwoPerPage: true,
  },
  {
    id: 'Legal',
    label: 'Legal (8.5×14 in)',
    pageCssSize: 'legal portrait',
    marginCss: '5mm 5mm 5mm 5mm',
    maxWidth: '202mm',
    previewHint: 'Tall Legal sheet',
    supportsTwoPerPage: true,
  },
] as const;

const PAGE_SIZE_STORAGE_KEY = 'genx:bbq_bill_page_size';
const PRINT_SETTINGS_STORAGE_KEY = 'genx:bbq_print_settings';

export function getSavedBarbecuePrintSettings(): BarbecuePrintSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_BARBECUE_PRINT_SETTINGS };
  try {
    const raw = localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BarbecuePrintSettings>;
      const validSize = BARBECUE_PAGE_SIZES.some((o) => o.id === parsed.pageSize)
        ? (parsed.pageSize as BarbecueBillPageSize)
        : 'A4';
      const layout: BarbecueBillLayout =
        parsed.layout === '2-per-page' ? '2-per-page' : '1-per-page';
      const logoSize: BarbecueLogoSize =
        parsed.logoSize === 'small' || parsed.logoSize === 'large'
          ? parsed.logoSize
          : 'medium';
      const headerAlign: BarbecueHeaderAlign =
        parsed.headerAlign === 'left' ? 'left' : 'center';
      return {
        pageSize: validSize,
        layout,
        showLogo: parsed.showLogo !== false,
        logoSize,
        headerAlign,
      };
    }

    // Legacy fallback: read old single pageSize key
    const savedSize = localStorage.getItem(PAGE_SIZE_STORAGE_KEY) as BarbecueBillPageSize | null;
    if (savedSize && BARBECUE_PAGE_SIZES.some((o) => o.id === savedSize)) {
      return { ...DEFAULT_BARBECUE_PRINT_SETTINGS, pageSize: savedSize };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_BARBECUE_PRINT_SETTINGS };
}

export function saveBarbecuePrintSettings(settings: BarbecuePrintSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PRINT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, settings.pageSize);
    window.dispatchEvent(new CustomEvent('bbq_print_settings_changed', { detail: settings }));
  } catch {
    // ignore
  }
}

export function getSavedBarbecuePageSize(): BarbecueBillPageSize {
  return getSavedBarbecuePrintSettings().pageSize;
}

export function saveBarbecuePageSize(size: BarbecueBillPageSize): void {
  const current = getSavedBarbecuePrintSettings();
  saveBarbecuePrintSettings({ ...current, pageSize: size });
}

export function getBarbecuePageSizeOption(size: BarbecueBillPageSize): BarbecuePageSizeOption {
  return BARBECUE_PAGE_SIZES.find((o) => o.id === size) ?? BARBECUE_PAGE_SIZES[0];
}

function escapeHtml(raw: string | number | null | undefined): string {
  const s = String(raw ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtAmount(num: number): string {
  const val = Number(num || 0);
  if (!Number.isFinite(val)) return '0';
  return val % 1 === 0
    ? val.toLocaleString('en-PK', { maximumFractionDigits: 0 })
    : val.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtWeight(num: number): string {
  const val = Number(num || 0);
  if (!Number.isFinite(val) || val <= 0) return '';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

/**
 * Exact inline SVG matching the BR house-roof + skewers logo from the reference image.
 * Includes safe internal top/bottom viewBox padding and overflow="visible" so roof never clips.
 */
export function getBRLogoSvg(maxHeightPx = 82): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120" preserveAspectRatio="xMidYMid meet" style="display:block;width:auto;max-width:100%;height:auto;max-height:${maxHeightPx}px;overflow:visible;" aria-label="BR Logo">
    <!-- Red Roof Arch -->
    <polygon points="12,42 110,12 208,42 199,45 110,20 21,45" fill="#c00000" />
    <!-- Outlined Serif BR -->
    <text x="56" y="96" font-family="Georgia, 'Times New Roman', serif" font-size="68" font-weight="bold"
      fill="#ffffff" stroke="#c00000" stroke-width="3.2" letter-spacing="2">BR</text>
    <!-- Diagonal Grill Fork / Skewers accent -->
    <g stroke="#c00000" stroke-width="3" stroke-linecap="round">
      <line x1="126" y1="96" x2="188" y2="62" />
      <line x1="136" y1="100" x2="196" y2="70" />
    </g>
    <g fill="#c00000">
      <polygon points="122,102 148,87 144,80 118,96" />
    </g>
  </svg>`;
}

interface SizeMetrics {
  isThermal: boolean;
  isCompact: boolean;
  safePadTop: string;
  safePadSide: string;
  safePadBottom: string;
  logoMaxHeight: number;
  logoFlexWidth: string;
  brandMainSize: string;
  brandSubSize: string;
  taglineSize: string;
  contactSize: string;
  addressSize: string;
  infoSize: string;
  infoMinHeight: string;
  infoGap: string;
  infoRowMargin: string;
  checkFontSize: string;
  checkPad: string;
  thSize: string;
  tdSize: string;
  tdHeight: string;
  totalLabelSize: string;
  totalValSize: string;
  summaryThSize: string;
  summaryTdSize: string;
  summaryTdHeight: string;
  sigMarginTop: string;
  sigLineHeight: string;
  sigLabelSize: string;
  footerSize: string;
  footerPad: string;
}

function getSizeMetrics(
  pageSize: BarbecueBillPageSize,
  isTwoUp: boolean,
  logoSize: BarbecueLogoSize
): SizeMetrics {
  const logoMult = logoSize === 'small' ? 0.72 : logoSize === 'large' ? 1.24 : 1;

  if (pageSize === '58mm') {
    return {
      isThermal: true,
      isCompact: true,
      safePadTop: '3mm',
      safePadSide: '1mm',
      safePadBottom: '3mm',
      logoMaxHeight: Math.round(36 * logoMult),
      logoFlexWidth: '100%',
      brandMainSize: '15px',
      brandSubSize: '9.5px',
      taglineSize: '7.5px',
      contactSize: '8px',
      addressSize: '8.5px',
      infoSize: '8px',
      infoMinHeight: '13px',
      infoGap: '3px',
      infoRowMargin: '2px',
      checkFontSize: '7.5px',
      checkPad: '0 3px',
      thSize: '7.5px',
      tdSize: '7.5px',
      tdHeight: '18px',
      totalLabelSize: '9px',
      totalValSize: '9.5px',
      summaryThSize: '8.5px',
      summaryTdSize: '9.5px',
      summaryTdHeight: '22px',
      sigMarginTop: '10px',
      sigLineHeight: '16px',
      sigLabelSize: '7.5px',
      footerSize: '7.5px',
      footerPad: '3px 4px',
    };
  }

  if (pageSize === '80mm') {
    return {
      isThermal: true,
      isCompact: true,
      safePadTop: '3.5mm',
      safePadSide: '1.5mm',
      safePadBottom: '3.5mm',
      logoMaxHeight: Math.round(46 * logoMult),
      logoFlexWidth: '100%',
      brandMainSize: '19px',
      brandSubSize: '11.5px',
      taglineSize: '8.5px',
      contactSize: '9px',
      addressSize: '10px',
      infoSize: '9px',
      infoMinHeight: '15px',
      infoGap: '5px',
      infoRowMargin: '2.5px',
      checkFontSize: '8.5px',
      checkPad: '0 4px',
      thSize: '8.5px',
      tdSize: '8.5px',
      tdHeight: '20px',
      totalLabelSize: '10px',
      totalValSize: '11px',
      summaryThSize: '9.5px',
      summaryTdSize: '11px',
      summaryTdHeight: '24px',
      sigMarginTop: '12px',
      sigLineHeight: '18px',
      sigLabelSize: '8.5px',
      footerSize: '8.5px',
      footerPad: '4px 6px',
    };
  }

  if (pageSize === 'A6' || (isTwoUp && pageSize === 'A5')) {
    return {
      isThermal: false,
      isCompact: true,
      safePadTop: '4mm',
      safePadSide: '2mm',
      safePadBottom: '2.5mm',
      logoMaxHeight: Math.round(48 * logoMult),
      logoFlexWidth: '88px',
      brandMainSize: '19px',
      brandSubSize: '11px',
      taglineSize: '8.5px',
      contactSize: '9.5px',
      addressSize: '10px',
      infoSize: '9px',
      infoMinHeight: '15px',
      infoGap: '6px',
      infoRowMargin: '2.5px',
      checkFontSize: '8.5px',
      checkPad: '0 4px',
      thSize: '9.5px',
      tdSize: '9px',
      tdHeight: '20px',
      totalLabelSize: '10.5px',
      totalValSize: '11px',
      summaryThSize: '10px',
      summaryTdSize: '11.5px',
      summaryTdHeight: '26px',
      sigMarginTop: '10px',
      sigLineHeight: '18px',
      sigLabelSize: '8.5px',
      footerSize: '8.5px',
      footerPad: '4px 6px',
    };
  }

  if (pageSize === 'A5' || (isTwoUp && (pageSize === 'A4' || pageSize === 'Letter' || pageSize === 'Legal'))) {
    return {
      isThermal: false,
      isCompact: true,
      safePadTop: '5mm',
      safePadSide: '3mm',
      safePadBottom: '2.5mm',
      logoMaxHeight: Math.round(58 * logoMult),
      logoFlexWidth: '122px',
      brandMainSize: '25px',
      brandSubSize: '14px',
      taglineSize: '10px',
      contactSize: '11px',
      addressSize: '11.5px',
      infoSize: '10.5px',
      infoMinHeight: '16px',
      infoGap: '8px',
      infoRowMargin: '3px',
      checkFontSize: '10px',
      checkPad: '1px 6px',
      thSize: '11px',
      tdSize: '10.5px',
      tdHeight: '22px',
      totalLabelSize: '12.5px',
      totalValSize: '13px',
      summaryThSize: '12px',
      summaryTdSize: '13.5px',
      summaryTdHeight: '29px',
      sigMarginTop: '11px',
      sigLineHeight: '20px',
      sigLabelSize: '10px',
      footerSize: '10px',
      footerPad: '4px 8px',
    };
  }

  // Default: A4 / Letter / Legal (1 bill per page)
  return {
    isThermal: false,
    isCompact: false,
    safePadTop: '6mm',
    safePadSide: '4mm',
    safePadBottom: '4mm',
    logoMaxHeight: Math.round(84 * logoMult),
    logoFlexWidth: '185px',
    brandMainSize: '36px',
    brandSubSize: '19px',
    taglineSize: '13px',
    contactSize: '15px',
    addressSize: '15.5px',
    infoSize: '13.5px',
    infoMinHeight: '22px',
    infoGap: '12px',
    infoRowMargin: '5px',
    checkFontSize: '12.5px',
    checkPad: '1px 8px',
    thSize: '14px',
    tdSize: '13.5px',
    tdHeight: '30px',
    totalLabelSize: '16px',
    totalValSize: '17px',
    summaryThSize: '15.5px',
    summaryTdSize: '18px',
    summaryTdHeight: '44px',
    sigMarginTop: '20px',
    sigLineHeight: '26px',
    sigLabelSize: '12.5px',
    footerSize: '12.5px',
    footerPad: '7px 12px',
  };
}

export interface BarbecueEditHistoryEntry {
  prevTotal: number;
  prevAdvance: number;
  prevConcession: number;
  prevBaqaya: number;
  newAdvance: number;
  newConcession: number;
  newBaqaya: number;
  reason: string;
  note?: string;
  editedBy: string;
  editedAt: number;
}

export type BarbecuePrintableOrder = BarbecueOrderPayload & {
  concessionAmount?: number;
  concessionReason?: string;
  concessionNote?: string;
  updatedBill?: boolean;
  updatedAt?: number | string;
  editHistory?: BarbecueEditHistoryEntry[];
};

function buildSingleBillBodyHtml(
  order: BarbecuePrintableOrder,
  settings: BarbecuePrintSettings,
  metrics: SizeMetrics,
  copyLabel?: string
): string {
  const soldMap = new Map<string, { weight_kg: number; rate: number; amount: number }>();
  for (const item of order.items || []) {
    const existing = soldMap.get(item.name_urdu);
    const w = Number(item.weight_kg) || 0;
    const r = Number(item.rate) || 0;
    const a = Number(item.amount) || w * r;
    if (existing) {
      existing.weight_kg += w;
      existing.rate = r;
      existing.amount += a;
    } else {
      soldMap.set(item.name_urdu, { weight_kg: w, rate: r, amount: a });
    }
  }

  const selectedRows = Array.from(soldMap.entries()).filter(
    ([, sold]) => sold.weight_kg > 0
  );

  const rowsHtml =
    selectedRows.length === 0
      ? `
      <tr>
        <td colspan="5" class="empty-row">کوئی آئٹم منتخب نہیں کیا گیا</td>
      </tr>
    `
      : selectedRows
          .map(([nameUrdu, sold], idx) => {
            const weightText = `${fmtWeight(sold.weight_kg)} کلو`;
            const rateText = `${fmtAmount(sold.rate)} روپے`;
            const amountText = fmtAmount(sold.amount);

            return `
      <tr>
        <td class="col-sr">${idx + 1}</td>
        <td class="col-item">${escapeHtml(nameUrdu)}</td>
        <td class="col-weight">${escapeHtml(weightText)}</td>
        <td class="col-rate">${escapeHtml(rateText)}</td>
        <td class="col-amount">${escapeHtml(amountText)}</td>
      </tr>
    `;
          })
          .join('');

  const ev = order.event || {
    partyName: '',
    mobileNumber: '',
    program: '',
    afrad: '',
    din: '',
    tareekh: '',
    eventBaraat: false,
    eventWalima: false,
    eventParty: false,
    bamaqam: '',
    advance: 0,
    totalAmount: 0,
    baqayaJaat: 0,
  };

  const totalAmount = Number(order.totalAmount ?? ev.totalAmount ?? 0);
  const advance = Number(order.advance ?? ev.advance ?? 0);
  const concessionAmount = Math.max(0, Number(order.concessionAmount ?? 0) || 0);
  const baqayaJaat = Number(
    (order.baqayaJaat ?? ev.baqayaJaat ?? totalAmount - advance - concessionAmount).toFixed(2)
  );
  const isUpdatedBill = Boolean(order.updatedBill || concessionAmount > 0);
  const updatedAtFormatted = order.updatedAt
    ? new Date(order.updatedAt).toLocaleString('en-PK', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const concessionReason = (order.concessionReason || '').trim();
  const concessionNote = (order.concessionNote || '').trim();

  const checkMark = (checked: boolean) =>
    checked ? '<span class="check-fill">✓</span>' : '';

  const billOrderNo = order.orderNumber != null ? `#${escapeHtml(String(order.orderNumber).padStart(4, '0'))}` : '';
  const billTime = order.createdAt
    ? new Date(order.createdAt).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })
    : '';

  return `<div class="bill-sheet">
    ${
      copyLabel || billOrderNo || isUpdatedBill
        ? `<div class="bill-meta-strip">
             <span class="meta-left">${billOrderNo ? `Bill: ${billOrderNo}` : ''}${billTime ? ` • ${escapeHtml(billTime)}` : ''}${isUpdatedBill ? ` <span class="meta-updated-badge">Updated Bill</span>` : ''}</span>
             ${copyLabel ? `<span class="meta-copy">${escapeHtml(copyLabel)}</span>` : ''}
           </div>`
        : ''
    }
    ${
      isUpdatedBill && (updatedAtFormatted || concessionReason || concessionNote)
        ? `<div class="updated-info-strip">
             <strong>Updated Bill</strong>${updatedAtFormatted ? ` • ${escapeHtml(updatedAtFormatted)}` : ''}${concessionReason ? ` • Reason: ${escapeHtml(concessionReason)}` : ''}${concessionNote ? ` • Note: ${escapeHtml(concessionNote)}` : ''}
           </div>`
        : ''
    }

    <!-- HEADER (BR Logo Left + BABU RAJPUT Right / Thermal Stacked) -->
    <div class="bill-header ${metrics.isThermal ? 'thermal-header' : ''} ${settings.headerAlign === 'left' ? 'align-left' : 'align-center'}">
      ${
        settings.showLogo
          ? `<div class="header-logo">${getBRLogoSvg(metrics.logoMaxHeight)}</div>`
          : ''
      }
      <div class="header-title-block">
        <div class="brand-main">${escapeHtml(BARBECUE_CENTER_META.businessNameTop)}</div>
        <div class="brand-sub">${escapeHtml(BARBECUE_CENTER_META.businessNameSub)}</div>
      </div>
    </div>

    <div class="tagline-box">${escapeHtml(BARBECUE_CENTER_META.tagline)}</div>
    <div class="contact-line">CONTACT NO: ${escapeHtml(BARBECUE_CENTER_META.contactNo)}</div>
    <div class="address-line">ایڈریس: ${escapeHtml(BARBECUE_CENTER_META.addressUrdu)}</div>

    <!-- INFO ROWS (Urdu RTL) -->
    <div class="info-section">
      <div class="info-row">
        <div class="info-field wide">
          <span class="info-label">پارٹی نام:</span>
          <span class="info-value">${escapeHtml(ev.partyName)}</span>
        </div>
        <div class="info-field narrow">
          <span class="info-label">موبائل نمبر:</span>
          <span class="info-value ltr">${escapeHtml(ev.mobileNumber)}</span>
        </div>
      </div>

      <div class="info-row">
        <div class="info-field wide">
          <span class="info-label">پروگرام:</span>
          <span class="info-value">${escapeHtml(ev.program)}</span>
        </div>
        <div class="info-field narrow">
          <span class="info-label">افراد:</span>
          <span class="info-value ltr">${escapeHtml(ev.afrad)}</span>
        </div>
      </div>

      <div class="info-row">
        <div class="info-field wide">
          <span class="info-label">دن:</span>
          <span class="info-value">${escapeHtml(ev.din)}</span>
        </div>
        <div class="info-field narrow">
          <span class="info-label">تاریخ:</span>
          <span class="info-value ltr">${escapeHtml(ev.tareekh)}</span>
        </div>
      </div>

      <div class="event-checks-row">
        <div class="check-group">
          <span class="check-box-wrap">
            <span>بارات</span>
            <span class="check-indicator">${checkMark(Boolean(ev.eventBaraat))}</span>
          </span>
          <span class="check-box-wrap">
            <span>ولیمہ</span>
            <span class="check-indicator">${checkMark(Boolean(ev.eventWalima))}</span>
          </span>
          <span class="check-box-wrap">
            <span>پارٹی</span>
            <span class="check-indicator">${checkMark(Boolean(ev.eventParty))}</span>
          </span>
        </div>
        <div class="bamaqam-wrap">
          <span class="info-label">بمقام:</span>
          <span class="info-value">${escapeHtml(ev.bamaqam)}</span>
        </div>
      </div>
    </div>

    <!-- SELECTED ITEMS TABLE -->
    <table class="items-table">
      <thead>
        <tr>
          <th class="col-sr">نمبر شمار</th>
          <th class="col-item">آئٹم نام</th>
          <th class="col-weight">وزن</th>
          <th class="col-rate">ریٹ</th>
          <th class="col-amount">رقم</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="4" class="total-row-label">ٹوٹل رقم</td>
          <td class="total-row-value">${fmtAmount(totalAmount)}</td>
        </tr>
      </tbody>
    </table>

    <!-- BOTTOM SUMMARY TABLE -->
    ${
      concessionAmount > 0
        ? `<table class="summary-table summary-table-4">
      <thead>
        <tr>
          <th>ٹوٹل رقم</th>
          <th>ایڈوانس</th>
          <th>رعایت / Concession</th>
          <th>بقایا جات</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${fmtAmount(totalAmount)}</td>
          <td>${fmtAmount(advance)}</td>
          <td>${fmtAmount(concessionAmount)}</td>
          <td>${fmtAmount(baqayaJaat)}</td>
        </tr>
      </tbody>
    </table>`
        : `<table class="summary-table">
      <thead>
        <tr>
          <th>ٹوٹل رقم</th>
          <th>ایڈوانس</th>
          <th>بقایا جات</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${fmtAmount(totalAmount)}</td>
          <td>${fmtAmount(advance)}</td>
          <td>${fmtAmount(baqayaJaat)}</td>
        </tr>
      </tbody>
    </table>`
    }

    <!-- SIGNATURE SECTION -->
    <div class="signature-section">
      <div class="signature-box">
        <div class="signature-line"></div>
        <div class="signature-label">Approved &amp; Checked by</div>
      </div>
      <div class="signature-box">
        <div class="signature-line"></div>
        <div class="signature-label">Signature</div>
      </div>
    </div>

    <!-- FOOTER NOTE -->
    <div class="footer-note-box">
      ${escapeHtml(BARBECUE_CENTER_META.footerNoteUrdu)}
    </div>
  </div>`;
}

/**
 * Generates standalone self-contained HTML for printing in the selected page size & settings.
 */
export function generateBarbecueCenterA4Html(
  order: BarbecuePrintableOrder,
  pageSizeOrSettings: BarbecueBillPageSize | BarbecuePrintSettings = 'A4'
): string {
  const settings: BarbecuePrintSettings =
    typeof pageSizeOrSettings === 'string'
      ? {
          ...getSavedBarbecuePrintSettings(),
          pageSize: pageSizeOrSettings,
        }
      : pageSizeOrSettings;

  const sizeOpt = getBarbecuePageSizeOption(settings.pageSize);
  const isTwoUp = settings.layout === '2-per-page' && sizeOpt.supportsTwoPerPage;
  const isA5TwoUp = isTwoUp && settings.pageSize === 'A5';
  const metrics = getSizeMetrics(settings.pageSize, isTwoUp, settings.logoSize);

  const pageCssSize = isA5TwoUp ? 'A5 landscape' : sizeOpt.pageCssSize;
  const pageContainerMaxWidth = isA5TwoUp ? '200mm' : sizeOpt.maxWidth;

  const bodyBillsHtml = isTwoUp
    ? `<div class="two-up-container ${isA5TwoUp ? 'two-up-horizontal' : 'two-up-vertical'}">
         <div class="two-up-slot">${buildSingleBillBodyHtml(order, settings, metrics, 'Customer Copy')}</div>
         <div class="cut-divider ${isA5TwoUp ? 'cut-vertical' : 'cut-horizontal'}"></div>
         <div class="two-up-slot">${buildSingleBillBodyHtml(order, settings, metrics, 'Kitchen / Office Copy')}</div>
       </div>`
    : `<div class="single-bill-container">${buildSingleBillBodyHtml(order, settings, metrics)}</div>`;

  return `<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BABU RAJPUT BAR BQ CENTER - ${escapeHtml(settings.pageSize)}${isTwoUp ? ' (2 Bills)' : ''} ${order.orderNumber ? `#${escapeHtml(order.orderNumber)}` : ''}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: ${pageCssSize};
      margin: ${sizeOpt.marginCss};
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #c00000;
      font-family: ${URDU_FONT_FAMILY};
      width: 100%;
    }

    .single-bill-container {
      width: 100%;
      max-width: ${pageContainerMaxWidth};
      margin: 0 auto;
    }

    /* ── 2 Bills on 1 Page Layout ── */
    .two-up-container {
      width: 100%;
      max-width: ${pageContainerMaxWidth};
      margin: 0 auto;
    }

    .two-up-vertical {
      display: flex;
      flex-direction: column;
      gap: 3mm;
    }

    .two-up-horizontal {
      display: flex;
      flex-direction: row;
      direction: ltr;
      align-items: stretch;
      gap: 3mm;
    }

    .two-up-slot {
      flex: 1;
      min-width: 0;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .cut-horizontal {
      border-top: 1.5px dashed #c00000;
      margin: 1mm 0;
      position: relative;
    }

    .cut-vertical {
      border-left: 1.5px dashed #c00000;
      margin: 0 1mm;
    }

    /* ── Bill Sheet with Safe Print Area ── */
    .bill-sheet {
      width: 100%;
      margin: 0 auto;
      padding: ${metrics.safePadTop} ${metrics.safePadSide} ${metrics.safePadBottom};
      direction: rtl;
      background: #ffffff;
      color: #c00000;
      overflow: visible !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .bill-meta-strip {
      display: flex;
      flex-direction: row;
      direction: ltr;
      justify-content: space-between;
      align-items: center;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.isCompact ? '8px' : '10px'};
      font-weight: 700;
      color: #7b0000;
      margin-bottom: 2px;
      padding-bottom: 1px;
    }

    .meta-copy {
      border: 1px solid #c00000;
      border-radius: 3px;
      padding: 0 5px;
      font-size: ${metrics.isCompact ? '7.5px' : '9px'};
      color: #c00000;
    }

    .meta-updated-badge {
      display: inline-block;
      background: #c00000;
      color: #ffffff;
      border-radius: 3px;
      padding: 0 5px;
      margin-left: 5px;
      font-size: ${metrics.isCompact ? '7.5px' : '9px'};
      font-weight: 800;
      letter-spacing: 0.2px;
    }

    .updated-info-strip {
      direction: ltr;
      text-align: center;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.isCompact ? '7.5px' : '9.5px'};
      font-weight: 700;
      color: #7b0000;
      background: #fff5f5;
      border: 1px dashed #c00000;
      border-radius: 3px;
      padding: 2px 6px;
      margin-bottom: 3px;
      line-height: 1.35;
    }

    /* ── Header (BR Logo Left + Title Right, safe from top cutting) ── */
    .bill-header {
      display: flex;
      flex-direction: row;
      direction: ltr;
      align-items: center;
      justify-content: space-between;
      gap: ${metrics.isCompact ? '6px' : '10px'};
      padding-top: 2mm;
      margin-bottom: ${metrics.isCompact ? '3px' : '6px'};
      overflow: visible !important;
    }

    .bill-header.thermal-header {
      flex-direction: column;
      gap: 3px;
      padding-top: 1.5mm;
    }

    .header-logo {
      flex: ${metrics.isThermal ? '0 0 auto' : `0 0 ${metrics.logoFlexWidth}`};
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: visible !important;
      padding-top: 1px;
    }

    .header-title-block {
      flex: 1;
      min-width: 0;
      width: 100%;
      font-family: 'Arial Black', 'Arial', Helvetica, sans-serif;
      overflow: visible !important;
    }

    .bill-header.align-center .header-title-block {
      text-align: center;
    }

    .bill-header.align-left .header-title-block {
      text-align: left;
    }

    .brand-main {
      font-size: ${metrics.brandMainSize};
      font-weight: 900;
      line-height: 1.18;
      color: #c00000;
      letter-spacing: ${metrics.isCompact ? '0.4px' : '1px'};
      border-bottom: ${metrics.isCompact ? '1.8px' : '2.5px'} solid #c00000;
      padding-top: 1px;
      padding-bottom: 2px;
      margin-bottom: 2px;
      word-break: keep-all;
    }

    .brand-sub {
      font-size: ${metrics.brandSubSize};
      font-weight: 800;
      line-height: 1.2;
      letter-spacing: ${metrics.isCompact ? '1px' : '2px'};
      color: #c00000;
      border-bottom: ${metrics.isCompact ? '1.5px' : '2px'} solid #c00000;
      padding-bottom: 2px;
    }

    .tagline-box {
      border: ${metrics.isCompact ? '1.5px' : '2px'} solid #333333;
      outline: 1px solid #c00000;
      border-radius: 3px;
      width: ${metrics.isThermal ? '98%' : '82%'};
      margin: ${metrics.isCompact ? '3px auto 3px' : '6px auto 5px'};
      padding: ${metrics.isCompact ? '2px 5px' : '3px 10px'};
      text-align: center;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.taglineSize};
      font-weight: 700;
      color: #1f1f1f;
      direction: ltr;
      line-height: 1.25;
    }

    .contact-line {
      text-align: center;
      font-family: 'Arial Black', 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.contactSize};
      font-weight: 800;
      color: #c00000;
      direction: ltr;
      letter-spacing: 0.3px;
      margin: 2px 0 1px;
      line-height: 1.25;
    }

    .address-line {
      text-align: center;
      font-size: ${metrics.addressSize};
      font-weight: 700;
      color: #8b0000;
      margin: 0 0 ${metrics.isCompact ? '4px' : '7px'};
      line-height: 1.65;
    }

    /* ── Info Rows (Urdu RTL) ── */
    .info-section {
      margin-bottom: ${metrics.isCompact ? '3px' : '6px'};
      font-size: ${metrics.infoSize};
      font-weight: 700;
      color: #c00000;
    }

    .info-row {
      display: flex;
      flex-direction: row;
      align-items: baseline;
      gap: ${metrics.infoGap};
      margin-bottom: ${metrics.infoRowMargin};
      line-height: 1.7;
    }

    .info-field {
      display: flex;
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
      min-width: 0;
    }

    .info-field.wide {
      flex: 1.3;
    }

    .info-field.narrow {
      flex: 1;
    }

    .info-label {
      white-space: nowrap;
      color: #c00000;
      font-weight: 700;
    }

    .info-value {
      flex: 1;
      border-bottom: ${metrics.isCompact ? '1.2px' : '1.8px'} solid #c00000;
      min-height: ${metrics.infoMinHeight};
      padding: 0 4px;
      color: #111111;
      font-size: ${metrics.infoSize};
      font-weight: 700;
      overflow-wrap: anywhere;
    }

    .info-value.ltr {
      direction: ltr;
      text-align: right;
      font-family: 'Arial', Helvetica, sans-serif;
    }

    .event-checks-row {
      display: flex;
      flex-direction: ${metrics.isThermal ? 'column' : 'row'};
      align-items: ${metrics.isThermal ? 'stretch' : 'center'};
      gap: ${metrics.isCompact ? '4px' : '10px'};
      margin-top: 2px;
      margin-bottom: ${metrics.isCompact ? '4px' : '7px'};
      padding-bottom: ${metrics.isCompact ? '3px' : '5px'};
      border-bottom: ${metrics.isCompact ? '1.8px' : '2.5px'} solid #c00000;
    }

    .check-group {
      display: flex;
      flex-direction: row;
      align-items: center;
      flex-wrap: wrap;
      gap: ${metrics.isCompact ? '4px' : '8px'};
      flex-shrink: 0;
    }

    .check-box-wrap {
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      gap: 3px;
      border: ${metrics.isCompact ? '1.2px' : '1.6px'} solid #c00000;
      padding: ${metrics.checkPad};
      min-width: ${metrics.isCompact ? '38px' : '62px'};
      justify-content: center;
      font-size: ${metrics.checkFontSize};
      font-weight: 700;
      color: #c00000;
      line-height: 1.65;
    }

    .check-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: ${metrics.isCompact ? '10px' : '14px'};
      height: ${metrics.isCompact ? '10px' : '14px'};
      border: 1.2px solid #c00000;
      margin-right: 1px;
      font-size: ${metrics.isCompact ? '8px' : '11px'};
      font-family: Arial, sans-serif;
      color: #111;
    }

    .check-fill {
      font-weight: 900;
      color: #c00000;
      line-height: 1;
    }

    .bamaqam-wrap {
      display: flex;
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
      flex: 1;
    }

    /* ── Items Table ── */
    table.items-table {
      width: 100%;
      border-collapse: collapse;
      border: ${metrics.isCompact ? '1.8px' : '2.4px'} solid #c00000;
      table-layout: fixed;
      margin-bottom: ${metrics.isCompact ? '4px' : '8px'};
    }

    table.items-table th {
      border: ${metrics.isCompact ? '1.2px' : '1.8px'} solid #c00000;
      color: #c00000;
      font-size: ${metrics.thSize};
      font-weight: 700;
      padding: ${metrics.isCompact ? '2px 2px' : '5px 4px'};
      text-align: center;
      line-height: 1.55;
      background: #fff;
    }

    table.items-table td {
      border: ${metrics.isCompact ? '1px' : '1.5px'} solid #c00000;
      height: ${metrics.tdHeight};
      padding: ${metrics.isCompact ? '1px 2px' : '2px 6px'};
      text-align: center;
      vertical-align: middle;
      color: #111111;
    }

    table.items-table .col-sr {
      width: 10%;
      color: #c00000;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.tdSize};
      font-weight: 800;
    }

    table.items-table .col-item {
      width: 38%;
      color: #7b0000;
      font-size: ${metrics.tdSize};
      font-weight: 700;
      text-align: center;
      line-height: 1.55;
      word-wrap: break-word;
    }

    table.items-table .col-weight {
      width: 17%;
      font-size: ${metrics.tdSize};
      font-weight: 700;
    }

    table.items-table .col-rate {
      width: 17%;
      font-size: ${metrics.tdSize};
      font-weight: 700;
    }

    table.items-table .col-amount {
      width: 18%;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.tdSize};
      font-weight: 800;
      direction: ltr;
    }

    table.items-table tr.total-row td {
      height: ${metrics.isCompact ? '24px' : '34px'};
      border-top: ${metrics.isCompact ? '1.6px' : '2.2px'} solid #c00000;
      background: #fff;
    }

    .total-row-label {
      text-align: left !important;
      padding-left: ${metrics.isCompact ? '8px' : '22px'} !important;
      color: #c00000 !important;
      font-size: ${metrics.totalLabelSize} !important;
      font-weight: 700 !important;
    }

    .total-row-value {
      font-family: 'Arial', Helvetica, sans-serif !important;
      font-size: ${metrics.totalValSize} !important;
      font-weight: 900 !important;
      color: #111111 !important;
      direction: ltr;
    }

    /* ── Bottom 3-Column Summary Table ── */
    table.summary-table {
      width: 100%;
      border-collapse: collapse;
      border: ${metrics.isCompact ? '1.8px' : '2.4px'} solid #c00000;
      table-layout: fixed;
      margin-bottom: ${metrics.isCompact ? '5px' : '8px'};
    }

    table.summary-table th {
      width: 33.33%;
      border: ${metrics.isCompact ? '1.2px' : '2px'} solid #c00000;
      color: #c00000;
      font-size: ${metrics.summaryThSize};
      font-weight: 700;
      padding: ${metrics.isCompact ? '2px 3px' : '4px 6px'};
      text-align: center;
      line-height: 1.55;
    }

    table.summary-table.summary-table-4 th {
      width: 25%;
      font-size: ${metrics.isCompact ? '8px' : '13px'};
    }

    table.summary-table td {
      height: ${metrics.summaryTdHeight};
      border: ${metrics.isCompact ? '1.2px' : '2px'} solid #c00000;
      text-align: center;
      vertical-align: middle;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: ${metrics.summaryTdSize};
      font-weight: 900;
      color: #111111;
      direction: ltr;
    }

    /* ── Signature Section ── */
    .signature-section {
      display: flex;
      flex-direction: row;
      direction: ltr;
      justify-content: space-between;
      align-items: flex-end;
      gap: ${metrics.isCompact ? '12px' : '28px'};
      margin: ${metrics.sigMarginTop} 2px ${metrics.isCompact ? '5px' : '10px'};
      font-family: 'Arial', Helvetica, sans-serif;
      color: #c00000;
      font-size: ${metrics.sigLabelSize};
      font-weight: 700;
    }

    .signature-box {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .signature-line {
      border-bottom: ${metrics.isCompact ? '1.3px' : '1.8px'} solid #c00000;
      height: ${metrics.sigLineHeight};
      width: 100%;
    }

    .signature-label {
      font-size: ${metrics.sigLabelSize};
      font-weight: 800;
      color: #c00000;
    }

    /* ── Footer Note Box ── */
    .footer-note-box {
      border: ${metrics.isCompact ? '1.6px' : '2.2px'} solid #c00000;
      border-radius: 5px;
      padding: ${metrics.footerPad};
      text-align: center;
      color: #7b0000;
      font-size: ${metrics.footerSize};
      font-weight: 700;
      line-height: 1.8;
    }

    .empty-row {
      color: #8b0000;
      font-size: ${metrics.tdSize};
      font-weight: 700;
      padding: 10px !important;
      text-align: center;
    }

    @media print {
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        background: #ffffff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .no-print {
        display: none !important;
      }
      .single-bill-container,
      .two-up-container {
        width: 100% !important;
        max-width: ${pageContainerMaxWidth} !important;
        margin: 0 auto !important;
      }
      .bill-sheet {
        padding: ${metrics.safePadTop} ${metrics.safePadSide} ${metrics.safePadBottom} !important;
        margin: 0 auto !important;
        width: 100% !important;
        overflow: visible !important;
      }
      .bill-header,
      .header-logo,
      .header-title-block {
        overflow: visible !important;
      }
    }
  </style>
</head>
<body>
  ${bodyBillsHtml}
</body>
</html>`;
}

/**
 * Opens an isolated print popup (with iframe fallback) to print the Red bill
 * using the selected page size & print settings.
 */
export function printBarbecueCenterA4Bill(
  order: BarbecuePrintableOrder,
  pageSizeOrSettings: BarbecueBillPageSize | BarbecuePrintSettings = getSavedBarbecuePrintSettings()
): void {
  const html = generateBarbecueCenterA4Html(order, pageSizeOrSettings);

  const printWin = window.open('', '_blank', 'width=940,height=1050');
  if (printWin) {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();

    const trigger = () => {
      try {
        printWin.focus();
        printWin.print();
      } catch (err) {
        console.error('[barbecue-bill] Print failed:', err);
      }
    };

    if (printWin.document.fonts && printWin.document.fonts.ready) {
      printWin.document.fonts.ready
        .then(() => setTimeout(trigger, 300))
        .catch(() => setTimeout(trigger, 650));
    } else {
      setTimeout(trigger, 750);
    }
    return;
  }

  // Fallback hidden iframe if popups are blocked
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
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

  const printFromFrame = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2500);
    }
  };

  setTimeout(printFromFrame, 800);
}

/**
 * Preview & Print modal — select Page Size, 1/2 Bills per page, Logo Show/Hide,
 * Logo Size, Header Alignment, preview live, and print with zero cutting.
 */
export const BarbecueCenterA4Preview: React.FC<{
  order: BarbecuePrintableOrder;
  onClose?: () => void;
  footerContent?: React.ReactNode;
}> = ({ order, onClose, footerContent }) => {
  const [settings, setSettings] = useState<BarbecuePrintSettings>(() =>
    getSavedBarbecuePrintSettings()
  );
  const [showAdvanced, setShowAdvanced] = useState(false);

  const updateSettings = (patch: Partial<BarbecuePrintSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveBarbecuePrintSettings(next);
  };

  const selectedOpt = getBarbecuePageSizeOption(settings.pageSize);
  const effectiveTwoUp = settings.layout === '2-per-page' && selectedOpt.supportsTwoPerPage;
  const html = generateBarbecueCenterA4Html(order, settings);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="flex max-h-[96vh] w-full max-w-[1000px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-[#c00000] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm">
              Bill Preview — BABU RAJPUT BAR BQ CENTER
            </span>
            {order.orderNumber != null && (
              <span className="rounded bg-white/20 px-2 py-0.5 text-[11px] font-bold">
                #{String(order.orderNumber).padStart(4, '0')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-white/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Print Settings</span>
            </button>
            <button
              type="button"
              onClick={() => printBarbecueCenterA4Bill(order, settings)}
              className="flex items-center gap-1.5 rounded-lg bg-white px-4 py-1.5 text-xs font-extrabold text-[#c00000] shadow hover:bg-red-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print ({settings.pageSize}{effectiveTwoUp ? ' • 2 Bills' : ''})</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex items-center gap-1 rounded-lg border border-white/40 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Close</span>
              </button>
            )}
          </div>
        </div>

        {/* Page Size Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-bold text-[#c00000]">Paper Size:</span>
            {BARBECUE_PAGE_SIZES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ pageSize: opt.id })}
                className={`rounded-md border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  settings.pageSize === opt.id
                    ? 'border-[#c00000] bg-[#c00000] text-white shadow-sm'
                    : 'border-red-300 bg-white text-[#c00000] hover:bg-red-100'
                }`}
              >
                {opt.id}
              </button>
            ))}

            {selectedOpt.supportsTwoPerPage && (
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    layout: settings.layout === '2-per-page' ? '1-per-page' : '2-per-page',
                  })
                }
                className={`ml-2 rounded-md border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  settings.layout === '2-per-page'
                    ? 'border-emerald-700 bg-emerald-600 text-white shadow-sm'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {settings.layout === '2-per-page' ? '✓ 2 Bills / Page' : '2 Bills / Page'}
              </button>
            )}
          </div>

          <span className="text-[11px] font-semibold text-slate-600">
            <strong className="text-slate-900">{selectedOpt.label}</strong> ({selectedOpt.previewHint})
          </span>
        </div>

        {/* Expandable Print Settings Bar */}
        {showAdvanced && (
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showLogo}
                onChange={(e) => updateSettings({ showLogo: e.target.checked })}
                className="h-4 w-4 accent-[#c00000]"
              />
              <span>Show BR Logo</span>
            </label>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Logo Size:</span>
              {(['small', 'medium', 'large'] as BarbecueLogoSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updateSettings({ logoSize: sz })}
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold capitalize cursor-pointer ${
                    settings.logoSize === sz
                      ? 'border-[#c00000] bg-[#c00000] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Header Align:</span>
              {(['center', 'left'] as BarbecueHeaderAlign[]).map((al) => (
                <button
                  key={al}
                  type="button"
                  onClick={() => updateSettings({ headerAlign: al })}
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold capitalize cursor-pointer ${
                    settings.headerAlign === al
                      ? 'border-[#c00000] bg-[#c00000] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {al}
                </button>
              ))}
            </div>
          </div>
        )}

        <iframe
          key={`${settings.pageSize}-${settings.layout}-${settings.showLogo}-${settings.logoSize}-${settings.headerAlign}-${order.concessionAmount ?? 0}-${order.updatedAt ?? 0}-${order.advance}`}
          title={`BBQ ${settings.pageSize} Bill Preview`}
          srcDoc={html}
          className={`${footerContent ? 'h-[62vh]' : 'h-[74vh]'} w-full border-0 bg-slate-100`}
        />
        {footerContent}
      </div>
    </div>
  );
};

export default BarbecueCenterA4Preview;
