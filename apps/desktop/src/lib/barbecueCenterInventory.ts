/**
 * Isolated Inventory Repository for Barbecue Center ONLY.
 *
 * Uses separate table: public.barbecue_center_inventory
 * Columns: id, user_email, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom, updated_at
 *
 * STRICT RULES:
 * - Every query filters WHERE user_email = 'brbarbequecenter@gmail.com'
 * - Matching is strictly by item_name_urdu (never English name)
 * - Does NOT touch global products or stock_movements tables
 * - Post-sale deduction NEVER throws or blocks a sale — only logs error and returns warnings
 */

import { supabase, isSupabaseConfigured } from './supabase';
import {
  BARBECUE_CENTER_EMAIL,
  BARBECUE_CENTER_ITEMS,
  BARBECUE_LOW_STOCK_THRESHOLD_KG,
  type BarbecueOrderLineItem,
} from '@/config/barbecueItems';

export interface BarbecueInventoryRow {
  id?: number;
  user_email: string;
  item_name_urdu: string;
  qty_kg: number;
  cost_price: number;
  sale_price: number;
  min_stock_kg: number;
  is_custom: boolean;
  updated_at: string;
  /** True only when the UI is reading via legacy fallback before running 20261221 SQL migration */
  schemaNeedsUpgrade?: boolean;
}

export interface BarbecueStockDeductionResult {
  updatedItems: Array<{ item_name_urdu: string; oldQty: number; newQty: number }>;
  lowStockItems: Array<{ item_name_urdu: string; qty_kg: number }>;
  errors: string[];
}

function assertAuthorizedEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL);
}

const DEFAULT_ITEM_NAMES = new Set(BARBECUE_CENTER_ITEMS.map((i) => i.name_urdu));

function isMissingColumnError(message: string | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('cost_price') ||
    lower.includes('sale_price') ||
    lower.includes('min_stock_kg') ||
    lower.includes('is_custom') ||
    lower.includes('does not exist') ||
    lower.includes('schema cache')
  );
}

/**
 * Returns default rows aligned with the 16 hardcoded Urdu items.
 */
export function getDefaultInventoryRows(): BarbecueInventoryRow[] {
  const now = new Date().toISOString();
  return BARBECUE_CENTER_ITEMS.map((item) => ({
    user_email: BARBECUE_CENTER_EMAIL,
    item_name_urdu: item.name_urdu,
    qty_kg: 0,
    cost_price: 0,
    sale_price: item.rate,
    min_stock_kg: BARBECUE_LOW_STOCK_THRESHOLD_KG,
    is_custom: false,
    updated_at: now,
  }));
}

/**
 * Fetches inventory rows for brbarbequecenter@gmail.com merged cleanly with the
 * 16 hardcoded items PLUS any newly added custom items.
 */
