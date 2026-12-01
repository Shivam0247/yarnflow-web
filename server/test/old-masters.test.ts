/**
 * The old software's masters: the small ones (Area, City, Unit, TDS, Tax Slab …), Block Party, Opening Master,
 * Partner Ratio and Item Opening Master — and that they are one for every company of the group.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('OldMasters'); });
afterAll(async () => (await getApp()).close());

describe('small masters', () => {
  it('keeps a city under its state, refuses a second one of the same name, and deletes it', async () => {
    const st = await w.api.ok(w.api.post('/masters/states', { name: 'Gujarat' }));
    const c = await w.api.ok(w.api.post('/masters/cities', { name: 'Navsari', extra: { parentId: st.id } }));
    expect(c.kind).toBe('CITY');
    expect(c.extra.parentId).toBe(st.id);
    const dup = await w.api.post('/masters/cities', { name: ' navsari ' });
    expect(dup.status).toBe(409);
    // another kind may share the name
    await w.api.ok(w.api.post('/masters/areas', { name: 'Navsari' }));
    const list = await w.api.ok(w.api.get('/masters/cities'));
    expect(list.data.map((x: any) => x.name)).toEqual(['Navsari']);
    const lk = await w.api.ok(w.api.get('/lookups'));
    expect(lk.cities.find((x: any) => x.name === 'Navsari').parentId).toBe(st.id);
    await w.api.ok(w.api.del(`/masters/cities/${c.id}`));
    // a city on a party stays
    const sc = await w.api.ok(w.api.post('/masters/cities', { name: 'Surat' }));
    expect((await w.api.del(`/masters/cities/${sc.id}`)).status).toBe(409);
    expect((await w.api.get(`/masters/cities/${c.id}`)).status).toBe(404);
  });

  it('a tax slab keeps its rate rows, a TDS section its rate', async () => {
    const t = await w.api.ok(w.api.post('/masters/tax-slabs', { code: '9', name: 'YARN 5%', extra: { Tax_Category: '0', rates: [{ cgst: '2.5', sgst: '2.5', igst: '5', cess: '0', date: '2017-07-01' }] } }));
    expect(t.extra.rates[0].igst).toBe('5');
    const s = await w.api.ok(w.api.post('/masters/tds', { code: '5', name: '194Q', extra: { Tds_Per: '0.1', Tds_Type: '0' } }));
    const lk = await w.api.ok(w.api.get('/lookups'));
    expect(lk.tdsSections.find((x: any) => x.id === s.id).rate).toBe(0.1);
  });

  it('a grade made here is offered on entries with a code of its own', async () => {
    const g = await w.api.ok(w.api.post('/masters/grades', { name: 'AA' }));
    const lk = await w.api.ok(w.api.get('/lookups'));
    expect(lk.grades.find((x: any) => x.name === 'AA').code).toBe('G' + g.id);
  });

  it('a grade on a bill line stays', async () => {
    const g = await w.api.ok(w.api.post('/masters/grades', { name: 'ZZ1' }));
    await w.api.ok(w.api.post('/vouchers/sales-orders', { date: '2026-09-01', partyId: w.customer.id, lines: [{ itemId: w.item.id, grade: 'ZZ1', qty: 10, rate: 100 }] }));
    expect((await w.api.del(`/masters/grades/${g.id}`)).status).toBe(409);
  });
});

describe('block party, opening master, partner ratio, item opening', () => {
  it('blocks a party with the old remark and unblocks it', async () => {
    await w.api.ok(w.api.patch(`/masters/accounts/${w.customer.id}`, { status: 'BLOCKED', extra: { Blok_Rmk: 'GST BANDH', Blok_Type: 'PARTY', Blok_Uname: 'admin', Blok_UDatetime: '2026-12-02 10:00' } }));
    const b = await w.api.ok(w.api.get('/masters/accounts?status=BLOCKED'));
    const row = b.data.find((x: any) => x.id === w.customer.id);
    expect(row.extra.Blok_Rmk).toBe('GST BANDH');
    await w.api.ok(w.api.patch(`/masters/accounts/${w.customer.id}`, { status: 'ACTIVE', extra: { Blok_Rmk: '', Blok_Type: '', Blok_Uname: '', Blok_UDatetime: '' } }));
    const a = await w.api.ok(w.api.get(`/masters/accounts/${w.customer.id}`));
    expect(a.status).toBe('ACTIVE');
    expect(a.extra?.Blok_Rmk).toBeUndefined();
  });

  it('sets a party opening balance for this company and changes it', async () => {
    await w.api.ok(w.api.put(`/opening-master/${w.customer.id}`, { amount: 25000, drcr: 'DR' }));
    let r = (await w.api.ok(w.api.get('/opening-master'))).rows.find((x: any) => x.id === w.customer.id);
    expect(r.amount).toBe(25000);
    expect(r.drcr).toBe('DR');
    await w.api.ok(w.api.put(`/opening-master/${w.customer.id}`, { amount: 1200, drcr: 'CR' }));
    r = (await w.api.ok(w.api.get('/opening-master'))).rows.find((x: any) => x.id === w.customer.id);
    expect(r.amount).toBe(1200);
    expect(r.drcr).toBe('CR');
    // the ledger opens with it
    const acc = await w.api.ok(w.api.get(`/masters/accounts/${w.customer.id}`));
    expect(acc.balanceSigned).toBeLessThanOrEqual(-1200);
  });

  it('partner ratios share out 100 %', async () => {
    const rows = (await w.api.ok(w.api.get('/partner-ratios'))).rows;
    expect(rows.length).toBeGreaterThan(0);
    const bad = await w.api.put('/partner-ratios', { rows: [{ id: rows[0].id, ratio: 60 }] });
    expect(bad.status).toBe(422);
    const ok = await w.api.ok(w.api.put('/partner-ratios', { rows: [{ id: rows[0].id, ratio: 100 }] }));
    expect(ok.rows.find((x: any) => x.id === rows[0].id).ratio).toBe(100);
  });

  it('item opening stock becomes the year\'s opening stock document', async () => {
    await w.api.ok(w.api.put('/item-opening-master', { rows: [{ id: w.item2.id, qty: 250, rate: 140 }] }));
    let r = (await w.api.ok(w.api.get('/item-opening-master'))).rows.find((x: any) => x.id === w.item2.id);
    expect(r.qty).toBe(250);
    expect(r.rate).toBe(140);
    await w.api.ok(w.api.put('/item-opening-master', { rows: [{ id: w.item2.id, qty: 0, rate: 0 }] }));
    r = (await w.api.ok(w.api.get('/item-opening-master'))).rows.find((x: any) => x.id === w.item2.id);
    expect(r.qty).toBe(0);
  });

  it('counts every master in one go', async () => {
    const n = await w.api.ok(w.api.get('/masters-summary'));
    expect(n.states).toBeGreaterThan(0);
    expect(n).toHaveProperty('tax-slabs');
    expect(n).toHaveProperty('opening');
  });
});
