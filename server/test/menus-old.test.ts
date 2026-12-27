/**
 * The old menus brought over: user rights (old FormPermission), Adjustment Module, Update Broker / Crdays To All
 * Transaction, Update Data To Selected Party, On Account and Bank Payment Return vouchers.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, login, makeUser, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('OldMenus'); });
afterAll(async () => (await getApp()).close());
const line = () => ({ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 150 });

describe('old menus', () => {
  it('holds a user to the rights given in User Management', async () => {
    const u = await makeUser(w.db, 'ACCOUNTANT', [w.company.id]);
    const ua = await login(w.app, u.email, u.password, w.company.id, w.fy.id);
    // no rights set: works by role
    await ua.ok(ua.post('/vouchers/sale-bills', { date: '2026-08-10', partyId: w.customer.id, lines: [line()] }));
    const r = await w.api.ok(w.api.get('/users/' + u.id + '/rights'));
    expect(r.set).toBe(false);
    expect(r.forms.find((f: any) => f.id === 18).name).toBe('Sale Bill');
    const forms = r.forms.map((f: any) => (f.id === 18 ? { ...f, show: true, add: false, edit: true } : f.id === 20 ? { ...f, show: true, add: true } : f));
    expect((await w.api.ok(w.api.put('/users/' + u.id + '/rights', { forms }))).message).toBe('Save Successfully...');
    const no = await ua.post('/vouchers/sale-bills', { date: '2026-08-11', partyId: w.customer.id, lines: [line()] });
    expect(no.status).toBe(403);
    expect(no.body.error.message).toBe("You Don't Have Add Permission In Sale Bill...!!!");
    const me = await ua.ok(ua.get('/auth/me'));
    expect(me.rights['18']).toBe('SE');
    expect((await ua.post('/masters/accounts', { name: 'X Party', groupId: w.g('Surat Debtors'), kind: 'CUSTOMER' })).status).toBe(403);
    // Show: the sale bills open; purchase bills (no Show) do not, as the list or one bill
    expect((await ua.get('/vouchers/sale-bills')).status).toBe(200);
    const pl = await ua.get('/vouchers/purchase-bills');
    expect(pl.status).toBe(403);
    expect(pl.body.error.message).toBe("You Don't Have Show Permission In Purchase Bill...!!!");
  });

  it('adjusts an on-account receipt against bills (Adjustment Module)', async () => {
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-09-01', partyId: w.smallCustomer.id, lines: [line()] }));
    const rc = await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-09-05', partyId: w.smallCustomer.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 1000, subtype: 'BANKRECON' }));
    expect(rc.subtype).toBe('BANKRECON');
    const d = await w.api.ok(w.api.get('/adjustment-module?partyId=' + w.smallCustomer.id + '&asOn=2026-09-30&kind=BANK/CASH'));
    expect(d.entries.find((e: any) => e.id === rc.id)).toMatchObject({ ftype: 'BANKRECON', pending: 1000 });
    const bill = d.bills.find((b: any) => b.id === sb.id);
    expect(bill.pending).toBeGreaterThan(1000);
    const over = await w.api.post('/adjustment-module', { partyId: w.smallCustomer.id, asOn: '2026-09-30', entryId: rc.id, bills: [{ billId: sb.id, amount: 1200 }] });
    expect(over.status).toBe(422);
    expect((await w.api.ok(w.api.post('/adjustment-module', { partyId: w.smallCustomer.id, asOn: '2026-09-30', entryId: rc.id, bills: [{ billId: sb.id, amount: 1000 }] }))).message).toBe('Save Successfully....');
    const d2 = await w.api.ok(w.api.get('/adjustment-module?partyId=' + w.smallCustomer.id + '&asOn=2026-09-30&kind=BANK/CASH'));
    expect(d2.entries.find((e: any) => e.id === rc.id)).toBeUndefined();
    expect(d2.bills.find((b: any) => b.id === sb.id).pending).toBeCloseTo(bill.pending - 1000, 2);
  });

  it('updates broker / credit days of an order to all its transactions', async () => {
    const so = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: '2026-10-01', partyId: w.customer.id, creditDays: 30, lines: [{ itemId: w.item.id, qty: 500, rate: 150 }] }));
    const full = await w.api.ok(w.api.get('/vouchers/sales-orders/' + so.id));
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-10-05', partyId: w.customer.id, creditDays: 30, lines: [{ ...line(), sourceLineId: full.lines[0].id }] }));
    const bad = await w.api.post('/vouchers/sales-orders/' + so.id + '/update-all', { field: 'creditDays', value: 17, from: '2026-10-01', to: '2026-10-31', password: 'nope' });
    expect(bad.status).toBe(422);
    const r = await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/update-all', { field: 'creditDays', value: 17, from: '2026-10-01', to: '2026-10-31', password: w.admin.password }));
    expect(r.message).toBe('Updated Successfully...');
    const [b] = (await w.db.execute<any>(sql`select credit_days, due_date::text as due from vouchers where id = ${sb.id}`)).rows;
    expect(Number(b.credit_days)).toBe(17);
    expect(b.due).toBe('2026-10-22');
    await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/update-all', { field: 'broker', value: w.broker.id, from: '2026-10-01', to: '2026-10-31', password: w.admin.password }));
    const [b2] = (await w.db.execute<any>(sql`select broker_id from vouchers where id = ${sb.id}`)).rows;
    expect(Number(b2.broker_id)).toBe(w.broker.id);
  });

  it('updates the selected parties (Update Data To Selected Party)', async () => {
    const r = await w.api.ok(w.api.post('/masters/accounts/bulk-update', { ids: [w.customer.id, w.smallCustomer.id], set: { city: 'Navsari', brokerId: String(w.broker.id) } }));
    expect(r.updated).toBe(2);
    const a = await w.api.ok(w.api.get('/masters/accounts/' + w.smallCustomer.id));
    expect(a.city).toBe('Navsari');
    expect(a.brokerId).toBe(w.broker.id);
  });

  it('makes a bank payment return voucher', async () => {
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-07-01', partyId: w.supplier.id, supplierBillNo: 'PR-1', lines: [{ ...line(), rate: 120 }] }));
    await w.api.ok(w.api.post('/vouchers/payments', { date: '2026-07-05', partyId: w.supplier.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 500, allocations: [{ billId: pb.id, amount: 500 }] }));
    const pr = await w.api.ok(w.api.post('/vouchers/payment-returns', { date: '2026-07-06', partyId: w.supplier.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 200 }));
    expect(pr.number).toBeTruthy();
  });
});
