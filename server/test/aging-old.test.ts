/** Aging Report (Outstanding) as the old FrmAgingReport: ledger debits by age, credits taken off the oldest first */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('AgingOld'); });
afterAll(async () => (await getApp()).close());

describe('old aging report', () => {
  it('ages a party ledger in the old buckets and columns', async () => {
    const line = { itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 100 };
    const old = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-05-01', partyId: w.smallCustomer.id, lines: [line] }));
    const nw = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-11-20', partyId: w.smallCustomer.id, lines: [line] }));
    await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-11-25', partyId: w.smallCustomer.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 400, subtype: 'BANKRECON' }));
    const r = await w.api.ok(w.api.get('/registers/run?key=osaging&from=2026-04-01&to=2026-11-30&format=' + encodeURIComponent('Party Wise')));
    expect(r.cols.map((c: any) => c.l).slice(0, 12)).toEqual(['Party Name', 'Address Details', 'Mobile No', 'Party Group', 'Ledger Balance', 'Outstanding Balance', 'DiffAmt', '0 To 30 Days', '31 To 60 Days', '61 To 90 Days', '91 To 120 Days', 'Above 120 Days']);
    const row = r.rows.find((x: any) => x.name === w.smallCustomer.name);
    expect(row).toBeTruthy();
    expect(row.d120).toBeCloseTo(Number(old.netAmount) - 400, 2);
    expect(row.d30).toBeCloseTo(Number(nw.netAmount), 2);
    expect(row.led).toBeCloseTo(Number(old.netAmount) + Number(nw.netAmount) - 400, 2);
  });
});
