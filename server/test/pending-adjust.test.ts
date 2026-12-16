/**
 * Pending Bill Adjustment as the old FrmPendingAdjustment (OTHERBILL): the party's pending bills of the Type are listed
 * (old FrmPendingBillAdjustment), the ticked ones are closed for the amount typed without a posting; the bill's
 * outstanding counts it as received; the note cannot then be edited or deleted; the entry reopens, is changed and
 * deleted with the old messages.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
let disc: number; let book: number; let dn1: any; let dn2: any;
beforeAll(async () => {
  w = await makeWorld('PendingAdj');
  const lk = await w.api.ok(w.api.get('/lookups'));
  disc = lk.ledgers.find((a: any) => /Rate Difference/.test(a.name)).id;
  const mk = (amount: number, date: string) => w.api.ok(w.api.post('/vouchers/debit-notes', {
    format: 'journal', date, partyId: w.customer.id, amount, lines: [{ accountId: w.customer.id }], extra: { noteEntry: '1', secondAccountId: String(disc), beforeTax: String(amount) }
  }));
  dn1 = await mk(1000, '2026-06-01');
  dn2 = await mk(500, '2026-06-10');
  const b = await w.db.execute<{ id: number }>(sql`select id from books where company_id = ${w.company.id} and voucher_type = 'PENDING_ADJUSTMENT' order by id limit 1`);
  book = b.rows.length ? Number(b.rows[0].id)
    : Number((await w.db.execute<{ id: number }>(sql`insert into books (company_id, name, voucher_type, prefix, padding, with_fy_suffix) values (${w.company.id}, 'Pending adjustment', 'PENDING_ADJUSTMENT', '', 0, true) returning id`)).rows[0].id);
});
afterAll(async () => (await getApp()).close());

const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();
const pendingOf = async (id: number) => Number((await w.api.ok(w.api.get(`/vouchers/debit-notes/${id}`))).pending);

describe('Pending Bill Adjustment', () => {
  it('lists, saves, settles, guards the note, reopens, changes and deletes as the old software', async () => {
    const meta = await w.api.ok(w.api.get('/pending-bill-adjustments/meta'));
    expect(meta.types).toEqual(['SALRTN', 'PURRTN', 'CRNT', 'DBNT', 'GENSAL', 'GENSALRTN', 'GENPUR', 'GENPURRTN']);
    expect(meta.basedOn).toContain('Bad Debts');
    expect(await pendingOf(dn1.id)).toBe(1000);

    const list = await w.api.ok(w.api.get('/pending-bill-adjustments/bills?' + q({ type: 'DBNT', partyId: w.customer.id, date: '2026-07-01' })));
    expect(list.rows.map((r: any) => [r.billNo, r.net, r.paid, r.pending, r.chk])).toEqual([[dn1.number, 1000, 0, 1000, false], [dn2.number, 500, 0, 500, false]]);
    expect(list.rows[0].diffDays).toBe(Math.max(0, 30 - list.rows[0].crDays));

    const body = { bookId: book, date: '2026-07-01', partyId: w.customer.id, type: 'DBNT', basedOn: 'Waived', remark: 'old notes', rows: [{ billId: dn1.id, amount: 1000 }, { billId: dn2.id, amount: 200 }] };
    expect((await w.api.post('/pending-bill-adjustments', { ...body, rows: [] })).status).toBe(422);
    expect((await w.api.post('/pending-bill-adjustments', { ...body, rows: [{ billId: dn2.id, amount: 600 }] })).status).toBe(422);
    const saved = await w.api.ok(w.api.post('/pending-bill-adjustments', body));
    expect(saved.message).toBe(`Bill Save Successfully With No. : - ${saved.number}`);
    expect(await pendingOf(dn1.id)).toBe(0);
    expect(await pendingOf(dn2.id)).toBe(300);
    // no posting
    expect(Number((await w.db.execute<{ n: number }>(sql`select count(*) as n from ledger_entries where voucher_id = ${saved.id}`)).rows[0].n)).toBe(0);

    // the note is now adjusted: not changed or deleted
    const del = await w.api.del(`/vouchers/debit-notes/${dn1.id}`);
    expect(del.status).toBe(409);
    expect(JSON.stringify(del.body)).toContain('It Was Already Adjust In Pending Bill Adjustment');

    const open = await w.api.ok(w.api.get('/pending-bill-adjustments/' + saved.id));
    expect(open).toMatchObject({ number: saved.number, type: 'DBNT', basedOn: 'Waived', remark: 'old notes', amount: 1200, adjBillNo: `${dn1.number},${dn2.number}` });
    expect(open.rows.filter((r: any) => r.chk).map((r: any) => [r.billNo, r.amount, r.pending])).toEqual([[dn1.number, 1000, 1000], [dn2.number, 200, 500]]);
    // a bill fully adjusted elsewhere is not listed for a new entry
    const again = await w.api.ok(w.api.get('/pending-bill-adjustments/bills?' + q({ type: 'DBNT', partyId: w.customer.id })));
    expect(again.rows.map((r: any) => [r.billNo, r.pending])).toEqual([[dn2.number, 300]]);

    await w.api.ok(w.api.put('/pending-bill-adjustments/' + saved.id, { ...body, rows: [{ billId: dn2.id, amount: 500 }] }));
    expect(await pendingOf(dn1.id)).toBe(1000);
    expect(await pendingOf(dn2.id)).toBe(0);
    const ls = await w.api.ok(w.api.get('/pending-bill-adjustments?' + q({ bookId: book })));
    expect(ls.map((r: any) => [r.number, r.amount, r.type])).toEqual([[saved.number, 500, 'DBNT']]);
    expect((await w.api.ok(w.api.get('/pending-bill-adjustments/nav?' + q({ bookId: book, dir: 'last' })))).id).toBe(saved.id);

    const gone = await w.api.ok(w.api.del('/pending-bill-adjustments/' + saved.id));
    expect(gone.message).toBe(`Bill Deleted Successfully With No. :- ${saved.number}`);
    expect(await pendingOf(dn2.id)).toBe(500);
  });
});
