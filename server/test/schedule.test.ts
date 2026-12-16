/**
 * Dispatch schedule as the old trading software: order → purchase stock → schedule, and the sale bill made with it
 * in the schedule book's sale book (rate includes GST: bill rate = rate ÷ 1.05, bill total = qty × rate).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
let so: any, pb: any, ds: any, orderLine: any, stockLine: any;
beforeAll(async () => {
  w = await makeWorld('Schedule');
  // the schedule book makes its sale bill in the default sale book (old Bok_DispBaseSale_SlBkCode)
  const lk = await w.api.ok(w.api.get('/lookups'));
  const dsBook = lk.books.find((b: any) => b.voucherType === 'DISPATCH_SCHEDULE' && b.isDefault);
  const sbBook = lk.books.find((b: any) => b.voucherType === 'SALE_BILL' && b.isDefault);
  await w.db.execute(sql`update books set extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('autoSaleBookId', ${sbBook.id}::int, 'autoSaleBill', true) where id = ${dsBook.id}`);
});
afterAll(async () => (await getApp()).close());

describe('dispatch schedule from order and purchase stock', () => {
  it('lists the pending order line and the supplier group\'s purchase stock', async () => {
    pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-10', partyId: w.localSupplier.id, refNo: 'SYM/101', lines: [{ itemId: w.item2.id, brand: 'Garden', lotNo: 'G7', grade: 'A', qty: 1000, pcs: 20, rate: 120, challanNo: 'CH-55', challanDate: '2026-09-10' }] }));
    so = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: '2026-10-01', partyId: w.customer.id, millId: w.localSupplier.id, lines: [{ itemId: w.item2.id, grade: 'A', qty: 600, rate: 157.5 }] }));
    const orders = await w.api.ok(w.api.get('/dispatch-schedule/orders?to=2026-10-02'));
    orderLine = orders.rows.find((r: any) => r.voucherId === so.id);
    expect(orderLine.pending).toBe(600);
    expect(orderLine.millId).toBe(w.localSupplier.id);
    const stock = await w.api.ok(w.api.get(`/dispatch-schedule/stock?itemId=${w.item2.id}&supplierId=${w.localSupplier.id}`));
    stockLine = stock.rows.find((r: any) => r.purchaseId === pb.number);
    expect(stockLine.pendingQty).toBe(1000);
    expect(stockLine.challanNo).toBe('CH-55');
    // another supplier's group sees none of it
    const other = await w.api.ok(w.api.get(`/dispatch-schedule/stock?itemId=${w.item2.id}&supplierId=${w.supplier.id}`));
    expect(other.rows.find((r: any) => r.purchaseId === pb.number)).toBeUndefined();
  });

  const body = (qty: number, over: Record<string, unknown> = {}) => ({
    date: '2026-10-02', partyId: w.customer.id, millId: w.localSupplier.id, refNo: so.number, refDate: '2026-10-01',
    lines: [{ itemId: w.item2.id, brand: 'Garden', lotNo: 'G7', grade: 'A', qty, pcs: 10, rate: 157.5, challanNo: 'CH-55', purchaseRef: pb.number, sourceLineId: orderLine.lineId, stockLineId: stockLine.lineId }],
    ...over
  });

  it('refuses more than the purchase stock and a schedule before the purchase challan', async () => {
    const r = await w.api.post('/vouchers/dispatch-schedules', body(600, { lines: [{ ...body(600).lines[0], stockLineId: stockLine.lineId, qty: 600, sourceLineId: orderLine.lineId }] }));
    expect(r.status).not.toBe(422); // 600 ≤ 1000 is fine — checked below with a bigger take
    if (r.status < 300) await w.api.ok(w.api.del(`/vouchers/dispatch-schedules/${r.body.id}`));
    const pb2 = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-11', partyId: w.localSupplier.id, lines: [{ itemId: w.item2.id, lotNo: 'G8', grade: 'A', qty: 50, rate: 120 }] }));
    const st = await w.api.ok(w.api.get(`/dispatch-schedule/stock?itemId=${w.item2.id}&supplierId=${w.localSupplier.id}`));
    const small = st.rows.find((x: any) => x.purchaseId === pb2.number);
    const tooMuch = await w.api.post('/vouchers/dispatch-schedules', body(100, { lines: [{ ...body(100).lines[0], stockLineId: small.lineId }] }));
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.error.message).toMatch(/Stock Quantity is Nagative/);
    const early = await w.api.post('/vouchers/dispatch-schedules', body(10, { date: '2026-09-01' }));
    expect(early.status).toBe(422);
  });

  it('saves the schedule and its sale bill: rate less GST, total = qty × rate', async () => {
    ds = await w.api.ok(w.api.post('/vouchers/dispatch-schedules', body(500)));
    expect(ds.status).toBe('COMPLETED'); // billed in full at once
    expect(ds.netAmount).toBe(78750);
    expect(ds.lines[0].stockLineId).toBe(stockLine.lineId);
    expect(ds.autoBill.number).toBeTruthy();
    const bill = await w.api.ok(w.api.get(`/vouchers/sale-bills/${ds.autoBill.id}`));
    expect(bill.date).toBe('2026-10-02');
    expect(bill.lines[0].rate).toBe(150);
    expect(bill.lines[0].sourceLineId).toBe(ds.lines[0].id);
    expect(bill.netAmount).toBe(78750);
    expect(bill.lines[0].challanNo).toBe(ds.number);
    // the purchase stock and the order go down
    const st = await w.api.ok(w.api.get(`/dispatch-schedule/stock?itemId=${w.item2.id}&supplierId=${w.localSupplier.id}`));
    expect(st.rows.find((r: any) => r.lineId === stockLine.lineId).pendingQty).toBe(500);
    const orders = await w.api.ok(w.api.get('/dispatch-schedule/orders?to=2026-10-02'));
    expect(orders.rows.find((r: any) => r.lineId === orderLine.lineId).pending).toBe(100);
    // old FrmOrderGst: the order with a challan against it is not deleted, with the old message
    const del = await w.api.del(`/vouchers/sales-orders/${so.id}`);
    expect(del.status).toBe(409);
    expect(JSON.stringify(del.body)).toContain(`Dispatch Challan Found Agints this Order. Order No: ${so.number} - Challan No : ${ds.number}. So, You can not Delete this Order No`);
  });

  it('a change makes the bill again under the same number; delete removes both', async () => {
    const before = ds.autoBill.number;
    const up = await w.api.ok(w.api.put(`/vouchers/dispatch-schedules/${ds.id}`, body(400)));
    expect(up.autoBill.number).toBe(before);
    const bill = await w.api.ok(w.api.get(`/vouchers/sale-bills/${up.autoBill.id}`));
    expect(bill.netAmount).toBe(63000);
    await w.api.ok(w.api.del(`/vouchers/dispatch-schedules/${ds.id}`));
    expect((await w.api.get(`/vouchers/sale-bills/${up.autoBill.id}`)).status).toBe(404);
    const st = await w.api.ok(w.api.get(`/dispatch-schedule/stock?itemId=${w.item2.id}&supplierId=${w.localSupplier.id}`));
    expect(st.rows.find((r: any) => r.lineId === stockLine.lineId).pendingQty).toBe(1000);
  });

  it('keeps a schedule whose bill has an e-invoice', async () => {
    const d2 = await w.api.ok(w.api.post('/vouchers/dispatch-schedules', body(200)));
    await w.db.execute(sql`update vouchers set irn = 'IRN-TEST-1' where id = ${d2.autoBill.id}`);
    const r = await w.api.put(`/vouchers/dispatch-schedules/${d2.id}`, body(150));
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/E-Invoice Found/);
    expect((await w.api.del(`/vouchers/dispatch-schedules/${d2.id}`)).status).toBe(409);
  });
});
