/**
 * Final Report as the old software: the Trail Balance agrees (Debit = Credit), every account with its opening, period
 * and closing; the Profit & Loss sets the Trading part (gross) above the Profit & Loss part (net) side by side with the
 * GROSS PROFIT carried down and brought forward; the Closing Balance typed is credited to Closing Stock and kept for the
 * period; the Balance Sheet shows the profit of the period under the liabilities.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { indian } from '../src/services/finalReports.js';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => {
  w = await makeWorld('FinalRep');
  await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-05-10', partyId: w.localSupplier.id, refNo: 'FR/1', lines: [{ itemId: w.item.id, lotNo: 'F1', grade: 'A+', qty: 1000, rate: 150 }] }));
  await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-06-10', partyId: w.customer.id, brokerId: w.broker.id, lines: [{ itemId: w.item.id, lotNo: 'F1', grade: 'A+', qty: 600, rate: 200 }] }));
});
afterAll(async () => (await getApp()).close());
const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();

describe('Final Report', () => {
  it('formats as the old FormatIndianFloat', () => {
    expect(indian(12345678.9)).toBe('1,23,45,678.90');
    expect(indian(999)).toBe('999.00');
  });

  it('Trail Balance agrees and lists every account', async () => {
    const tb = await w.api.ok(w.api.get('/final-report/trail-balance?' + q({ from: '2026-04-01', to: '2027-03-31' })));
    // the period agrees; what does not agree at the start (an opening left one-sided) is still out at the end
    expect(tb.diff.debitCredit).toBe(0);
    expect(tb.diff.closing).toBe(tb.diff.opening);
    const cust = tb.rows.find((r: any) => r.id === w.customer.id);
    expect(cust.db).toBeGreaterThan(0);
    expect(cust.closeDb).toBe(cust.db);
    // Display Only Non Zero Bal.: an account that came back to nil drops out
    const nz = await w.api.ok(w.api.get('/final-report/trail-balance?' + q({ from: '2026-04-01', to: '2027-03-31', nonZero: 1 })));
    expect(nz.rows.every((r: any) => r.closeDb + r.closeCr > 0)).toBe(true);
  });

  it('Profit & Loss: gross carried down and brought forward, closing stock credited and kept', async () => {
    const pl = await w.api.ok(w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', report: 2 }));
    // sold 1,20,000 (taxable) against bought 1,50,000: a gross loss
    expect(pl.gross.kind).toBe('GROSS LOSS');
    expect(pl.gross.amount).toBe(30000);
    const labels = pl.rows.flatMap((r: any) => [r.p1, r.p2]).filter(Boolean);
    expect(labels).toContain('GROSS LOSS(B\\F):');
    // a Closing Balance needs the Closing Stock accounts (old message)
    const noAcc = await w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', closing: 90000 });
    expect(noAcc.status).toBe(422);
    const cs = await w.api.ok(w.api.post('/masters/accounts', { name: 'CLOSING STOCK', groupId: w.g('Purchase Accounts'), kind: 'EXPENSE' }));
    const csi = await w.api.ok(w.api.post('/masters/accounts', { name: 'CLOSING STOCK -INVENTORY', groupId: w.g('Current Assets'), kind: 'ASSET' }));
    await w.db.execute(sql`update accounts set extra = coalesce(extra, '{}'::jsonb) || '{"P_InvType":"Closing Stock"}'::jsonb where id = ${cs.id}`);
    await w.db.execute(sql`update accounts set extra = coalesce(extra, '{}'::jsonb) || '{"P_InvType":"Closing Stock Inventory"}'::jsonb where id = ${csi.id}`);
    const pl2 = await w.api.ok(w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', closing: 90000 }));
    expect(pl2.gross).toEqual({ kind: 'GROSS PROFIT', amount: 60000 });
    expect(pl2.rows.some((r: any) => r.p2 === 'CLOSING STOCK' && r.cr === '90,000.00')).toBe(true);
    // the typed Closing Balance comes back for the same period
    expect((await w.api.ok(w.api.get('/final-report/closing?' + q({ from: '2026-04-01', to: '2027-03-31' })))).amount).toBe(90000);
    // Trading only / Profit & Loss only
    const t0 = await w.api.ok(w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', closing: 90000, report: 0 }));
    expect(t0.net).toBeNull();
    const t1 = await w.api.ok(w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', closing: 90000, report: 1 }));
    expect(t1.rows.find((r: any) => r.p2 === 'GROSS PROFIT(B\\F):')).toBeTruthy();
    expect(t1.net.amount).toBe(pl2.net.amount);
  });

  it('Balance Sheet: liabilities left, assets right, the profit of the period under them', async () => {
    const bs = await w.api.ok(w.api.post('/final-report/balance-sheet', { from: '2026-04-01', to: '2027-03-31', closing: 90000 }));
    const pl = await w.api.ok(w.api.post('/final-report/profit-loss', { from: '2026-04-01', to: '2027-03-31', closing: 90000 }));
    expect(bs.result.kind).toBe('PROFIT FOR THE PERIOD');
    // what does not balance: the profit of the period and any opening left one-sided
    const tb = await w.api.ok(w.api.get('/final-report/trail-balance?' + q({ from: '2026-04-01', to: '2027-03-31' })));
    expect(bs.result.amount).toBe(Math.round((pl.net.amount + tb.diff.opening) * 100) / 100);
    expect(bs.rows.some((r: any) => r.p2 === 'CLOSING STOCK -INVENTORY')).toBe(true);
    const custRow = bs.rows.find((r: any) => r.crId === w.customer.id);
    expect(custRow).toBeTruthy();
  });
});
