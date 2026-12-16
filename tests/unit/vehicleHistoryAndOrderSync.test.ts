import { describe, it, expect, beforeEach } from 'vitest';
import { setupTauriBrowserMock } from '../../apps/desktop/src/lib/tauri-mock';
import {
  normalizePlate,
  looksLikePhoneNumber,
  isShadowPhoneVehicle,
  sanitizePOSOrder,
  vehicleRepo,
} from '../../apps/desktop/src/lib/auto-care-db';
import { getDatabase } from '../../apps/desktop/src/lib/db';

describe('Vehicle History Normalization, Tauri Mock Alignment & Order Sanitization', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as any).__TAURI_INTERNALS__;
    setupTauriBrowserMock();
  });

  it('normalizes registration plates consistently without altering stored values', () => {
    expect(normalizePlate('BZH 402')).toBe('BZH402');
    expect(normalizePlate(' bzh-402 ')).toBe('BZH402');
    expect(normalizePlate('CCH-360')).toBe('CCH360');
    expect(normalizePlate('LDDSD 765')).toBe('LDDSD765');
  });

  it('identifies phone-as-plate shadow duplicate vehicle records', () => {
    expect(looksLikePhoneNumber('0300-8372096')).toBe(true);
    expect(looksLikePhoneNumber('CCH-360')).toBe(false);
    expect(
      isShadowPhoneVehicle({
        licensePlate: '0300-8372096',
        make: 'CCX-706',
        model: 'Vehicle',
      })
    ).toBe(true);
    expect(
      isShadowPhoneVehicle({
        licensePlate: 'CCH-360',
        make: 'Suzuki',
        model: 'Alto',
      })
    ).toBe(false);
  });

  it('preserves existing vehicle license_plate format when upserting via normalized match', async () => {
    const tenantId = 'test-tenant-norm';
    const v1 = await vehicleRepo.upsertByPlate({
      tenantId,
      licensePlate: 'BZH 402',
      make: 'Nissan',
      model: 'Dayz',
      mileage: 76040,
    });
    expect(v1.licensePlate).toBe('BZH 402');

    const v2 = await vehicleRepo.upsertByPlate({
      tenantId,
      licensePlate: 'BZH-402',
      make: 'Nissan',
      model: 'Dayz',
      mileage: 81000,
    });
    expect(v2.licensePlate).toBe('BZH 402');
    expect(v2.mileage).toBe(81000);
  });

  it('inserts 19-column pos_orders in tauri-mock without shifting total/items/created_at', async () => {
    const db = await getDatabase();
    const now = 1797441005527;
    const itemsJson = JSON.stringify([{ id: 'p1', name: 'HAVOLINE 10W30', price: 5100, quantity: 1, type: 'product' }]);

    await db.execute(
      `INSERT INTO pos_orders (id, tenant_id, order_number, status, customer_name, customer_id, customer_phone, vehicle_plate_number, vehicle_make_model, vehicle_mileage, payment_method, subtotal, tax, total, paid_amount, items, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        'ord-1',
        't-mock',
        855,
        'PAID',
        'IMDAD ALI',
        null,
        '0311-3161777',
        'CCH-360',
        'Suzuki Alto',
        '70386',
        'cash',
        6000,
        0,
        6000,
        6000,
        itemsJson,
        null,
        now,
        now,
      ]
    );

    const rows = await db.select<any[]>('SELECT * FROM pos_orders WHERE tenant_id = ?', ['t-mock']);
    expect(rows).toHaveLength(1);
    expect(rows[0].customer_phone).toBe('0311-3161777');
    expect(rows[0].vehicle_plate_number).toBe('CCH-360');
    expect(rows[0].total).toBe(6000);
    expect(JSON.parse(rows[0].items)).toHaveLength(1);
    expect(rows[0].created_at).toBe(now);
  });

  it('self-heals previously shifted rows in genx_sql_pos_orders on read', async () => {
    const shiftedRow = {
      id: 'shifted-1',
      tenant_id: 't-shifted',
      order_number: 223,
      status: 'PAID',
      customer_name: 'M.SALEEM',
      customer_id: null,
      vehicle_plate_number: '0300-8372096',
      vehicle_make_model: 'CCX-706',
      vehicle_mileage: 'Suzuki Swift',
      payment_method: '22899',
      subtotal: 'cash',
      tax: 7750,
      total: 0,
      paid_amount: 7750,
      items: '7750',
      notes: JSON.stringify([{ id: '1', name: 'VALVOLINE 5W30', price: 6300, quantity: 1, type: 'product' }]),
      created_at: null,
      updated_at: 1795242031262,
    };
    localStorage.setItem('genx_sql_pos_orders', JSON.stringify([shiftedRow]));

    const db = await getDatabase();
    const rows = await db.select<any[]>('SELECT * FROM pos_orders WHERE tenant_id = ?', ['t-shifted']);
    expect(rows).toHaveLength(1);
    expect(rows[0].total).toBe(7750);
    expect(rows[0].vehicle_plate_number).toBe('CCX-706');
    expect(JSON.parse(rows[0].items)).toHaveLength(1);
  });

  it('sanitizes corrupted POSOrder payloads so POSOrdersPage never crashes', () => {
    const sanitized = sanitizePOSOrder({
      id: 'bad-1',
      tenantId: 't1',
      orderNumber: null,
      status: null,
      items: 7750,
      total: undefined,
      subtotal: 'not-a-number',
      createdAt: NaN,
    });

    expect(Array.isArray(sanitized.items)).toBe(true);
    expect(sanitized.items).toEqual([]);
    expect(sanitized.total).toBe(0);
    expect(sanitized.subtotal).toBe(0);
    expect(sanitized.status).toBe('ONGOING');
    expect(sanitized.orderNumber).toBe(1);
    expect(Number.isFinite(sanitized.createdAt)).toBe(true);
  });
});
