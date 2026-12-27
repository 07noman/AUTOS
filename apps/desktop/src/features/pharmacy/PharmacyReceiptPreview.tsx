/**
 * Pharmacy-Specific Receipt Preview & Thermal Print Service
 *
 * Strictly scoped to the Pharmacy module — does NOT modify or affect any other
 * module (Auto Care, Retail, Restaurant, Mart, etc.).
 * Supports 80mm, 58mm, and A4 paper sizes with sharp monochrome thermal output.
 */
import type { PharmacySettingsConfig } from './pharmacyData';

export interface PharmacyReceiptItem {
  name: string;
  unit?: string;
  quantity: number;
  price: number;
  total: number;
}

export interface PharmacyReceiptData {
  orderNumber: string;
  date?: number | string | Date;
  cashierName?: string;
  customerName?: string;
  customerPhone?: string;
  items: PharmacyReceiptItem[];
  subtotal: number;
  discount?: number;
  tax?: number;
  taxRatePercent?: number;
  total: number;
  paymentMethod?: string;
  amountPaid?: number;
  change?: number;
  currency?: string;
}

export const SAMPLE_PHARMACY_RECEIPT: PharmacyReceiptData = {
  orderNumber: 'PH-0042',
  date: new Date(),
  cashierName: 'Pharmacist',
  customerName: 'Walk-in Customer',
  customerPhone: '',
  items: [
    { name: 'Panadol 500mg', unit: 'Strip', quantity: 2, price: 200, total: 400 },
    { name: 'Amoxil 500mg', unit: 'Capsule', quantity: 10, price: 15, total: 150 },
    { name: 'Gaviscon Syrup', unit: 'Bottle', quantity: 1, price: 230, total: 230 },
  ],
  subtotal: 780,
  discount: 0,
  tax: 0,
  taxRatePercent: 0,
  total: 780,
  paymentMethod: 'Cash',
  amountPaid: 1000,
  change: 220,
  currency: 'Rs.',
};

