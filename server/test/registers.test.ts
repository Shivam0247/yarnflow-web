/** Registers: every register and format runs; the sales register and trading stock agree with the bills */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World; let bill: any;
beforeAll(async () => {
  w = await makeWorld('Registers');
  await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-05-01', partyId: w.supplier.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 500, rate: 150 }] }));
  bill = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-06-01', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 180 }] }));
});
afterAll(async () => (await getApp()).close());
const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();

describe('registers', () => {
  it('runs every format and gives the right totals', async () => {
    const meta = await w.api.ok(w.api.get('/registers/meta'));
    for (const r of meta.registers) for (const f of r.formats) {
      const d = await w.api.ok(w.api.get('/registers/run?' + q({ key: r.key, format: f, from: '2026-04-01', to: '2027-03-31', companies: w.company.id })));
      expect(Array.isArray(d.rows), `${r.key} ${f}`).toBe(true);
    }
    const s = await w.api.ok(w.api.get('/registers/run?' + q({ key: 'salpur', format: 'Summary Register', choice: 'SAL', from: '2026-04-01', to: '2027-03-31', companies: w.company.id })));
    expect(s.rows.map((r: any) => r.number)).toEqual([bill.number]);
    expect(s.rows[0].net).toBe(Number(bill.netAmount));
    const st = await w.api.ok(w.api.get('/registers/run?' + q({ key: 'trdstk', format: 'Item Wise', from: '2026-04-01', to: '2027-03-31', companies: w.company.id })));
    const it = st.rows.find((r: any) => r.item === w.item.name);
    expect(it).toMatchObject({ in: 500, out: 100, closing: 400 });
    const os = await w.api.ok(w.api.get('/registers/run?' + q({ key: 'osbill', format: 'Bill Wise Outstanding', from: '2026-04-01', to: '2027-03-31', companies: w.company.id })));
    expect(os.rows.find((r: any) => r.number === bill.number).pending).toBe(Number(bill.netAmount));
  });
});
