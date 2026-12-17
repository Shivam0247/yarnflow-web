/** Bank reconciliation: clearing dates give the balance as per bank; the books do not change. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('Bank reco'); });
afterAll(async () => (await getApp()).close());

describe('bank reconciliation', () => {
  it('lists entries, clears them and gives the bank balance', async () => {
    const rc = await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-06-05', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '000111', amount: 5000 }));
    const q = `/bank-reco?bankId=${w.bank.id}&from=2026-06-01&to=2026-06-30`;
    const a = await w.api.ok(w.api.get(q));
    expect(a.rows.find((r: any) => r.id === rc.id).deposit).toBe(5000);
    expect(a.balance.bank).toBe(a.balance.book - 5000);
    expect(await w.api.ok(w.api.put('/bank-reco', { entries: [{ id: rc.id, clearedDate: '07-06-2026' }] }))).toEqual({ updated: 1 });
    const b = await w.api.ok(w.api.get(q));
    expect(b.rows.find((r: any) => r.id === rc.id)).toBeUndefined();
    expect(b.balance.bank).toBe(b.balance.book);
    expect((await w.api.ok(w.api.get(q + '&show=all'))).rows.find((r: any) => r.id === rc.id).clearedDate).toBe('07-06-2026');
    expect((await w.api.put('/bank-reco', { entries: [{ id: rc.id, clearedDate: '7/6/26' }] })).status).toBe(422);
  });

  it('has the old Cleared / Statement views, the old date checks and the Excel auto reco', async () => {
    const dep = await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-07-05', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '000222', amount: 7000 }));
    const dep2 = await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-07-06', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '000223', amount: 1200 }));
    const base = `/bank-reco?bankId=${w.bank.id}&from=2026-07-01&to=2026-07-31`;
    // old messages
    const early = await w.api.put('/bank-reco', { entries: [{ id: dep.id, clearedDate: '04-07-2026' }] });
    expect(early.status).toBe(422); expect(JSON.stringify(early.body)).toContain('Date should be grater than recieve date.');
    const out = await w.api.put('/bank-reco', { entries: [{ id: dep.id, clearedDate: '05-04-2027' }] });
    expect(out.status).toBe(422); expect(JSON.stringify(out.body)).toContain('Please Enter Date Between 01-04-2026 TO 31-03-2027');
    // statement: every uncleared entry up to To, deposits first; bank = ledger − deposits + issues
    const st = await w.api.ok(w.api.get(base + '&show=statement'));
    expect(st.rows.map((r: any) => r.id)).toEqual(expect.arrayContaining([dep.id, dep2.id]));
    expect(st.balance.bank).toBe(Math.round((st.balance.book - st.balance.unclearedDeposits + st.balance.unclearedWithdrawals) * 100) / 100);
    // Excel auto reco: same amount + cheque no; a line without cheque no only with "without cheque no"
    const lines = [{ date: '2026-07-08', chq: '222', cr: 7000 }, { date: '2026-07-09', chq: '', cr: 1200 }, { date: '2026-07-09', chq: '9', dr: 55 }];
    const m1 = await w.api.ok(w.api.post('/bank-reco/auto-match', { bankId: w.bank.id, from: '2026-07-01', to: '2026-07-31', lines }));
    expect(m1.rows.map((r: any) => r.status)).toEqual(['Matched', 'Not Found', 'Not Found']);
    expect(m1.rows[0]).toMatchObject({ voucherId: dep.id, clearedDate: '08-07-2026' });
    const m2 = await w.api.ok(w.api.post('/bank-reco/auto-match', { bankId: w.bank.id, from: '2026-07-01', to: '2026-07-31', withoutCheque: true, lines }));
    expect(m2.rows[1]).toMatchObject({ status: 'Matched', voucherId: dep2.id });
    await w.api.ok(w.api.put('/bank-reco', { entries: [{ id: dep.id, clearedDate: '08-07-2026' }] }));
    const m3 = await w.api.ok(w.api.post('/bank-reco/auto-match', { bankId: w.bank.id, from: '2026-07-01', to: '2026-07-31', lines }));
    expect(m3.rows[0].status).toBe('Already Reco');
    const cl = await w.api.ok(w.api.get(base + '&show=cleared'));
    expect(cl.rows.map((r: any) => r.id)).toContain(dep.id);
    expect(cl.rows.map((r: any) => r.id)).not.toContain(dep2.id);
  });
});
