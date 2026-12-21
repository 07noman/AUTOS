/**
 * Hardcoded Barbecue Center Items — ONLY for brbarbequecenter@gmail.com
 *
 * Equivalent of config/barbecue_items.php in this React/TypeScript codebase.
 * Rates are editable in code ONLY (never stored in or read from global products table).
 * EXACT Urdu strings must be used identically in POS, Inventory, and A4 Bill.
 */

export const BARBECUE_CENTER_EMAIL = 'brbarbequecenter@gmail.com' as const;

export interface BarbecueCenterItem {
  id: number;
  name_urdu: string;
  rate: number;
}

export const BARBECUE_CENTER_ITEMS: readonly BarbecueCenterItem[] = [
  { id: 1, name_urdu: 'چکن تکہ بوٹی', rate: 1200 },
  { id: 2, name_urdu: 'چکن ملائی بوٹی', rate: 1200 },
  { id: 3, name_urdu: 'چکن ریشمی کباب', rate: 1200 },
  { id: 4, name_urdu: 'چکن گرین ریشمی کباب', rate: 1200 },
  { id: 5, name_urdu: 'سوجی کا حلوہ', rate: 600 },
  { id: 6, name_urdu: 'گلاب جامن', rate: 600 },
  { id: 7, name_urdu: 'جلیبی', rate: 600 },
  { id: 8, name_urdu: 'پوری پراٹھا', rate: 800 },
  { id: 9, name_urdu: 'چپاتی', rate: 800 },
  { id: 10, name_urdu: 'لائف تندور', rate: 0 },
  { id: 11, name_urdu: 'آلو کی بھجیا مکس', rate: 600 },
  { id: 12, name_urdu: 'چنا پوری', rate: 1000 },
  { id: 13, name_urdu: 'فل مشن', rate: 1200 },
  { id: 14, name_urdu: 'چکن و چائنیز رول', rate: 1200 },
  { id: 15, name_urdu: 'مشن لگ', rate: 1200 },
  { id: 16, name_urdu: 'مشن جماعتیں', rate: 1200 },
] as const;

export const BARBECUE_LOW_STOCK_THRESHOLD_KG = 5;

export const BARBECUE_CENTER_META = {
  businessNameTop: 'BABU RAJPUT',
  businessNameSub: 'BAR BQ CENTER',
  tagline: 'Outdoor BBQ (Barbeque) & Salad Bar Continental',
  contactNo: '0300-3501992 - 0304-4539165',
  addressUrdu: 'کامورا کالونی پاک ڈیری فارم نواب شاہ',
  footerNoteUrdu:
    'نوٹ: پارٹی کے وقت 70% رقم ایڈوانس جمع کروائیں اور بقیہ رقم کام مکمل ہوتے ہی یا پھر اسی وقت جمع کروائیں (شکریہ)',
} as const;

/**
 * Strict per-account check. Returns true ONLY when email matches
 * brbarbequecenter@gmail.com AND custom_bill_enabled === 1.
 */
export function isBarbecueCenterUser(
  email: string | null | undefined,
  customBillEnabled: number | boolean | null | undefined
): boolean {
  if (!email) return false;
  if (email.trim().toLowerCase() !== BARBECUE_CENTER_EMAIL) return false;
  return customBillEnabled === 1 || customBillEnabled === true;
}

export interface BarbecueOrderEventDetails {
  partyName: string;
  mobileNumber: string;
  program: string;
  afrad: string;
  din: string;
  tareekh: string;
  eventBaraat: boolean;
  eventWalima: boolean;
  eventParty: boolean;
  bamaqam: string;
  advance: number;
  totalAmount: number;
  baqayaJaat: number;
}

export interface BarbecueOrderLineItem {
  id: number;
  name_urdu: string;
  weight_kg: number;
  rate: number;
  amount: number;
  cost_price?: number;
  cost_amount?: number;
}

export interface BarbecueOrderPayload {
  type: 'barbecue_center_a4';
  event: BarbecueOrderEventDetails;
  items: BarbecueOrderLineItem[];
  totalAmount: number;
  advance: number;
  baqayaJaat: number;
  orderNumber?: number | string;
  createdAt?: number | string;
}

export function serializeBarbecueOrderNotes(payload: BarbecueOrderPayload): string {
  return JSON.stringify(payload);
}

export function parseBarbecueOrderNotes(notes: string | null | undefined): BarbecueOrderPayload | null {
  if (!notes || typeof notes !== 'string') return null;
  try {
    const parsed = JSON.parse(notes);
    if (parsed && parsed.type === 'barbecue_center_a4' && parsed.event) {
      return parsed as BarbecueOrderPayload;
    }
  } catch {
    // Not a BBQ JSON payload
  }
  return null;
}

/**
 * Formats Urdu font stack consistent across POS, Inventory, and A4 Bill.
 */
export const URDU_FONT_FAMILY =
  "'Noto Nastaliq Urdu', 'Alvi Nastaliq', 'Jameel Noori Nastaleeq', serif";
