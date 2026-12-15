/**
 * Auto DebitNote (Interest) as the old frmAutoDebitNote: Get Data lists the receipts of the dates against the party's
 * sale bills (old spAutoDebitNote, Receipt Wise) with the interest of each worked out on the receipt for the days past
 * the credit days; Save makes the note (the bill the party owes) and its posting in the old journal form (party Dr,
 * LPC Account Cr, the G.S.T. against the LPC Account); a row goes in one note; T.D.S. is added and taken off; a note
 * a receipt has settled is not deleted.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { roundEven, taxesOf } from '../src/services/autoDebitNote.js';
import { getApp, makeWorld, postingsOf, type World } from './helpers.js';

let w: World;
let lpc: any; let book: number; let bill: any;
beforeAll(async () => {
  w = await makeWorld('AutoDN');
  lpc = await w.api.ok(w.api.post('/masters/accounts', { name: 'LATE PAYMENT CHARGE INCOME', groupId: w.g('Indirect Incomes'), kind: 'INCOME' }));
  // old PartyMst P_InvType: the LPC Account list is the BANK RECEIPT / INT / DISC accounts
  await w.db.execute(sql`update accounts set extra = coalesce(extra, '{}'::jsonb) || '{"P_InvType":"BANK RECEIPT INT"}'::jsonb where id = ${lpc.id}`);
  book = Number((await w.db.execute<{ id: number }>(sql`select id from books where company_id = ${w.company.id} and voucher_type = 'DEBIT_NOTE' order by id limit 1`)).rows[0].id);
  bill = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-08-01', partyId: w.customer.id, brokerId: w.broker.id, creditDays: 15, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 500, rate: 180 }] }));
  await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-10-20', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 50000, allocations: [{ billId: bill.id, amount: 50000 }] }));
});
afterAll(async () => (await getApp()).close());

const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();

describe('Auto DebitNote (Interest)', () => {
  it('rounds as the old software', () => {
    // Math.Round(x, 2): x × 100 rounded to even at an exact half
    expect(roundEven(0.125, 2)).toBe(0.12);
    expect(roundEven(0.375, 2)).toBe(0.38);
    expect(roundEven(2.345, 2)).toBe(2.35);
    expect(taxesOf(9572.59, 5, true, false)).toMatchObject({ cgst: 239.31, sgst: 239.31, igst: 0, amount: 10051 });
    expect(taxesOf(1000, 5, false, false)).toMatchObject({ cgst: 0, igst: 50, amount: 1050 });
  });

  it('lists the receipt, makes the note and its posting, keeps a row in one note, T.D.S., delete', async () => {
    const base = { bookId: book, from: '2026-10-20', to: '2026-10-20', intPer: 18, intDays: 365, billType: 0, status: 2, partyId: w.customer.id };
    const data = await w.api.ok(w.api.get('/auto-debit-notes/data?' + q(base)));
    expect(data.rows).toHaveLength(1);
    const r = data.rows[0];
    // 01-08 → 20-10: 80 days, 15 credit days → 65 days on the 50,000 received
    expect(r).toMatchObject({ billNo: bill.number, recDate: '2026-10-20', received: 50000, totDays: 80, crDays: 15, diffDays: 65, chk: false, noteId: null });
    expect(r.intAmt).toBe(roundEven(50000 * 0.18 / 365 * 65, 2));

    // the old messages
    const body = { ...base, date: '2026-10-31', brokerId: w.broker.id, lpcAccountId: lpc.id, hsn: '54033100', gstPct: 5, remark: 'LPC', rows: [{ billId: bill.id, recDate: '2026-10-20', crDays: 20, brkPer: 10, disPer: 0 }] };
    expect((await w.api.post('/auto-debit-notes', { ...body, hsn: '' })).status).toBe(422);
    expect((await w.api.post('/auto-debit-notes', { ...body, lpcAccountId: null })).status).toBe(422);
    expect((await w.api.post('/auto-debit-notes', { ...body, brokerId: null })).status).toBe(422);

    // Cr Days 20 typed: 60 days; Brokrage 10 % off the interest
    const saved = await w.api.ok(w.api.post('/auto-debit-notes', body));
    const int = roundEven(50000 * 0.18 / 365 * 60, 2); const brk = roundEven(10 * int / 100, 2); const fin = Math.round((int - brk) * 100) / 100;
    const tx = taxesOf(fin, 5, true, false);
    expect(saved.amount).toBe(tx.amount);
    const note = await w.api.ok(w.api.get('/auto-debit-notes/' + saved.id));
    expect(note).toMatchObject({ number: saved.number, intPer: '18', intDays: '365', gstPct: '5', hsn: '54033100', lpcAccountId: lpc.id, taxable: fin, cgst: tx.cgst, amount: tx.amount });
    expect(note.rows[0]).toMatchObject({ billId: bill.id, recDate: '2026-10-20', crDays: 20, diffDays: 60, intAmt: int, brkPer: 10, brkAmt: brk, finalAmt: fin });
    // the posting: party Dr the note, LPC Account Cr the note and Dr the G.S.T., the G.S.T. accounts Cr
    const post = await postingsOf(w.db, saved.postingId);
    expect(post.find((e) => e.account === w.customer.name)!.debit).toBe(tx.amount);
    const l = post.filter((e) => e.account === lpc.name);
    expect(l.reduce((a, e) => a + e.credit - e.debit, 0)).toBeCloseTo(tx.amount - tx.cgst - tx.sgst, 2);
    expect(post.reduce((a, e) => a + e.debit - e.credit, 0)).toBeCloseTo(0, 2);
    // the note is the bill the party owes (once: the posting is no bill of its own)
    const [posting] = (await w.db.execute<{ net: string }>(sql`select net_amount as net from vouchers where id = ${saved.postingId}`)).rows;
    expect(Number(posting.net)).toBe(0);

    // the row is now in the note: listed ticked with what was saved, and not saved twice
    const again = await w.api.ok(w.api.get('/auto-debit-notes/data?' + q(base)));
    expect(again.rows[0]).toMatchObject({ chk: true, noteId: saved.id, noteNo: saved.number, crDays: 20, finalAmt: fin });
    expect((await w.api.post('/auto-debit-notes', body)).status).toBe(409);

    // T.D.S. on and off
    const tdsAcc = await w.api.ok(w.api.post('/masters/accounts', { name: 'TDS RECEIVABLE', groupId: w.g('Duties & Taxes'), kind: 'TAX' }));
    await w.db.execute(sql`update accounts set pan = 'AABCK1234F' where id = ${w.customer.id}`);
    await w.api.ok(w.api.put(`/auto-debit-notes/${saved.id}/tds`, { accountId: tdsAcc.id, section: '94A', pct: 10, amt: 100, gross: fin }));
    let p2 = await postingsOf(w.db, saved.postingId);
    expect(p2.find((e) => e.account === 'TDS RECEIVABLE')!.debit).toBe(100);
    await w.api.ok(w.api.del(`/auto-debit-notes/${saved.id}/tds`));
    p2 = await postingsOf(w.db, saved.postingId);
    expect(p2.some((e) => e.account === 'TDS RECEIVABLE')).toBe(false);

    // settled by a receipt: not deleted (old "Please Remove Bank Adjustment Against Debit Note")
    const rc = await w.api.ok(w.api.post('/vouchers/receipts', { date: '2026-11-05', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: 100, allocations: [{ billId: saved.id, amount: 100 }] }));
    const refused = await w.api.del('/auto-debit-notes/' + saved.id);
    expect(refused.status).toBe(409);
    await w.api.ok(w.api.del('/vouchers/receipts/' + rc.id));
    await w.api.ok(w.api.del('/auto-debit-notes/' + saved.id));
    expect((await w.db.execute(sql`select 1 from vouchers where id in (${saved.id}, ${saved.postingId})`)).rows).toHaveLength(0);
    const free = await w.api.ok(w.api.get('/auto-debit-notes/data?' + q(base)));
    expect(free.rows[0]).toMatchObject({ chk: false, noteId: null });
  });
});
