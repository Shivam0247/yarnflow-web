/**
 * Sale and purchase bills as the old trading software (FrmPlySaleBill / FrmPlyPurchaseBill):
 * TDS from the book's TDS section, one supplier invoice number per year, Enter on Bill No opens a saved bill,
 * a purchase bill takes any pending purchase order and may go over it, an old bill saves again as it was made.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
let pbBook: any;
beforeAll(async () => {
  w = await makeWorld('Bills');
  const lk = await w.api.ok(w.api.get('/lookups'));
  pbBook = lk.books.find((b: any) => b.voucherType === 'PURCHASE_BILL' && b.isDefault);
});
afterAll(async () => (await getApp()).close());

describe('purchase bill', () => {
  it('cuts TDS at the book rate (194Q 0.1 %) for a party marked for TDS with no rate of its own', async () => {
    await w.db.execute(sql`update books set extra = coalesce(extra, '{}'::jsonb) || '{"Bok_IsTds":"1"}'::jsonb where id = ${pbBook.id}`);
    await w.db.execute(sql`update accounts set tds_applicable = true, tds_rate = 0 where id = ${w.localSupplier.id}`);
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-20', partyId: w.localSupplier.id, refNo: 'LS/77', lines: [{ itemId: w.item.id, lotNo: 'T1', qty: 1000, rate: 150 }] }));
    expect(pb.tdsRate).toBe(0.1);
    expect(pb.tdsAmount).toBe(150);
  });

  it('refuses a supplier invoice number already billed in the year, and finds that bill', async () => {
    const r = await w.api.post('/vouchers/purchase-bills', { date: '2026-09-21', partyId: w.localSupplier.id, refNo: 'ls/77 ', lines: [{ itemId: w.item.id, lotNo: 'T2', qty: 10, rate: 150 }] });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/Party Invoice No Already Exists/);
    const f = await w.api.ok(w.api.get(`/purchase-bills/by-invoice?partyId=${w.localSupplier.id}&invNo=LS%2F77`));
    expect(f.bill.number).toBeTruthy();
    const n = await w.api.ok(w.api.get(`/vouchers/purchase-bills/by-number?number=${encodeURIComponent(f.bill.number)}`));
    expect(n.doc.id).toBe(f.bill.id);
    // the same number on another supplier is fine
    await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-21', partyId: w.supplier.id, refNo: 'LS/77', lines: [{ itemId: w.item.id, lotNo: 'T3', qty: 10, rate: 150 }] }));
  });

  it('bills any pending purchase order, over its quantity, and saves again after the order is complete', async () => {
    const po = await w.api.ok(w.api.post('/vouchers/purchase-orders', { date: '2026-09-22', partyId: w.supplier.id, lines: [{ itemId: w.item2.id, qty: 500, rate: 120 }] }));
    const pl = (await w.api.ok(w.api.get('/vouchers/purchase-orders/pending-lines?for=purchase-bills'))).find((l: any) => l.voucherId === po.id);
    expect(pl.partyName).toBe('Silvassa Mills');
    expect(pl).toHaveProperty('creditDays');
    // billed to another supplier, 540 kg on a 500 kg order (the old list shows every party's orders)
    const body = { date: '2026-09-23', partyId: w.localSupplier.id, refNo: 'LS/78', lines: [{ itemId: w.item2.id, lotNo: 'P1', qty: 540, rate: 120, sourceLineId: pl.lineId }] };
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', body));
    expect((await w.api.ok(w.api.get(`/vouchers/purchase-orders/${po.id}`))).status).toBe('COMPLETED');
    // opened and saved again: the order is complete, the bill still saves
    const again = await w.api.ok(w.api.put(`/vouchers/purchase-bills/${pb.id}`, { ...body, lines: [{ ...body.lines[0], qty: 545 }] }));
    expect(again.totalQty).toBe(545);
  });
});

describe('sale bill', () => {
  it('a sale bill number already saved is found by number', async () => {
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-09-25', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'T1', qty: 10, rate: 180 }] }));
    const n = await w.api.ok(w.api.get(`/vouchers/sale-bills/by-number?number=${encodeURIComponent(sb.number.toLowerCase())}`));
    expect(n.doc.id).toBe(sb.id);
    expect((await w.api.ok(w.api.get('/vouchers/sale-bills/by-number?number=NOPE-1'))).doc).toBeNull();
  });
});
