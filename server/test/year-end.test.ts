/**
 * Year End Process as the old FrmYearEndProcess: the year's profit from the Profit & Loss accounts, the partner
 * share checks (old messages), the PLJV entries that close every Profit & Loss account into the Profit & Loss
 * Account and the profit into the partners, the year locked after; Revert deletes them and opens the year; the
 * stock JV on the To date and the next day.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { books } from '../src/db/schema.js';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => {
  w = await makeWorld('YearEnd');
  await w.db.insert(books).values({ companyId: w.company.id, voucherType: 'JOURNAL', name: 'AUTO JOURNAL VOUCHAR', prefix: 'AJV', padding: 1, withFySuffix: false, extra: { Bok_TraType: '21' } } as never);
});
afterAll(async () => (await getApp()).close());

describe('Year end process', () => {
  it('shares the profit, closes the P&L accounts, locks and reverts the year', async () => {
    const line = { itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 200 };
    await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-05-02', partyId: w.supplier.id, supplierBillNo: 'YE-1', lines: [{ ...line, rate: 150 }] }));
    await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-05-10', partyId: w.customer.id, lines: [line] }));
    const m = await w.api.ok(w.api.get('/year-end'));
    expect(m.done).toBe(false);
    expect(m.profitLoss).toBe(5000);
    expect(m.kind).toBe('Profit');
    const cap = m.partners.find((p: any) => p.name === 'Capital A/c');
    expect(cap).toBeTruthy();

    const run = (shares: any[], password = w.admin.password) => w.api.post('/year-end/run', { to: '2027-03-31', password, shares });
    const msg = async (p: any) => { const r = await p; expect(r.status).toBe(422); return r.body.error.message; };
    expect(await msg(run([{ id: cap.id, ratio: 0, amount: 0 }]))).toBe('Please Enter Ration For Propritor/Partners.');
    expect(await msg(run([{ id: cap.id, ratio: 100, amount: 0 }]))).toBe('Please Share Amount Before Start Process');
    expect(await msg(run([{ id: cap.id, ratio: 100, amount: 4000 }]))).toBe('Please Check Sharing Amount And Profit/Loss Amount Not Matched');
    expect(await msg(run([{ id: cap.id, ratio: 100, amount: 5000 }], 'wrong'))).toBe('Invalid Password');
    const done = await w.api.ok(run([{ id: cap.id, ratio: 100, amount: 5000 }]));
    expect(done.message).toBe('Year End Process Completed Successfully....');

    // every P&L account is nil, the profit sits in the capital account, the year is locked
    const bal = (await w.db.execute<{ n: string; cap: string }>(sql`
      select (select count(*) from (select e.account_id from ledger_entries e join accounts a on a.id = e.account_id join account_groups g on g.id = a.group_id
         where e.company_id = ${w.company.id} and g.nature in ('INCOME', 'EXPENSE') group by e.account_id having round(sum(e.debit - e.credit), 2) <> 0) x) as n,
        (select sum(credit - debit) from ledger_entries where company_id = ${w.company.id} and account_id = ${cap.id} and subtype = 'PLJV') as cap`)).rows[0];
    expect(Number(bal.n)).toBe(0);
    expect(Number(bal.cap)).toBe(5000);
    const after = await w.api.ok(w.api.get('/year-end'));
    expect(after.done).toBe(true);
    const ins = await w.api.post('/vouchers/sale-bills', { date: '2026-06-10', partyId: w.customer.id, lines: [line] });
    expect(ins.status).toBe(423);

    const rv = await w.api.ok(w.api.post('/year-end/revert', { password: w.admin.password }));
    expect(rv.message).toBe('Year End Revert Process Completed.');
    expect(rv.deleted).toBeGreaterThan(1);
    expect((await w.api.ok(w.api.get('/year-end'))).profitLoss).toBe(5000);
    await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-06-10', partyId: w.customer.id, lines: [line] }));
  });

  it('passes the stock JV and keeps the mapping', async () => {
    const mk = (name: string) => w.api.ok(w.api.post('/masters/accounts', { name, groupId: w.g('Stock-in-hand'), kind: 'OTHER' }));
    const cs = await mk('Closing Stock'), ci = await mk('Closing Stock Inventory'), oi = await mk('Opening Stock');
    const base = { to: '2027-03-31', closingStockId: cs.id, closingInvId: ci.id, openingInvId: oi.id, amount: 12345 };
    expect((await w.api.ok(w.api.post('/year-end/stock-jv', { ...base, onlyClosing: false, onlyOpening: false }))).message).toBe('Stock Account Mapping Save Successfully....');
    const m = await w.api.ok(w.api.get('/year-end'));
    expect(m.stock).toMatchObject({ closingStockId: cs.id, closingInvId: ci.id, openingInvId: oi.id });
    const nx = await w.api.post('/year-end/stock-jv', { ...base, onlyClosing: true, onlyOpening: true });
    expect(nx.status).toBe(422); expect(nx.body.error.message).toContain('Create the next year');
    expect((await w.api.ok(w.api.post('/year-end/stock-jv', { ...base, onlyClosing: true, onlyOpening: false }))).message).toBe('Stock JV Save Successfully....');
    await w.api.ok(w.api.post('/year-end/stock-jv', { ...base, amount: 20000, onlyClosing: true, onlyOpening: false }));
    const r = (await w.db.execute<{ dr: string; n: string }>(sql`select sum(debit) as dr, count(*) as n from ledger_entries where account_id = ${ci.id}`)).rows[0];
    expect(Number(r.dr)).toBe(20000); expect(Number(r.n)).toBe(1);
  });
});