export async function listBarbecueInventory(
  userEmail: string | null | undefined
): Promise<BarbecueInventoryRow[]> {
  if (!assertAuthorizedEmail(userEmail)) {
    return [];
  }

  const defaults = getDefaultInventoryRows();
  if (!isSupabaseConfigured()) {
    return defaults;
  }

  try {
    const fullRes = await supabase
      .from('barbecue_center_inventory')
      .select(
        'id, user_email, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom, updated_at'
      )
      .eq('user_email', BARBECUE_CENTER_EMAIL)
      .order('id', { ascending: true });

    let rows: any[] = [];
    let schemaNeedsUpgrade = false;

    if (fullRes.error) {
      if (isMissingColumnError(fullRes.error.message)) {
        schemaNeedsUpgrade = true;
        const legacyRes = await supabase
          .from('barbecue_center_inventory')
          .select('id, user_email, item_name_urdu, qty_kg, updated_at')
          .eq('user_email', BARBECUE_CENTER_EMAIL)
          .order('id', { ascending: true });

        if (legacyRes.error) {
          console.error('[barbecue-inventory] Failed to fetch inventory:', legacyRes.error.message);
          return defaults;
        }
        rows = legacyRes.data || [];
      } else {
        console.error('[barbecue-inventory] Failed to fetch inventory:', fullRes.error.message);
        return defaults;
      }
    } else {
      rows = fullRes.data || [];
    }

    const rowMap = new Map<string, BarbecueInventoryRow>();
    const customRows: BarbecueInventoryRow[] = [];

    for (const row of rows) {
      const hardcoded = BARBECUE_CENTER_ITEMS.find((i) => i.name_urdu === row.item_name_urdu);
      const normalized: BarbecueInventoryRow = {
        id: row.id,
        user_email: BARBECUE_CENTER_EMAIL,
        item_name_urdu: row.item_name_urdu,
        qty_kg: Number(row.qty_kg) || 0,
        cost_price: row.cost_price != null ? Number(row.cost_price) || 0 : 0,
        sale_price:
          row.sale_price != null
            ? Number(row.sale_price) || 0
            : hardcoded
              ? hardcoded.rate
              : 0,
        min_stock_kg:
          row.min_stock_kg != null
            ? Number(row.min_stock_kg)
            : BARBECUE_LOW_STOCK_THRESHOLD_KG,
        is_custom:
          row.is_custom != null
            ? Boolean(row.is_custom)
            : !DEFAULT_ITEM_NAMES.has(row.item_name_urdu),
        updated_at: row.updated_at || new Date().toISOString(),
        schemaNeedsUpgrade,
      };
      rowMap.set(row.item_name_urdu, normalized);
      if (!DEFAULT_ITEM_NAMES.has(row.item_name_urdu)) {
        customRows.push(normalized);
      }
    }

    const baseRows: BarbecueInventoryRow[] = BARBECUE_CENTER_ITEMS.map((item) => {
      const existing = rowMap.get(item.name_urdu);
      if (existing) return existing;
      return {
        user_email: BARBECUE_CENTER_EMAIL,
        item_name_urdu: item.name_urdu,
        qty_kg: 0,
        cost_price: 0,
        sale_price: item.rate,
        min_stock_kg: BARBECUE_LOW_STOCK_THRESHOLD_KG,
        is_custom: false,
        updated_at: new Date().toISOString(),
        schemaNeedsUpgrade,
      };
    });

    return [...baseRows, ...customRows];
  } catch (err) {
    console.error('[barbecue-inventory] Unexpected error loading inventory:', err);
    return defaults;
  }
}

/**
 * Adds a NEW custom item to barbecue_center_inventory.
 */
export async function createBarbecueInventoryItem(
  userEmail: string | null | undefined,
  input: {
    item_name_urdu: string;
    cost_price: number;
    sale_price: number;
    qty_kg: number;
    min_stock_kg?: number;
  }
): Promise<BarbecueInventoryRow> {
  if (!assertAuthorizedEmail(userEmail)) {
    throw new Error('Unauthorized account for Barbecue Center inventory.');
  }

  const nameUrdu = input.item_name_urdu.trim();
  if (!nameUrdu) {
    throw new Error('Please enter an Urdu item name.');
  }

  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const { data: existing, error: checkErr } = await supabase
    .from('barbecue_center_inventory')
    .select('id')
    .eq('user_email', BARBECUE_CENTER_EMAIL)
    .eq('item_name_urdu', nameUrdu)
    .maybeSingle();

  if (checkErr) {
    throw new Error(`Could not verify item uniqueness: ${checkErr.message}`);
  }
  if (existing) {
    throw new Error(`Item "${nameUrdu}" already exists in inventory.`);
  }

  const now = new Date().toISOString();
  const payload = {
    user_email: BARBECUE_CENTER_EMAIL,
    item_name_urdu: nameUrdu,
    qty_kg: Number(input.qty_kg) || 0,
    cost_price: Math.max(0, Number(input.cost_price) || 0),
    sale_price: Math.max(0, Number(input.sale_price) || 0),
    min_stock_kg: Math.max(0, Number(input.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG) || 0),
    is_custom: true,
    updated_at: now,
  };

  const { data: inserted, error: insertError } = await supabase
    .from('barbecue_center_inventory')
    .insert(payload)
    .select(
      'id, user_email, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom, updated_at'
    )
    .single();

  if (insertError || !inserted) {
    if (isMissingColumnError(insertError?.message)) {
      throw new Error(
        'Please run SQL migration 20261221_barbecue_center_cost_sale_price.sql in Supabase SQL Editor first to enable Cost Price, Sale Price, and New Items.'
      );
    }
    throw new Error(`Failed to add item: ${insertError?.message || 'Unknown error'}`);
  }

  return {
    id: inserted.id,
    user_email: BARBECUE_CENTER_EMAIL,
    item_name_urdu: inserted.item_name_urdu,
    qty_kg: Number(inserted.qty_kg) || 0,
    cost_price: Number(inserted.cost_price) || 0,
    sale_price: Number(inserted.sale_price) || 0,
    min_stock_kg: Number(inserted.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG),
    is_custom: Boolean(inserted.is_custom),
    updated_at: inserted.updated_at || now,
  };
}

