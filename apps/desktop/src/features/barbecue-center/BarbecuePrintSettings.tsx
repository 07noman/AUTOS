/**
 * BarbecuePrintSettings — Isolated Bill Print Settings Page
 * ONLY for brbarbequecenter@gmail.com
 *
 * Allows configuring:
 * - Paper Size: A4 / A5 / A6 / 80mm / 58mm (plus Letter / Legal)
 * - Layout: 1 Bill per page / 2 Bills per page
 * - Show / Hide BR Logo
 * - Logo Size: Small / Medium / Large
 * - Header Alignment: Center / Left
 * Includes live Print Preview & Test Print button.
 */

import React, { useState } from 'react';
import {
  Printer,
  RotateCcw,
  CheckCircle2,
  AlignCenter,
  AlignLeft,
  Image as ImageIcon,
  Layers,
  FileText,
  ArrowLeft,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  BARBECUE_PAGE_SIZES,
  DEFAULT_BARBECUE_PRINT_SETTINGS,
  generateBarbecueCenterA4Html,
  getBarbecuePageSizeOption,
  getSavedBarbecuePrintSettings,
  printBarbecueCenterA4Bill,
  saveBarbecuePrintSettings,
  type BarbecueHeaderAlign,
  type BarbecueLogoSize,
  type BarbecuePrintSettings,
} from './BarbecueCenterA4Bill';
import type { BarbecueOrderPayload } from '@/config/barbecueItems';

const SAMPLE_BILL_ORDER: BarbecueOrderPayload = {
  type: 'barbecue_center_a4',
  orderNumber: 1001,
  createdAt: new Date().toISOString(),
  event: {
    partyName: 'محمد احمد',
    mobileNumber: '0300-1234567',
    program: 'شادی پروگرام',
    afrad: '100',
    din: 'رات',
    tareekh: '2026-12-25',
    eventBaraat: true,
    eventWalima: false,
    eventParty: false,
    bamaqam: 'نواب شاہ',
    advance: 2000,
    totalAmount: 3800,
    baqayaJaat: 1800,
  },
  items: [
    { id: 1, name_urdu: 'چکن تکہ بوٹی', weight_kg: 1, rate: 1200, amount: 1200 },
    { id: 4, name_urdu: 'چکن گرین ریشمی کباب', weight_kg: 1, rate: 1200, amount: 1200 },
    { id: 8, name_urdu: 'پوری پراٹھا', weight_kg: 1, rate: 800, amount: 800 },
    { id: 7, name_urdu: 'جلیبی', weight_kg: 1, rate: 600, amount: 600 },
  ],
  totalAmount: 3800,
  advance: 2000,
  baqayaJaat: 1800,
};

