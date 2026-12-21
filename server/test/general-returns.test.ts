/**
 * General Sale Return / General Purchase Return Bill as the old FrmPlyPurchaseBill (Ftype GENSALRTN / GENPURRTN):
 * the general bill turned round. The sale return credits the party and debits the line's account with GST reversed;
 * the purchase return debits the party and credits the account. Neither moves stock. GST returns count them with
 * the sale / purchase returns.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, postingsOf, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('GenRet'); });
afterAll(async () => (await getApp()).close());

describe('general returns', () => {
  it('a new company has a book for each return', async () => {
    const r = (await w.api.ok(w.api.get('/masters/books'))) as any; const books: any[] = Array.isArray(r) ? r : r.data;
    expect(books.filter((b) => b.voucherType === 'GENERAL_SALE_RETURN')).toHaveLength(1);
    expect(books.filter((b) => b.voucherType === 'GENERAL_PURCHASE_RETURN')).toHaveLength(1);
  });

  it('general sale return credits the party, reverses the account and GST, moves no stock', async () => {
    const before = (await w.api.ok(w.api.get('/vouchers/general-sale-returns/next-number'))).number;
    expect(before).toMatch(/^GSR/);
    const v = await w.api.ok(w.api.post('/vouchers/general-sale-returns', { date: '2026-09-25', partyId: w.customer.id, refNo: 'R/1',
      lines: [{ itemId: w.service.id, accountId: w.expense.id, qty: 10, rate: 100, gstRate: 18 }] }));
    expect(v.type).toBe('GENERAL_SALE_RETURN');
    expect(v.netAmount).toBe(1180);
    const post = await postingsOf(w.db, v.id);
    expect(post.find((e) => e.account === w.customer.name)!.credit).toBe(1180);
    expect(post.find((e) => e.account === 'Office Rent')!.debit).toBe(1000);
    const dr = post.reduce((a, e) => a + Number(e.debit || 0), 0); const cr = post.reduce((a, e) => a + Number(e.credit || 0), 0);
    expect(dr).toBeCloseTo(cr, 2);
    const mv = await w.db.execute(sql`select count(*)::int as n from stock_entries where voucher_id = ${v.id}`);
    expect((mv.rows[0] as { n: number }).n).toBe(0);
  });

  it('general purchase return debits the party and credits the account', async () => {
    const v = await w.api.ok(w.api.post('/vouchers/general-purchase-returns', { date: '2026-09-26', partyId: w.localSupplier.id, refNo: 'PR/1',
      lines: [{ itemId: w.service.id, accountId: w.expense.id, qty: 5, rate: 200, gstRate: 0 }] }));
    expect(v.type).toBe('GENERAL_PURCHASE_RETURN');
    const post = await postingsOf(w.db, v.id);
    expect(post.find((e) => e.account === w.localSupplier.name)!.debit).toBe(1000);
    expect(post.find((e) => e.account === 'Office Rent')!.credit).toBe(1000);
  });
});