function escapeHtml(str: string | undefined | null): string {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtMoney(val: number | undefined): string {
  const num = Number(val || 0);
  return num % 1 === 0
    ? num.toLocaleString('en-US')
    : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateParts(input?: number | string | Date): { dateStr: string; timeStr: string } {
  try {
    const d = input ? new Date(input) : new Date();
    if (Number.isNaN(d.getTime())) return { dateStr: String(input || ''), timeStr: '' };
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return { dateStr: `${yyyy}-${mm}-${dd}`, timeStr: `${hh}:${min}` };
  } catch {
    return { dateStr: '', timeStr: '' };
  }
}

function splitNonEmptyLines(text?: string | null): string[] {
  if (!text) return [];
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Resizes and compresses an uploaded logo image client-side so it prints sharply
 * on 80mm / 58mm thermal printers and stays lightweight in the database.
 */
export async function processPharmacyLogoFile(
  file: File,
  maxWidth = 320
): Promise<{ valid: boolean; dataUrl?: string; error?: string }> {
  if (!file.type.startsWith('image/')) {
    return { valid: false, error: 'Please select a valid image file (PNG, JPG, WebP, or SVG).' };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { valid: false, error: 'Logo file must be smaller than 5 MB.' };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ valid: false, error: 'Failed to read image file.' });
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve({ valid: false, error: 'Could not decode image file.' });
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ valid: true, dataUrl: src });
            return;
          }
          // White background so transparent PNGs print cleanly on thermal paper
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve({ valid: true, dataUrl: canvas.toDataURL('image/png') });
        } catch {
          resolve({ valid: true, dataUrl: src });
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Generates self-contained thermal-ready HTML for Pharmacy receipts.
 * Empty fields are omitted cleanly — zero blank lines, zero broken images.
 */
export function generatePharmacyReceiptHtml(
  data: PharmacyReceiptData,
  settings: PharmacySettingsConfig
): string {
  const is58 = settings.printerType === 'thermal_58mm';
  const isA4 = settings.printerType === 'a4';
  const paperWidth = is58 ? '58mm' : isA4 ? '210mm' : '80mm';
  const logoMaxW = is58 ? '34mm' : isA4 ? '55mm' : '45mm';
  const currency = data.currency || settings.currency || 'Rs.';

  const { dateStr, timeStr } = formatDateParts(data.date);
  const storeName = (settings.pharmacyName || '').trim();
  const slogan = (settings.tagline || '').trim();
  const dlNumber = (settings.drugLicenseNumber || '').trim();
  const strn = (settings.taxRegistrationNumber || '').trim();
  const phone = (settings.phone || '').trim();
  const email = (settings.email || '').trim();
  const address = (settings.address || '').trim();
  const headerLines = splitNonEmptyLines(settings.receiptHeader);
  const footerLines = splitNonEmptyLines(settings.receiptFooter);
  const providerLines = splitNonEmptyLines(settings.providerDetails);
  const logoUrl = (settings.logoUrl || '').trim();

  const items = Array.isArray(data.items) ? data.items : [];
  const discount = Number(data.discount || 0);
  const tax = Number(data.tax || 0);
  const paymentMethod = (data.paymentMethod || 'Cash').trim();
  const amountPaid = Number(data.amountPaid ?? data.total ?? 0);
  const change = Number(data.change ?? 0);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Pharmacy Receipt ${escapeHtml(data.orderNumber)}</title>
  <style>
    @page {
      size: ${isA4 ? 'A4' : `${paperWidth} auto`};
      margin: ${isA4 ? '12mm' : '0'};
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }
    body {
      background: #fff;
      color: #000 !important;
      font-family: 'Courier New', Courier, monospace !important;
      font-size: ${is58 ? '10px' : isA4 ? '13px' : '11.5px'};
      font-weight: 600;
      line-height: 1.3;
      width: ${paperWidth};
      max-width: ${paperWidth};
      padding: ${is58 ? '2mm' : isA4 ? '6mm' : '2.5mm 3mm'};
      margin: 0 auto;
      overflow-x: hidden;
    }
    .header {
      text-align: center;
      margin-bottom: 4px;
    }
    .logo {
      display: block;
      max-width: ${logoMaxW};
      max-height: ${is58 ? '18mm' : '22mm'};
      width: auto;
      height: auto;
      margin: 0 auto 4px auto;
      object-fit: contain;
      filter: contrast(1.15) brightness(0.95);
    }
    .store-name {
      font-size: ${is58 ? '13px' : isA4 ? '20px' : '15px'};
      font-weight: 800;
      line-height: 1.2;
      margin-bottom: 2px;
      word-break: break-word;
    }
    .slogan {
      font-size: ${is58 ? '9px' : '10.5px'};
      font-weight: 600;
      margin-bottom: 2px;
      word-break: break-word;
    }
    .info-line {
      font-size: ${is58 ? '9px' : '10.5px'};
      line-height: 1.28;
      word-break: break-word;
    }
    .dashed {
      border: none;
      border-top: 1.2px dashed #000;
      width: 100%;
      margin: 5px 0;
      height: 0;
    }
    .double-dashed {
      border: none;
      border-top: 2px dashed #000;
      width: 100%;
      margin: 5px 0;
      height: 0;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      width: 100%;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      gap: 6px;
    }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      font-size: ${is58 ? '9.5px' : '11px'};
    }
    th {
      font-weight: 800;
      border-bottom: 1.2px solid #000;
      padding-bottom: 2px;
    }
    td {
      padding: 2.5px 0 1.5px 0;
      vertical-align: top;
    }
    .col-name { width: 44%; text-align: left; word-break: break-word; }
    .col-qty { width: 12%; text-align: center; white-space: nowrap; }
    .col-price { width: 22%; text-align: right; white-space: nowrap; }
    .col-amount { width: 22%; text-align: right; font-weight: 700; white-space: nowrap; }
    .unit-tag { font-size: 9px; font-weight: 600; }
    .total-row {
      display: flex;
      justify-content: space-between;
      padding: 1.5px 0;
      font-size: ${is58 ? '10px' : '11.5px'};
    }
    .grand-total {
      font-size: ${is58 ? '13px' : '14.5px'};
      font-weight: 800;
      padding: 2.5px 0;
    }
    .footer {
      text-align: center;
      font-size: ${is58 ? '9px' : '10px'};
      line-height: 1.35;
      margin-top: 4px;
      word-break: break-word;
    }
    .provider {
      text-align: center;
      font-size: ${is58 ? '8.5px' : '9.5px'};
      line-height: 1.3;
      margin-top: 5px;
      word-break: break-word;
    }
  </style>
</head>
<body>
  <div class="header">
    ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" class="logo" alt="" onerror="this.style.display='none'" />` : ''}
    ${storeName ? `<div class="store-name">${escapeHtml(storeName)}</div>` : ''}
    ${slogan ? `<div class="slogan">${escapeHtml(slogan)}</div>` : ''}
    ${dlNumber ? `<div class="info-line">DL #: ${escapeHtml(dlNumber)}</div>` : ''}
    ${strn ? `<div class="info-line">STRN: ${escapeHtml(strn)}</div>` : ''}
    ${phone ? `<div class="info-line">Ph: ${escapeHtml(phone)}</div>` : ''}
    ${email ? `<div class="info-line">Email: ${escapeHtml(email)}</div>` : ''}
    ${address ? `<div class="info-line">${escapeHtml(address)}</div>` : ''}
    ${headerLines.map((l) => `<div class="info-line">${escapeHtml(l)}</div>`).join('')}
  </div>

  <div class="dashed"></div>

  <div>
    <div class="meta-row"><span>Invoice #</span><span>${escapeHtml(data.orderNumber)}</span></div>
    ${dateStr ? `<div class="meta-row"><span>Date</span><span>${escapeHtml(dateStr)}${timeStr ? ` ${escapeHtml(timeStr)}` : ''}</span></div>` : ''}
    ${data.cashierName ? `<div class="meta-row"><span>Cashier</span><span>${escapeHtml(data.cashierName)}</span></div>` : ''}
    ${data.customerName ? `<div class="meta-row"><span>Customer</span><span>${escapeHtml(data.customerName)}</span></div>` : ''}
    ${data.customerPhone ? `<div class="meta-row"><span>Phone</span><span>${escapeHtml(data.customerPhone)}</span></div>` : ''}
  </div>

  <div class="dashed"></div>

  ${
    is58
      ? items
          .map(
            (it) => `
          <div style="padding: 2px 0;">
            <div style="font-weight:700;word-break:break-word;">${escapeHtml(it.name)}${it.unit ? ` <span class="unit-tag">(${escapeHtml(it.unit)})</span>` : ''}</div>
            <div style="display:flex;justify-content:space-between;font-size:9.5px;">
              <span>${it.quantity} x ${fmtMoney(it.price)}</span>
              <span style="font-weight:700;">${fmtMoney(it.total)}</span>
            </div>
          </div>`
          )
          .join('')
      : `<table>
          <thead>
            <tr>
              <th class="col-name">Item</th>
              <th class="col-qty">Qty</th>
              <th class="col-price">Rate</th>
              <th class="col-amount">Total</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (it) => `
              <tr>
                <td class="col-name">${escapeHtml(it.name)}${it.unit ? `<div class="unit-tag">${escapeHtml(it.unit)}</div>` : ''}</td>
                <td class="col-qty">${it.quantity}</td>
                <td class="col-price">${fmtMoney(it.price)}</td>
                <td class="col-amount">${fmtMoney(it.total)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>`
  }

  <div class="dashed"></div>

  <div>
    <div class="total-row"><span>Subtotal</span><span>${escapeHtml(currency)} ${fmtMoney(data.subtotal)}</span></div>
    ${discount > 0 ? `<div class="total-row"><span>Discount</span><span>-${escapeHtml(currency)} ${fmtMoney(discount)}</span></div>` : ''}
    ${tax > 0 ? `<div class="total-row"><span>Tax${data.taxRatePercent ? ` (${data.taxRatePercent}%)` : ''}</span><span>${escapeHtml(currency)} ${fmtMoney(tax)}</span></div>` : ''}
    <div class="double-dashed"></div>
    <div class="total-row grand-total"><span>TOTAL</span><span>${escapeHtml(currency)} ${fmtMoney(data.total)}</span></div>
    <div class="dashed"></div>
    <div class="total-row"><span>Payment</span><span>${escapeHtml(paymentMethod)}</span></div>
    ${paymentMethod.toLowerCase() !== 'credit' ? `<div class="total-row"><span>Paid</span><span>${escapeHtml(currency)} ${fmtMoney(amountPaid)}</span></div>` : ''}
    ${paymentMethod.toLowerCase() === 'cash' && change > 0 ? `<div class="total-row"><span>Change</span><span>${escapeHtml(currency)} ${fmtMoney(change)}</span></div>` : ''}
  </div>

  ${
    footerLines.length > 0 || providerLines.length > 0
      ? `<div class="dashed"></div>`
      : ''
  }

  ${
    footerLines.length > 0
      ? `<div class="footer">${footerLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>`
      : ''
  }

  ${
    providerLines.length > 0
      ? `<div class="provider">${providerLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>`
      : ''
  }

  ${isA4 ? '' : '<div style="height:8mm;"></div>'}
</body>
</html>`;
}

/**
 * Prints a Pharmacy receipt via an isolated hidden iframe so no global app styles
 * or other modules are affected. Waits for the logo image (if any) to load first.
 */
export async function printPharmacyThermalReceipt(
  data: PharmacyReceiptData,
  settings: PharmacySettingsConfig
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const html = generatePharmacyReceiptHtml(data, settings);

  const oldFrame = document.getElementById('pharmacy-receipt-print-frame');
  if (oldFrame) {
    try { oldFrame.remove(); } catch {}
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'pharmacy-receipt-print-frame';
  iframe.setAttribute('title', 'Pharmacy Receipt Print');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '100vw';
  iframe.style.height = '100vh';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-99999';
  document.body.appendChild(iframe);

  let printed = false;
  const runPrint = () => {
    if (printed) return;
    printed = true;
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.focus();
        win.print();
      } else {
        window.print();
      }
    } catch {
      window.print();
    }
  };

  try {
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      window.print();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    const imgs = doc.images;
    if (imgs && imgs.length > 0) {
      let done = 0;
      const check = () => {
        done += 1;
        if (done >= imgs.length) window.setTimeout(runPrint, 60);
      };
      for (let i = 0; i < imgs.length; i += 1) {
        if (imgs[i].complete) {
          done += 1;
        } else {
          imgs[i].onload = check;
          imgs[i].onerror = check;
        }
      }
      if (done >= imgs.length) {
        window.setTimeout(runPrint, 60);
      } else {
        window.setTimeout(runPrint, 500);
      }
    } else {
      window.setTimeout(runPrint, 60);
    }
  } catch {
    window.print();
  }

  window.setTimeout(() => {
    try { iframe.remove(); } catch {}
  }, 45000);
}

interface PharmacyReceiptPreviewProps {
  settings: PharmacySettingsConfig;
  data?: PharmacyReceiptData;
}

/**
 * Live thermal receipt preview component for Pharmacy Settings.
 * Updates instantaneously as the user edits branding fields or uploads a logo.
 */
export function PharmacyReceiptPreview({
  settings,
  data = SAMPLE_PHARMACY_RECEIPT,
}: PharmacyReceiptPreviewProps) {
  const is58 = settings.printerType === 'thermal_58mm';
  const currency = data.currency || settings.currency || 'Rs.';
  const { dateStr, timeStr } = formatDateParts(data.date);

  const storeName = (settings.pharmacyName || '').trim();
  const slogan = (settings.tagline || '').trim();
  const dlNumber = (settings.drugLicenseNumber || '').trim();
  const strn = (settings.taxRegistrationNumber || '').trim();
  const phone = (settings.phone || '').trim();
  const email = (settings.email || '').trim();
  const address = (settings.address || '').trim();
  const headerLines = splitNonEmptyLines(settings.receiptHeader);
  const footerLines = splitNonEmptyLines(settings.receiptFooter);
  const providerLines = splitNonEmptyLines(settings.providerDetails);
  const logoUrl = (settings.logoUrl || '').trim();

  return (
    <div
      className="mx-auto bg-white text-black border border-slate-300 shadow-md transition-all"
      style={{
        width: is58 ? '58mm' : '80mm',
        maxWidth: '100%',
        padding: is58 ? '3mm 2.5mm' : '4mm 3.5mm',
        fontFamily: "'Courier New', Courier, monospace",
        fontSize: is58 ? '10px' : '11px',
        lineHeight: 1.3,
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div className="text-center mb-1.5">
        {logoUrl && (
          <img
            src={logoUrl}
            alt="Store Logo"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            style={{
              display: 'block',
              margin: '0 auto 5px auto',
              maxWidth: is58 ? '34mm' : '45mm',
              maxHeight: is58 ? '18mm' : '22mm',
              width: 'auto',
              height: 'auto',
              objectFit: 'contain',
              filter: 'contrast(1.15) brightness(0.95)',
            }}
          />
        )}
        {storeName && (
          <div
            className="font-extrabold break-words"
            style={{ fontSize: is58 ? '12.5px' : '14.5px', lineHeight: 1.2 }}
          >
            {storeName}
          </div>
        )}
        {slogan && (
          <div className="font-semibold break-words mt-0.5" style={{ fontSize: is58 ? '9px' : '10px' }}>
            {slogan}
          </div>
        )}
        {dlNumber && (
          <div className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            DL #: {dlNumber}
          </div>
        )}
        {strn && (
          <div className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            STRN: {strn}
          </div>
        )}
        {phone && (
          <div className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            Ph: {phone}
          </div>
        )}
        {email && (
          <div className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            Email: {email}
          </div>
        )}
        {address && (
          <div className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            {address}
          </div>
        )}
        {headerLines.map((line, i) => (
          <div key={i} className="font-semibold break-words" style={{ fontSize: is58 ? '9px' : '10px' }}>
            {line}
          </div>
        ))}
      </div>

      <div style={{ borderTop: '1.2px dashed #000', margin: '5px 0' }} />

      {/* Meta */}
      <div className="space-y-0.5 font-semibold" style={{ fontSize: is58 ? '9px' : '10px' }}>
        <div className="flex justify-between gap-2">
          <span>Invoice #</span>
          <span>{data.orderNumber}</span>
        </div>
        {dateStr && (
          <div className="flex justify-between gap-2">
            <span>Date</span>
            <span>
              {dateStr}
              {timeStr ? ` ${timeStr}` : ''}
            </span>
          </div>
        )}
        {data.cashierName && (
          <div className="flex justify-between gap-2">
            <span>Cashier</span>
            <span>{data.cashierName}</span>
          </div>
        )}
        {data.customerName && (
          <div className="flex justify-between gap-2">
            <span>Customer</span>
            <span className="truncate">{data.customerName}</span>
          </div>
        )}
      </div>

      <div style={{ borderTop: '1.2px dashed #000', margin: '5px 0' }} />

      {/* Items */}
      {is58 ? (
        <div className="space-y-1.5">
          {data.items.map((it, idx) => (
            <div key={idx}>
              <div className="font-bold break-words">
                {it.name} {it.unit ? <span className="font-semibold text-[8.5px]">({it.unit})</span> : null}
              </div>
              <div className="flex justify-between font-semibold text-[9.5px]">
                <span>
                  {it.quantity} x {fmtMoney(it.price)}
                </span>
                <span className="font-bold">{fmtMoney(it.total)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <table className="w-full" style={{ tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: '10.5px' }}>
          <thead>
            <tr style={{ borderBottom: '1.2px solid #000' }}>
              <th className="text-left font-extrabold pb-0.5" style={{ width: '44%' }}>
                Item
              </th>
              <th className="text-center font-extrabold pb-0.5" style={{ width: '12%' }}>
                Qty
              </th>
              <th className="text-right font-extrabold pb-0.5" style={{ width: '22%' }}>
                Rate
              </th>
              <th className="text-right font-extrabold pb-0.5" style={{ width: '22%' }}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((it, idx) => (
              <tr key={idx} className="align-top font-semibold">
                <td className="py-0.5 break-words">
                  <div>{it.name}</div>
                  {it.unit && <div style={{ fontSize: '8.5px' }}>{it.unit}</div>}
                </td>
                <td className="py-0.5 text-center whitespace-nowrap">{it.quantity}</td>
                <td className="py-0.5 text-right whitespace-nowrap">{fmtMoney(it.price)}</td>
                <td className="py-0.5 text-right font-bold whitespace-nowrap">{fmtMoney(it.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div style={{ borderTop: '1.2px dashed #000', margin: '5px 0' }} />

      {/* Totals */}
      <div className="space-y-0.5 font-semibold" style={{ fontSize: is58 ? '9.5px' : '11px' }}>
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>
            {currency} {fmtMoney(data.subtotal)}
          </span>
        </div>
        {Number(data.discount || 0) > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>
              -{currency} {fmtMoney(data.discount)}
            </span>
          </div>
        )}
        {Number(data.tax || 0) > 0 && (
          <div className="flex justify-between">
            <span>Tax</span>
            <span>
              {currency} {fmtMoney(data.tax)}
            </span>
          </div>
        )}
        <div style={{ borderTop: '2px dashed #000', margin: '4px 0' }} />
        <div className="flex justify-between font-extrabold" style={{ fontSize: is58 ? '12.5px' : '13.5px' }}>
          <span>TOTAL</span>
          <span>
            {currency} {fmtMoney(data.total)}
          </span>
        </div>
        <div style={{ borderTop: '1.2px dashed #000', margin: '4px 0' }} />
        <div className="flex justify-between">
          <span>Payment</span>
          <span>{data.paymentMethod || 'Cash'}</span>
        </div>
      </div>

      {(footerLines.length > 0 || providerLines.length > 0) && (
        <div style={{ borderTop: '1.2px dashed #000', margin: '5px 0' }} />
      )}

      {/* Footer */}
      {footerLines.length > 0 && (
        <div className="text-center font-semibold break-words space-y-0.5" style={{ fontSize: is58 ? '8.5px' : '9.5px' }}>
          {footerLines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}

      {/* Software Provider Details */}
      {providerLines.length > 0 && (
        <div
          className="text-center font-semibold break-words mt-2 space-y-0.5"
          style={{ fontSize: is58 ? '8px' : '9px' }}
        >
          {providerLines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export default PharmacyReceiptPreview;
