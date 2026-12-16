/**
 * Safe Vehicle History Mapping & Backfill Script (DRY-RUN BY DEFAULT)
 *
 * Links legacy pos_orders and auto_care_invoices to the correct vehicles.id
 * using:
 *   1. Normalized registration_no (trim, uppercase, remove spaces/dashes)
 *   2. Secondary match by customer phone (normalized digits) + customer name/timestamp
 *
 * SAFETY RULES:
 * - READ-ONLY unless `--apply` flag is explicitly passed.
 * - NEVER deletes, drops, truncates, or modifies stored vehicles.license_plate.
 * - ONLY fills missing `vehicle_id` / `vehicle_info` where currently NULL.
 *
 * Usage:
 *   npx tsx scripts/backfill-vehicle-history-links.ts
 *   npx tsx scripts/backfill-vehicle-history-links.ts --apply
 */

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://tstuqwqktkjgxnopytmz.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRzdHVxd3FrdGtqZ3hub3B5dG16Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTExMzYzNDcsImV4cCI6MjEwNjcxMjM0N30.KFaKzSxXH-3EC4I0TcNxKinAEPC-HW86LNe7XfA5mvk';

const APPLY_MODE = process.argv.includes('--apply');

function normalizePlate(plate: unknown): string {
  return String(plate || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_./]+/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

function normalizePhone(phone: unknown): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 7) return '';
  return digits.slice(-10);
}

function looksLikePhone(val: unknown): boolean {
  const s = String(val || '').trim();
  return /^0\d{2,3}[-\s]?\d{6,8}$/.test(s) || /^\+?\d{10,13}$/.test(s.replace(/[\s-]/g, ''));
}

function parseJsonSafe(raw: unknown): any {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function fetchAll(table: string): Promise<any[]> {
  const all: any[] = [];
  let offset = 0;
  while (true) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${table}?select=*&limit=1000&offset=${offset}`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch ${table}: ${res.status} ${res.statusText}`);
    }
    const rows = (await res.json()) as any[];
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < 1000) break;
    offset += 1000;
  }
  return all;
}

async function patchRow(table: string, id: string, patch: Record<string, any>): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(patch),
  });
  return res.ok;
}

