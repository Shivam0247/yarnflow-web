/**
 * Purchase Return Bill as the old FrmPlyPurchaseBill (Ftype PURRTN): the party's purchase bill lines of the year not
 * returned yet ('Pending GRN Challan List'), a line goes back once (PurS_PurRtn_Code) — part of its weight or all of
 * it, never more — and is listed again when the return goes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, postingsOf, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('PurRtn'); });
afterAll(async () => (await getApp()).close());

describe('purchase return of a purchase bill line', () => {
  it('lists the party lines, returns a line once, frees it when the return goes', async () => {
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-20', partyId: w.localSupplier.id, refNo: 'DO/77', vehicleNo: 'GJ05AB1234', creditDays: 3,
      lines: [{ itemId: w.item.id, lotNo: 'PR1', grade: 'A', brand: 'Reliance', qty: 500, rate: 120, discPct: 1, challanNo: 'CH-77', pcs: 10 },
              { itemId: w.item.id, lotNo: 'PR2', grade: 'A', brand: 'Reliance', qty: 300, rate: 120, challanNo: 'CH-78', pcs: 6 }] }));
    const list = async (except?: number) => (await w.api.ok(w.api.get(`/purchase-returns/bill-lines?partyId=${w.localSupplier.id}${except ? `&exceptId=${except}` : ''}`))) as any[];
    const lines = (await list()).filter((l) => l.voucherId === pb.id);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ number: pb.number, invNo: 'DO/77', challanNo: 'CH-77', lotNo: 'PR1', brand: 'Reliance', pcs: 10, qty: 500, rate: 120, discPct: 1, vehicleNo: 'GJ05AB1234', creditDays: 3 });

    // part of the weight goes back
    const rtn = await w.api.ok(w.api.post('/vouchers/purchase-returns', { date: '2026-10-05', partyId: w.localSupplier.id, refNo: 'DO/77', doNo: 'DO/77',
      lines: [{ itemId: w.item.id, lotNo: 'PR1', grade: 'A', brand: 'Reliance', qty: 120, rate: 120, gstRate: 5, challanNo: 'CH-77', pcs: 2, sourceLineId: lines[0].lineId }] }));
    expect(rtn.lines[0].sourceLineId).toBe(lines[0].lineId);
    const post = await postingsOf(w.db, rtn.id);
    expect(post.find((e) => e.account === w.localSupplier.name)!.debit).toBe(rtn.netAmount);

    // returned: off the list (the other line stays), not again, and not more than bought
    expect((await list()).some((l) => l.lineId === lines[0].lineId)).toBe(false);
    expect((await list()).some((l) => l.lineId === lines[1].lineId)).toBe(true);
    const again = await w.api.post('/vouchers/purchase-returns', { date: '2026-10-06', partyId: w.localSupplier.id, refNo: 'DO/77',
      lines: [{ itemId: w.item.id, qty: 10, rate: 120, gstRate: 5, sourceLineId: lines[0].lineId }] });
    expect(again.status).toBe(422);
    const over = await w.api.post('/vouchers/purchase-returns', { date: '2026-10-06', partyId: w.localSupplier.id, refNo: 'DO/77',
      lines: [{ itemId: w.item.id, qty: 301, rate: 120, gstRate: 5, sourceLineId: lines[1].lineId }] });
    expect(over.status).toBe(422);
    // the return being edited still sees its own line
    expect((await list(rtn.id)).some((l) => l.lineId === lines[0].lineId)).toBe(true);

    await w.api.ok(w.api.del(`/vouchers/purchase-returns/${rtn.id}`));
    expect((await list()).some((l) => l.lineId === lines[0].lineId)).toBe(true);
  });
});
