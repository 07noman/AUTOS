/**
 * BarbecueCenterA4Bill — Exact A4 RTL Red (#c00000) Bill Template
 *
 * Equivalent of bills/barbecue_center_a4.blade.php in this React/TypeScript app.
 * Matches the Babu Rajput Bar BQ Center printed bill pad reference image.
 * Used ONLY when user.email === 'brbarbequecenter@gmail.com' AND custom_bill_enabled === 1.
 */

import React from 'react';
import {
  BARBECUE_CENTER_ITEMS,
  BARBECUE_CENTER_META,
  URDU_FONT_FAMILY,
  type BarbecueOrderPayload,
} from '@/config/barbecueItems';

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
 * Generates exact inline SVG matching the BR house-roof + skewers logo from the reference image.
 */
export function getBRLogoSvg(width = 165, height = 86): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 112" width="${width}" height="${height}" aria-label="BR Logo">
    <!-- Red Roof Arch -->
    <polygon points="10,36 110,8 210,36 200,39 110,16 20,39" fill="#c00000" />
    <!-- Outlined Serif BR -->
    <text x="58" y="88" font-family="Georgia, 'Times New Roman', serif" font-size="68" font-weight="bold"
      fill="#ffffff" stroke="#c00000" stroke-width="3.2" letter-spacing="2">BR</text>
    <!-- Diagonal Grill Fork / Skewers accent -->
    <g stroke="#c00000" stroke-width="3" stroke-linecap="round">
      <line x1="126" y1="88" x2="188" y2="54" />
      <line x1="136" y1="92" x2="196" y2="62" />
    </g>
    <g fill="#c00000">
      <polygon points="122,94 148,79 144,72 118,88" />
    </g>
  </svg>`;
}

/**
 * Generates standalone self-contained HTML for exact A4 printing.
 */
export function generateBarbecueCenterA4Html(order: BarbecueOrderPayload): string {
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

  // Always render all 16 rows in exact hardcoded order with exact Urdu names
  const rowsHtml = BARBECUE_CENTER_ITEMS.map((item) => {
    const sold = soldMap.get(item.name_urdu);
    const hasSale = sold && sold.weight_kg > 0;
    const weightText = hasSale ? `${fmtWeight(sold.weight_kg)} کلو` : '';
    const rateText = hasSale ? `${fmtAmount(sold.rate)} روپے` : '';
    const amountText = hasSale ? fmtAmount(sold.amount) : '';

    return `
      <tr>
        <td class="col-sr">${item.id}</td>
        <td class="col-item">${escapeHtml(item.name_urdu)}</td>
        <td class="col-weight">${escapeHtml(weightText)}</td>
        <td class="col-rate">${escapeHtml(rateText)}</td>
        <td class="col-amount">${escapeHtml(amountText)}</td>
      </tr>
    `;
  }).join('');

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
  const baqayaJaat = Number(order.baqayaJaat ?? ev.baqayaJaat ?? totalAmount - advance);

  const checkMark = (checked: boolean) =>
    checked ? '<span class="check-fill">✓</span>' : '';

  return `<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>BABU RAJPUT BAR BQ CENTER - A4 Bill ${order.orderNumber ? `#${escapeHtml(order.orderNumber)}` : ''}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm;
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
    }

    .bill-sheet {
      width: 100%;
      max-width: 194mm;
      margin: 0 auto;
      padding: 4mm 3mm 3mm;
      direction: rtl;
      background: #fff;
      color: #c00000;
    }

    /* ── Header (visual matches image: BR logo left, title right) ── */
    .bill-header {
      display: flex;
      flex-direction: row;
      direction: ltr;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 6px;
    }

    .header-logo {
      flex: 0 0 185px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .header-title-block {
      flex: 1;
      text-align: center;
      font-family: 'Arial Black', 'Arial', Helvetica, sans-serif;
    }

    .brand-main {
      font-size: 38px;
      font-weight: 900;
      line-height: 1.02;
      color: #c00000;
      letter-spacing: 1px;
      border-bottom: 2.5px solid #c00000;
      padding-bottom: 3px;
      margin-bottom: 3px;
    }

    .brand-sub {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 2px;
      color: #c00000;
      border-bottom: 2px solid #c00000;
      padding-bottom: 3px;
    }

    .tagline-box {
      border: 2px solid #333333;
      outline: 1px solid #c00000;
      border-radius: 3px;
      width: 78%;
      margin: 6px auto 5px;
      padding: 3px 10px;
      text-align: center;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: 13.5px;
      font-weight: 700;
      color: #1f1f1f;
      direction: ltr;
    }

    .contact-line {
      text-align: center;
      font-family: 'Arial Black', 'Arial', Helvetica, sans-serif;
      font-size: 15.5px;
      font-weight: 800;
      color: #c00000;
      direction: ltr;
      letter-spacing: 0.4px;
      margin: 3px 0 2px;
    }

    .address-line {
      text-align: center;
      font-size: 16px;
      font-weight: 700;
      color: #8b0000;
      margin: 0 0 8px;
      line-height: 1.7;
    }

    /* ── Info Rows (RTL) ── */
    .info-section {
      margin-bottom: 6px;
      font-size: 13.5px;
      font-weight: 700;
      color: #c00000;
    }

    .info-row {
      display: flex;
      flex-direction: row;
      align-items: baseline;
      gap: 12px;
      margin-bottom: 5px;
      line-height: 1.8;
    }

    .info-field {
      display: flex;
      flex-direction: row;
      align-items: baseline;
      gap: 6px;
    }

    .info-field.wide {
      flex: 1.35;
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
      border-bottom: 1.8px solid #c00000;
      min-height: 22px;
      padding: 0 6px;
      color: #111111;
      font-size: 13.5px;
      font-weight: 700;
    }

    .info-value.ltr {
      direction: ltr;
      text-align: right;
      font-family: 'Arial', Helvetica, sans-serif;
    }

    .event-checks-row {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 10px;
      margin-top: 4px;
      margin-bottom: 7px;
      padding-bottom: 5px;
      border-bottom: 2.5px solid #c00000;
    }

    .check-group {
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .check-box-wrap {
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      gap: 4px;
      border: 1.6px solid #c00000;
      padding: 1px 8px;
      min-width: 62px;
      justify-content: center;
      font-size: 12.5px;
      font-weight: 700;
      color: #c00000;
      line-height: 1.7;
    }

    .check-indicator {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      border: 1.2px solid #c00000;
      margin-right: 2px;
      font-size: 11px;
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
      gap: 6px;
      flex: 1;
    }

    /* ── Main 16-Row Items Table ── */
    table.items-table {
      width: 100%;
      border-collapse: collapse;
      border: 2.4px solid #c00000;
      table-layout: fixed;
      margin-bottom: 8px;
    }

    table.items-table th {
      border: 1.8px solid #c00000;
      color: #c00000;
      font-size: 14.5px;
      font-weight: 700;
      padding: 5px 4px;
      text-align: center;
      line-height: 1.6;
      background: #fff;
    }

    table.items-table td {
      border: 1.5px solid #c00000;
      height: 31px;
      padding: 2px 6px;
      text-align: center;
      vertical-align: middle;
      color: #111111;
    }

    table.items-table .col-sr {
      width: 9%;
      color: #c00000;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: 14px;
      font-weight: 800;
    }

    table.items-table .col-item {
      width: 39%;
      color: #7b0000;
      font-size: 14px;
      font-weight: 700;
      text-align: center;
      line-height: 1.55;
    }

    table.items-table .col-weight {
      width: 18%;
      font-size: 13px;
      font-weight: 700;
    }

    table.items-table .col-rate {
      width: 16%;
      font-size: 13px;
      font-weight: 700;
    }

    table.items-table .col-amount {
      width: 18%;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: 14.5px;
      font-weight: 800;
      direction: ltr;
    }

    table.items-table tr.total-row td {
      height: 36px;
      border-top: 2.2px solid #c00000;
      background: #fff;
    }

    .total-row-label {
      text-align: left !important;
      padding-left: 22px !important;
      color: #c00000 !important;
      font-size: 16px !important;
      font-weight: 700 !important;
    }

    .total-row-value {
      font-family: 'Arial', Helvetica, sans-serif !important;
      font-size: 17px !important;
      font-weight: 900 !important;
      color: #111111 !important;
      direction: ltr;
    }

    /* ── Bottom 3-Column Summary Table ── */
    table.summary-table {
      width: 100%;
      border-collapse: collapse;
      border: 2.4px solid #c00000;
      table-layout: fixed;
      margin-bottom: 10px;
    }

    table.summary-table th {
      width: 33.33%;
      border: 2px solid #c00000;
      color: #c00000;
      font-size: 16px;
      font-weight: 700;
      padding: 4px 6px;
      text-align: center;
      line-height: 1.65;
    }

    table.summary-table td {
      height: 46px;
      border: 2px solid #c00000;
      text-align: center;
      vertical-align: middle;
      font-family: 'Arial', Helvetica, sans-serif;
      font-size: 18px;
      font-weight: 900;
      color: #111111;
      direction: ltr;
    }

    /* ── Footer Note Box ── */
    .footer-note-box {
      border: 2.2px solid #c00000;
      border-radius: 6px;
      padding: 7px 12px;
      text-align: center;
      color: #7b0000;
      font-size: 13px;
      font-weight: 700;
      line-height: 1.9;
    }

    @media print {
      html, body {
        width: 210mm;
      }
      .no-print {
        display: none !important;
      }
      .bill-sheet {
        padding: 0;
        max-width: none;
      }
    }
  </style>
</head>
<body>
  <div class="bill-sheet">
    <!-- HEADER -->
    <div class="bill-header">
      <div class="header-logo">
        ${getBRLogoSvg(175, 88)}
      </div>
      <div class="header-title-block">
        <div class="brand-main">${escapeHtml(BARBECUE_CENTER_META.businessNameTop)}</div>
        <div class="brand-sub">${escapeHtml(BARBECUE_CENTER_META.businessNameSub)}</div>
      </div>
    </div>

    <div class="tagline-box">${escapeHtml(BARBECUE_CENTER_META.tagline)}</div>
    <div class="contact-line">CONTACT NO: ${escapeHtml(BARBECUE_CENTER_META.contactNo)}</div>
    <div class="address-line">ایڈریس: ${escapeHtml(BARBECUE_CENTER_META.addressUrdu)}</div>

    <!-- INFO ROWS -->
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

    <!-- 16-ROW ITEMS TABLE -->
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

    <!-- BOTTOM 3-COLUMN SUMMARY TABLE -->
    <table class="summary-table">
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
    </table>

    <!-- FOOTER NOTE -->
    <div class="footer-note-box">
      ${escapeHtml(BARBECUE_CENTER_META.footerNoteUrdu)}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Opens an isolated print iframe (with popup fallback) to print the exact Red A4 bill.
 */
export function printBarbecueCenterA4Bill(order: BarbecueOrderPayload): void {
  const html = generateBarbecueCenterA4Html(order);

  // Use popup window first for reliable A4 print preview across browsers
  const printWin = window.open('', '_blank', 'width=900,height=1050');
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

    // Wait for Google Fonts (Noto Nastaliq Urdu) to load before printing
    if (printWin.document.fonts && printWin.document.fonts.ready) {
      printWin.document.fonts.ready
        .then(() => setTimeout(trigger, 250))
        .catch(() => setTimeout(trigger, 600));
    } else {
      setTimeout(trigger, 700);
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
      setTimeout(() => iframe.remove(), 2000);
    }
  };

  setTimeout(printFromFrame, 750);
}

/**
 * Optional inline preview component for viewing the A4 bill inside the app before printing.
 */
export const BarbecueCenterA4Preview: React.FC<{
  order: BarbecueOrderPayload;
  onClose?: () => void;
}> = ({ order, onClose }) => {
  const html = generateBarbecueCenterA4Html(order);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[95vh] w-full max-w-[900px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b bg-[#c00000] px-4 py-3 text-white">
          <span className="font-bold text-sm">
            A4 Bill Preview — BABU RAJPUT BAR BQ CENTER
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => printBarbecueCenterA4Bill(order)}
              className="rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-[#c00000] hover:bg-red-50 cursor-pointer"
            >
              Print A4 Bill
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                Close
              </button>
            )}
          </div>
        </div>
        <iframe
          title="BBQ A4 Bill Preview"
          srcDoc={html}
          className="h-[80vh] w-full border-0 bg-white"
        />
      </div>
    </div>
  );
};

export default BarbecueCenterA4Preview;