async function main() {
  console.log('==============================================================');
  console.log(`Vehicle History Backfill — Mode: ${APPLY_MODE ? 'APPLY (ADDITIVE WRITES)' : 'DRY-RUN (READ-ONLY)'}`);
  console.log('==============================================================');

  const [vehicles, posOrders, invoices] = await Promise.all([
    fetchAll('vehicles'),
    fetchAll('pos_orders'),
    fetchAll('auto_care_invoices'),
  ]);

  console.log(`Loaded: ${vehicles.length} vehicles, ${posOrders.length} pos_orders, ${invoices.length} auto_care_invoices`);

  // Index real vehicles per tenant (exclude phone-as-plate shadow duplicates from primary index)
  const plateIndexByTenant = new Map<string, Map<string, any>>();
  const phoneIndexByTenant = new Map<string, Map<string, any[]>>();
  const nameIndexByTenant = new Map<string, Map<string, any[]>>();
  let shadowDuplicateCount = 0;

  for (const v of vehicles) {
    const tid = String(v.tenant_id || '');
    const vNotes = parseJsonSafe(v.notes);
    const isShadow =
      v.model === 'Vehicle' &&
      looksLikePhone(v.license_plate) &&
      normalizePlate(v.make).length >= 3;

    if (isShadow) {
      shadowDuplicateCount++;
      continue;
    }

    const normP = normalizePlate(v.license_plate);
    if (normP) {
      if (!plateIndexByTenant.has(tid)) plateIndexByTenant.set(tid, new Map());
      const map = plateIndexByTenant.get(tid)!;
      if (!map.has(normP)) map.set(normP, v);
    }

    const ph = normalizePhone(v.phone || vNotes?.phone || vNotes?.customerPhone);
    if (ph) {
      if (!phoneIndexByTenant.has(tid)) phoneIndexByTenant.set(tid, new Map());
      const map = phoneIndexByTenant.get(tid)!;
      if (!map.has(ph)) map.set(ph, []);
      map.get(ph)!.push(v);
    }

    const cname = String(vNotes?.customerName || '').trim().toLowerCase();
    if (cname && cname !== 'walk-in customer') {
      if (!nameIndexByTenant.has(tid)) nameIndexByTenant.set(tid, new Map());
      const map = nameIndexByTenant.get(tid)!;
      if (!map.has(cname)) map.set(cname, []);
      map.get(cname)!.push(v);
    }
  }

  console.log(`Detected phone-as-plate shadow vehicle rows (untouched, hidden/merged in UI): ${shadowDuplicateCount}`);

  // 1. Inspect pos_orders needing vehicle_id
  const posOrderUpdates: Array<{ id: string; orderNumber: string; vehicleId: string; plate: string; via: string }> = [];
  let posAlreadyLinked = 0;
  let posNoVehicleSignal = 0;

  for (const po of posOrders) {
    if (po.vehicle_id) {
      posAlreadyLinked++;
      continue;
    }
    const tid = String(po.tenant_id || '');
    const notesObj = parseJsonSafe(po.notes);
    const vInfoObj = parseJsonSafe(po.vehicle_info);

    const rawPlate =
      po.vehicle_plate_number ||
      vInfoObj?.plateNumber ||
      vInfoObj?.regNo ||
      notesObj?.vehicle?.plateNumber ||
      notesObj?.vehicle?.regNo ||
      '';
    const normP = normalizePlate(rawPlate);

    let matchedVehicle: any = null;
    let via = '';

    if (normP) {
      matchedVehicle = plateIndexByTenant.get(tid)?.get(normP) || null;
      if (matchedVehicle) via = 'normalized_plate';
    }

    // Secondary match by phone ONLY if order actually carried vehicle context or single unambiguous vehicle
    if (!matchedVehicle) {
      const ph = normalizePhone(
        po.customer_phone || notesObj?.customerPhone || notesObj?.phone || notesObj?.vehicle?.phone
      );
      if (ph) {
        const candidates = phoneIndexByTenant.get(tid)?.get(ph) || [];
        if (candidates.length === 1 && (rawPlate || notesObj?.vehicle)) {
          matchedVehicle = candidates[0];
          via = 'phone_secondary';
        }
      }
    }

    if (matchedVehicle) {
      posOrderUpdates.push({
        id: po.id,
        orderNumber: String(po.order_number || ''),
        vehicleId: matchedVehicle.id,
        plate: matchedVehicle.license_plate,
        via,
      });
    } else {
      posNoVehicleSignal++;
    }
  }

  // 2. Inspect auto_care_invoices that can link to a vehicle (via vehicle_info, phone, or close timestamp+name)
  const invoiceMatches: Array<{ id: string; invoiceNumber: string; vehicleId: string; plate: string; via: string }> = [];
  for (const inv of invoices) {
    const tid = String(inv.tenant_id || '');
    const vInfoObj = parseJsonSafe(inv.vehicle_info);
    const notesObj = parseJsonSafe(inv.notes);
    const rawPlate = vInfoObj?.plateNumber || vInfoObj?.regNo || notesObj?.vehicle?.plateNumber || '';
    const normP = normalizePlate(rawPlate);

    let matchedVehicle: any = null;
    let via = '';

    if (normP) {
      matchedVehicle = plateIndexByTenant.get(tid)?.get(normP) || null;
      if (matchedVehicle) via = 'invoice_plate';
    }

    if (!matchedVehicle) {
      const ph = normalizePhone(inv.customer_phone || notesObj?.phone || notesObj?.customerPhone);
      if (ph) {
        const candidates = phoneIndexByTenant.get(tid)?.get(ph) || [];
        if (candidates.length === 1) {
          matchedVehicle = candidates[0];
          via = 'invoice_phone';
        }
      }
    }

    if (!matchedVehicle) {
      const cname = String(inv.customer_name || '').trim().toLowerCase();
      if (cname && cname !== 'walk-in customer') {
        const candidates = nameIndexByTenant.get(tid)?.get(cname) || [];
        // Only match by name if timestamp is within 2 minutes of vehicle creation/update (same checkout)
        const closeMatch = candidates.find(
          (v) => Math.abs(Number(inv.created_at) - Number(v.created_at)) <= 120_000
        );
        if (closeMatch) {
          matchedVehicle = closeMatch;
          via = 'name_and_checkout_timestamp';
        }
      }
    }

    if (matchedVehicle) {
      invoiceMatches.push({
        id: inv.id,
        invoiceNumber: String(inv.invoice_number || ''),
        vehicleId: matchedVehicle.id,
        plate: matchedVehicle.license_plate,
        via,
      });
    }
  }

  console.log('\n--- DRY-RUN SUMMARY REPORT ---');
  console.log(`pos_orders already linked (vehicle_id set): ${posAlreadyLinked}`);
  console.log(`pos_orders linkable to vehicle_id: ${posOrderUpdates.length}`);
  console.log(`pos_orders without vehicle info (walk-in/counter): ${posNoVehicleSignal}`);
  console.log(`auto_care_invoices linkable to vehicles: ${invoiceMatches.length}`);

  console.log('\nSample pos_orders mappings (first 10):');
  console.table(posOrderUpdates.slice(0, 10));

  console.log('\nSample auto_care_invoices mappings (first 10):');
  console.table(invoiceMatches.slice(0, 10));

  if (!APPLY_MODE) {
    console.log('\n[DRY-RUN COMPLETE] No database rows were modified. Re-run with --apply to persist additive vehicle_id links.');
    return;
  }

  let appliedOrders = 0;
  let failedOrders = 0;
  for (const item of posOrderUpdates) {
    const ok = await patchRow('pos_orders', item.id, { vehicle_id: item.vehicleId });
    if (ok) appliedOrders++;
    else failedOrders++;
  }

  console.log(`\n[APPLY COMPLETE] pos_orders updated: ${appliedOrders}, failed: ${failedOrders}`);
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
