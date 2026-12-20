/**
 * Isolated Inventory Repository for Barbecue Center ONLY.
 *
 * Uses separate table: public.barbecue_center_inventory
 * Columns: id, user_email, item_name_urdu, qty_kg, updated_at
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
  updated_at: string;
}

export interface BarbecueStockDeductionResult {
  updatedItems: Array<{ item_name_urdu: string; oldQty: number; newQty: number }>;
  lowStockItems: Array<{ item_name_urdu: string; qty_kg: number }>;
  errors: string[];
}

function assertAuthorizedEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL);
}

/**
 * Returns default 0 KG rows aligned with the 16 hardcoded Urdu items.
 */
export function getDefaultInventoryRows(): BarbecueInventoryRow[] {
  const now = new Date().toISOString();
  return BARBECUE_CENTER_ITEMS.map((item) => ({
    user_email: BARBECUE_CENTER_EMAIL,
    item_name_urdu: item.name_urdu,
    qty_kg: 0,
    updated_at: now,
  }));
}

/**
 * Fetches inventory rows for brbarbequecenter@gmail.com merged cleanly with the 16 hardcoded items.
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
    const { data, error } = await supabase
      .from('barbecue_center_inventory')
      .select('id, user_email, item_name_urdu, qty_kg, updated_at')
      .eq('user_email', BARBECUE_CENTER_EMAIL);

    if (error) {
      console.error('[barbecue-inventory] Failed to fetch inventory:', error.message);
      return defaults;
    }

    const rowMap = new Map<string, BarbecueInventoryRow>();
    for (const row of data || []) {
      rowMap.set(row.item_name_urdu, {
        id: row.id,
        user_email: BARBECUE_CENTER_EMAIL,
        item_name_urdu: row.item_name_urdu,
        qty_kg: Number(row.qty_kg) || 0,
        updated_at: row.updated_at || new Date().toISOString(),
      });
    }

    return BARBECUE_CENTER_ITEMS.map((item) => {
      const existing = rowMap.get(item.name_urdu);
      if (existing) return existing;
      return {
        user_email: BARBECUE_CENTER_EMAIL,
        item_name_urdu: item.name_urdu,
        qty_kg: 0,
        updated_at: new Date().toISOString(),
      };
    });
  } catch (err) {
    console.error('[barbecue-inventory] Unexpected error loading inventory:', err);
    return defaults;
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
    return {
      ...updated,
      qty_kg: Number(updated.qty_kg) || 0,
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

  return {
    ...inserted,
    qty_kg: Number(inserted.qty_kg) || 0,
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