/**
 * Updates Cost Price, Sale Price, Stock KG, and Min Stock KG for an item
 * (creates the row in barbecue_center_inventory if it does not yet exist).
 */
export async function updateBarbecueInventoryItem(
  userEmail: string | null | undefined,
  itemNameUrdu: string,
  updates: {
    cost_price: number;
    sale_price: number;
    qty_kg: number;
    min_stock_kg: number;
    new_name_urdu?: string;
    is_custom?: boolean;
  }
): Promise<BarbecueInventoryRow> {
  if (!assertAuthorizedEmail(userEmail)) {
    throw new Error('Unauthorized account for Barbecue Center inventory.');
  }

  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const now = new Date().toISOString();
  const cleanCost = Math.max(0, Number(updates.cost_price) || 0);
  const cleanSale = Math.max(0, Number(updates.sale_price) || 0);
  const cleanQty = Number(updates.qty_kg) || 0;
  const cleanMin = Math.max(0, Number(updates.min_stock_kg) || 0);
  const nextName = (updates.new_name_urdu || itemNameUrdu).trim();

  const { data: existing, error: fetchError } = await supabase
    .from('barbecue_center_inventory')
    .select('id')
    .eq('user_email', BARBECUE_CENTER_EMAIL)
    .eq('item_name_urdu', itemNameUrdu)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Could not read item: ${fetchError.message}`);
  }

  const writePayload = {
    item_name_urdu: nextName,
    cost_price: cleanCost,
    sale_price: cleanSale,
    qty_kg: cleanQty,
    min_stock_kg: cleanMin,
    updated_at: now,
  };

  if (existing?.id) {
    const { data: updated, error: updateError } = await supabase
      .from('barbecue_center_inventory')
      .update(writePayload)
      .eq('id', existing.id)
      .eq('user_email', BARBECUE_CENTER_EMAIL)
      .select(
        'id, user_email, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom, updated_at'
      )
      .single();

    if (updateError || !updated) {
      if (isMissingColumnError(updateError?.message)) {
        throw new Error(
          'Please run SQL migration 20261221_barbecue_center_cost_sale_price.sql in Supabase SQL Editor first.'
        );
      }
      throw new Error(`Failed to update item: ${updateError?.message || 'Unknown error'}`);
    }

    return {
      id: updated.id,
      user_email: BARBECUE_CENTER_EMAIL,
      item_name_urdu: updated.item_name_urdu,
      qty_kg: Number(updated.qty_kg) || 0,
      cost_price: Number(updated.cost_price) || 0,
      sale_price: Number(updated.sale_price) || 0,
      min_stock_kg: Number(updated.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG),
      is_custom: Boolean(updated.is_custom),
      updated_at: updated.updated_at || now,
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from('barbecue_center_inventory')
    .insert({
      user_email: BARBECUE_CENTER_EMAIL,
      ...writePayload,
      is_custom: Boolean(updates.is_custom ?? !DEFAULT_ITEM_NAMES.has(nextName)),
    })
    .select(
      'id, user_email, item_name_urdu, qty_kg, cost_price, sale_price, min_stock_kg, is_custom, updated_at'
    )
    .single();

  if (insertError || !inserted) {
    if (isMissingColumnError(insertError?.message)) {
      throw new Error(
        'Please run SQL migration 20261221_barbecue_center_cost_sale_price.sql in Supabase SQL Editor first.'
      );
    }
    throw new Error(`Failed to save item: ${insertError?.message || 'Unknown error'}`);
  }

  return {
    id: inserted.id,
    user_email: BARBECUE_CENTER_EMAIL,
    item_name_urdu: inserted.item_name_urdu,
    qty_kg: Number(inserted.qty_kg) || 0,
    cost_price: Number(inserted.cost_price) || 0,
    sale_price: Number(inserted.sale_price) || 0,
    min_stock_kg: Number(inserted.min_stock_kg ?? BARBECUE_LOW_STOCK_THRESHOLD_KG),
    is_custom: Boolean(inserted.is_custom),
    updated_at: inserted.updated_at || now,
  };
}

/**
 * Deletes a custom item (never deletes the 16 default hardcoded bill items).
 */
export async function deleteBarbecueCustomItem(
  userEmail: string | null | undefined,
  itemNameUrdu: string
): Promise<void> {
  if (!assertAuthorizedEmail(userEmail)) {
    throw new Error('Unauthorized account for Barbecue Center inventory.');
  }
  if (DEFAULT_ITEM_NAMES.has(itemNameUrdu)) {
    throw new Error('Default 16 bill items cannot be deleted.');
  }
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const { error } = await supabase
    .from('barbecue_center_inventory')
    .delete()
    .eq('user_email', BARBECUE_CENTER_EMAIL)
    .eq('item_name_urdu', itemNameUrdu);

  if (error) {
    throw new Error(`Failed to delete item: ${error.message}`);
  }
}

/**
 * Manually increases (adds) stock quantity in KG by item_name_urdu.
 */
export async function addBarbecueInventoryQty(
  userEmail: string | null | undefined,
  itemNameUrdu: string,
  addKg: number
): Promise<BarbecueInventoryRow> {
  if (!assertAuthorizedEmail(userEmail)) {
    throw new Error('Unauthorized account for Barbecue Center inventory.');
  }

  const delta = Number(addKg);
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('Please enter a valid KG quantity.');
  }

  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const { data: existing, error: fetchError } = await supabase
    .from('barbecue_center_inventory')
    .select('id, user_email, item_name_urdu, qty_kg, updated_at')
    .eq('user_email', BARBECUE_CENTER_EMAIL)
    .eq('item_name_urdu', itemNameUrdu)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Could not read current stock: ${fetchError.message}`);
  }

  const oldQty = existing ? Number(existing.qty_kg) || 0 : 0;
  const newQty = Number((oldQty + delta).toFixed(3));
  const now = new Date().toISOString();

  if (existing?.id) {
    const { data: updated, error: updateError } = await supabase
      .from('barbecue_center_inventory')
      .update({ qty_kg: newQty, updated_at: now })
      .eq('id', existing.id)
      .eq('user_email', BARBECUE_CENTER_EMAIL)
      .eq('item_name_urdu', itemNameUrdu)
      .select('id, user_email, item_name_urdu, qty_kg, updated_at')
      .single();

    if (updateError || !updated) {
      throw new Error(`Failed to update stock: ${updateError?.message || 'Unknown error'}`);
    }

    const fullRows = await listBarbecueInventory(userEmail);
    const match = fullRows.find((r) => r.item_name_urdu === itemNameUrdu);
    if (match) return match;
    const hardcoded = BARBECUE_CENTER_ITEMS.find((i) => i.name_urdu === itemNameUrdu);
    return {
      ...updated,
      qty_kg: Number(updated.qty_kg) || 0,
      cost_price: 0,
      sale_price: hardcoded ? hardcoded.rate : 0,
      min_stock_kg: BARBECUE_LOW_STOCK_THRESHOLD_KG,
      is_custom: !DEFAULT_ITEM_NAMES.has(itemNameUrdu),
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from('barbecue_center_inventory')
    .insert({
      user_email: BARBECUE_CENTER_EMAIL,
      item_name_urdu: itemNameUrdu,
      qty_kg: newQty,
      updated_at: now,
    })
    .select('id, user_email, item_name_urdu, qty_kg, updated_at')
    .single();

  if (insertError || !inserted) {
    throw new Error(`Failed to create stock row: ${insertError?.message || 'Unknown error'}`);
  }

  const fullRows = await listBarbecueInventory(userEmail);
  const match = fullRows.find((r) => r.item_name_urdu === itemNameUrdu);
  if (match) return match;
  const hardcoded = BARBECUE_CENTER_ITEMS.find((i) => i.name_urdu === itemNameUrdu);
  return {
    ...inserted,
    qty_kg: Number(inserted.qty_kg) || 0,
    cost_price: 0,
    sale_price: hardcoded ? hardcoded.rate : 0,
    min_stock_kg: BARBECUE_LOW_STOCK_THRESHOLD_KG,
    is_custom: !DEFAULT_ITEM_NAMES.has(itemNameUrdu),
  };
}

/**
 * Post-sale deduction: new_qty = old_qty - sold_weight.
 * Matches strictly by item_name_urdu and user_email = 'brbarbequecenter@gmail.com'.
 *
 * NEVER throws — if any DB update fails, it logs the error and records it in result.errors
 * so the completed sale / order is never blocked or rolled back.
 */
export async function deductBarbecueInventoryAfterSale(
  userEmail: string | null | undefined,
  soldItems: BarbecueOrderLineItem[]
): Promise<BarbecueStockDeductionResult> {
  const result: BarbecueStockDeductionResult = {
    updatedItems: [],
    lowStockItems: [],
    errors: [],
  };

  if (!assertAuthorizedEmail(userEmail)) {
    return result;
  }

  if (!isSupabaseConfigured()) {
    result.errors.push('Supabase not configured; stock deduction skipped.');
    return result;
  }

  // Combine duplicate rows by exact Urdu name just in case
  const soldByUrduName = new Map<string, number>();
  for (const item of soldItems) {
    const wt = Number(item.weight_kg);
    if (!Number.isFinite(wt) || wt <= 0) continue;
    soldByUrduName.set(item.name_urdu, (soldByUrduName.get(item.name_urdu) || 0) + wt);
  }

  for (const [itemNameUrdu, soldWeight] of soldByUrduName.entries()) {
    try {
      const { data: existing, error: fetchError } = await supabase
        .from('barbecue_center_inventory')
        .select('id, qty_kg')
        .eq('user_email', BARBECUE_CENTER_EMAIL)
        .eq('item_name_urdu', itemNameUrdu)
        .maybeSingle();

      if (fetchError) {
        const msg = `Fetch failed for "${itemNameUrdu}": ${fetchError.message}`;
        console.error('[barbecue-inventory]', msg);
        result.errors.push(msg);
        continue;
      }

      const oldQty = existing ? Number(existing.qty_kg) || 0 : 0;
      const newQty = Number((oldQty - soldWeight).toFixed(3));
      const now = new Date().toISOString();

      if (existing?.id) {
        const { error: updateError } = await supabase
          .from('barbecue_center_inventory')
          .update({ qty_kg: newQty, updated_at: now })
          .eq('id', existing.id)
          .eq('user_email', BARBECUE_CENTER_EMAIL)
          .eq('item_name_urdu', itemNameUrdu);

        if (updateError) {
          const msg = `Update failed for "${itemNameUrdu}": ${updateError.message}`;
          console.error('[barbecue-inventory]', msg);
          result.errors.push(msg);
          continue;
        }
      } else {
        const { error: insertError } = await supabase
          .from('barbecue_center_inventory')
          .insert({
            user_email: BARBECUE_CENTER_EMAIL,
            item_name_urdu: itemNameUrdu,
            qty_kg: newQty,
            updated_at: now,
          });

        if (insertError) {
          const msg = `Insert failed for "${itemNameUrdu}": ${insertError.message}`;
          console.error('[barbecue-inventory]', msg);
          result.errors.push(msg);
          continue;
        }
      }

      result.updatedItems.push({ item_name_urdu: itemNameUrdu, oldQty, newQty });
      if (newQty <= BARBECUE_LOW_STOCK_THRESHOLD_KG) {
        result.lowStockItems.push({ item_name_urdu: itemNameUrdu, qty_kg: newQty });
      }
    } catch (err: any) {
      const msg = `Unexpected deduction error for "${itemNameUrdu}": ${err?.message || String(err)}`;
      console.error('[barbecue-inventory]', msg);
      result.errors.push(msg);
    }
  }

  return result;
}
