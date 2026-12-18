/** Payables outstanding as the old OutStandingView: a supplier debit note (rate difference) not adjusted yet is a
 *  minus line of the supplier, and is gone once it is adjusted against the purchase bill. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
let disc = 0;
beforeAll(async () => {
  w = await makeWorld('PayNotes');
  const lk = await w.api.ok(w.api.get('/lookups'));
  disc = lk.ledgers.find((a: any) => /Rate Difference/.test(a.name)).id;
});
afterAll(async () => (await getApp()).close());

describe('payables with supplier debit notes', () => {
  it('lists an unadjusted supplier debit note as minus', async () => {
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-06-01', partyId: w.supplier.id, supplierBillNo: 'PN-1', lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 150 }] }));
    const dn = await w.api.ok(w.api.post('/vouchers/debit-notes', { format: 'journal', date: '2026-06-10', partyId: w.supplier.id, narration: 'Rate difference',
      extra: { secondAccountId: String(disc) }, lines: [{ accountId: w.supplier.id, credit: 500 }] }));
    const os = await w.api.ok(w.api.get('/reports/outstanding?side=payable&asOn=2026-06-30'));
    const mine = os.bills.filter((b: any) => b.partyId === w.supplier.id);
    expect(mine.find((b: any) => b.id === dn.id)).toMatchObject({ type: 'DEBIT_NOTE', pending: -500, net: -500 });
    const pbRow = mine.find((b: any) => b.id === pb.id);
    const party = os.parties.find((p: any) => p.partyId === w.supplier.id);
    expect(party.billsPending).toBeCloseTo(pbRow.pending - 500, 2);
    expect(party.onAccount).toBeCloseTo(0, 2);
  });
});