export function BarbecuePrintSettings({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<BarbecuePrintSettings>(() =>
    getSavedBarbecuePrintSettings()
  );
  const [savedToast, setSavedToast] = useState(false);

  const update = (patch: Partial<BarbecuePrintSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveBarbecuePrintSettings(next);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const resetDefaults = () => {
    setSettings({ ...DEFAULT_BARBECUE_PRINT_SETTINGS });
    saveBarbecuePrintSettings({ ...DEFAULT_BARBECUE_PRINT_SETTINGS });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const sizeOpt = getBarbecuePageSizeOption(settings.pageSize);
  const previewHtml = generateBarbecueCenterA4Html(SAMPLE_BILL_ORDER, settings);

  return (
    <div className={embedded ? 'space-y-4' : 'min-h-screen bg-slate-100 p-4 sm:p-6'}>
      <div className={embedded ? '' : 'mx-auto max-w-6xl space-y-4'}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            {!embedded && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                title="Back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h1 className="text-lg font-extrabold text-[#c00000] flex items-center gap-2">
                <Printer className="h-5 w-5" />
                <span>Print Settings — BABU RAJPUT BAR BQ CENTER</span>
              </h1>
              <p className="text-xs text-slate-500">
                Configure paper size, 2-bills-per-page layout, BR logo, and header alignment. Saved automatically for this account only.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved
              </span>
            )}
            <button
              type="button"
              onClick={resetDefaults}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => printBarbecueCenterA4Bill(SAMPLE_BILL_ORDER, settings)}
              className="flex items-center gap-1.5 rounded-lg bg-[#c00000] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-red-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Test Print ({settings.pageSize})</span>
            </button>
          </div>
        </div>

        {/* Settings + Live Preview Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Controls Column */}
          <div className="lg:col-span-4 space-y-4">
            {/* Paper Size */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <FileText className="h-4 w-4 text-[#c00000]" />
                <span>Paper Size</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BARBECUE_PAGE_SIZES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ pageSize: opt.id })}
                    className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                      settings.pageSize === opt.id
                        ? 'border-[#c00000] bg-red-50 text-[#c00000] ring-1 ring-[#c00000]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{opt.id}</div>
                    <div className="text-[10px] text-slate-500">{opt.previewHint}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Layout */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <Layers className="h-4 w-4 text-[#c00000]" />
                <span>Page Layout</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => update({ layout: '1-per-page' })}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                    settings.layout === '1-per-page'
                      ? 'border-[#c00000] bg-[#c00000] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  1 Bill per Page
                </button>
                <button
                  type="button"
                  disabled={!sizeOpt.supportsTwoPerPage}
                  onClick={() => update({ layout: '2-per-page' })}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-bold transition ${
                    !sizeOpt.supportsTwoPerPage
                      ? 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed'
                      : settings.layout === '2-per-page'
                      ? 'border-emerald-700 bg-emerald-600 text-white cursor-pointer'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  2 Bills per Page
                </button>
              </div>
              {!sizeOpt.supportsTwoPerPage && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                  2 Bills per Page is available on A4, A5, Letter, and Legal paper sizes.
                </p>
              )}
            </div>

            {/* Logo Settings */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <ImageIcon className="h-4 w-4 text-[#c00000]" />
                <span>BR Logo Settings</span>
              </div>

              <label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-bold text-slate-700">Show BR Logo on Bill</span>
                <input
                  type="checkbox"
                  checked={settings.showLogo}
                  onChange={(e) => update({ showLogo: e.target.checked })}
                  className="h-4 w-4 accent-[#c00000]"
                />
              </label>

              <div>
                <div className="mb-1.5 text-[11px] font-bold text-slate-600">Logo Size</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['small', 'medium', 'large'] as BarbecueLogoSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      disabled={!settings.showLogo}
                      onClick={() => update({ logoSize: sz })}
                      className={`rounded-lg border px-2 py-2 text-xs font-bold capitalize transition ${
                        !settings.showLogo
                          ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                          : settings.logoSize === sz
                          ? 'border-[#c00000] bg-[#c00000] text-white cursor-pointer'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Header Alignment */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <AlignCenter className="h-4 w-4 text-[#c00000]" />
                <span>Header Alignment</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['center', 'left'] as BarbecueHeaderAlign[]).map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() => update({ headerAlign: al })}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold capitalize transition cursor-pointer ${
                      settings.headerAlign === al
                        ? 'border-[#c00000] bg-[#c00000] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {al === 'center' ? (
                      <AlignCenter className="h-3.5 w-3.5" />
                    ) : (
                      <AlignLeft className="h-3.5 w-3.5" />
                    )}
                    <span>{al}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Preview Column */}
          <div className="lg:col-span-8">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
                <span className="text-xs font-bold text-slate-700">
                  Live Print Preview — <span className="text-[#c00000]">{sizeOpt.label}</span>
                  {settings.layout === '2-per-page' && sizeOpt.supportsTwoPerPage
                    ? ' (2 Bills on 1 Page)'
                    : ''}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700">
                  Safe Top Margin: Active (No Cutting)
                </span>
              </div>
              <iframe
                key={`${settings.pageSize}-${settings.layout}-${settings.showLogo}-${settings.logoSize}-${settings.headerAlign}`}
                title="BBQ Bill Live Print Preview"
                srcDoc={previewHtml}
                className="h-[680px] w-full border-0 bg-slate-100"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default BarbecuePrintSettings;
