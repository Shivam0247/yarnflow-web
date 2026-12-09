/**
 * Bank receipt / payment Add/Less (old FrmBillAdjustment Add/Less panel → RecJVMst → auto credit / debit notes):
 * a C row makes a credit note adjusted against the bill, a D row a debit note that opens it again, G.S.T. taken out
 * of the amount, the notes made again when the receipt is saved again and gone when it is deleted; the slip no and
 * the next cheque no as the old form gives them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, postingsOf, type World } from './helpers.js';

let w: World;
let bill: any, bill2: any, cashDisc: any, lateFee: any;
beforeAll(async () => {
  w = await makeWorld('ReceiptNotes');
  bill = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-08-01', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 100 }] }));
  bill2 = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-08-02', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 100 }] }));
  cashDisc = await w.api.ok(w.api.post('/masters/accounts', { name: 'CASH DISCOUNT', groupId: w.g('Indirect Expenses'), kind: 'EXPENSE' }));
  lateFee = await w.api.ok(w.api.post('/masters/accounts', { name: 'LATE PAYMENT CHARGE INCOME', groupId: w.g('Indirect Incomes'), kind: 'INCOME' }));
});
afterAll(async () => (await getApp()).close());

const notesOf = async (id: number) => (await w.db.execute(sql`select id, type, number, net_amount, extra->>'secondAccount' as acc, narration from vouchers where extra->>'fromVoucherId' = ${String(id)} order by id`)).rows as any[];

describe('receipt Add/Less', () => {
  let rc: any;
  it('a C row books a credit note on the bill and settles it with the receipt', async () => {
    const short = 500;
    rc = await w.api.ok(w.api.post('/vouchers/receipts', {
      date: '2026-09-10', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '055944', amount: bill.netAmount - short,
      allocations: [{ billId: bill.id, amount: bill.netAmount - short, diffDays: 11 }],
      deductions: [{ billId: bill.id, accountId: cashDisc.id, amount: short, dc: 'C' }]
    }));
    const notes = await notesOf(rc.id);
    expect(notes.length).toBe(1);
    expect(notes[0].type).toBe('CREDIT_NOTE');
    expect(notes[0].acc).toBe('CASH DISCOUNT');
    expect(notes[0].narration).toBe(`${bill.number} - BANKREC`);
    const post = await postingsOf(w.db, notes[0].id);
    expect(post).toEqual(expect.arrayContaining([{ account: 'CASH DISCOUNT', debit: short, credit: 0 }, { account: 'Surat Weavers', debit: 0, credit: short }]));
    expect((await w.api.ok(w.api.get(`/vouchers/sale-bills/${bill.id}`))).pending).toBe(0);
    const got = await w.api.ok(w.api.get(`/vouchers/receipts/${rc.id}`));
    expect(got.deductions.length).toBe(1);
    expect(got.deductions[0]).toMatchObject({ billId: bill.id, accountId: cashDisc.id, amount: short, dc: 'C', noteType: 'CREDIT_NOTE' });
    expect(got.allocations[0].diffDays).toBe(11);
  });

  it('a G.S.T. % is taken out of the amount (tax-inclusive) and goes to CGST + SGST', async () => {
    const out = await w.api.ok(w.api.put(`/vouchers/receipts/${rc.id}`, {
      date: '2026-09-10', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '055944', amount: bill.netAmount - 525,
      allocations: [{ billId: bill.id, amount: bill.netAmount - 525 }],
      deductions: [{ billId: bill.id, accountId: cashDisc.id, amount: 525, dc: 'C', gstRate: 5 }]
    }));
    const notes = await notesOf(out.id);
    expect(notes.length).toBe(1); // the earlier note went, a new one came
    const post = await postingsOf(w.db, notes[0].id);
    const net = (a: string) => post.filter((x: any) => x.account === a).reduce((t: number, x: any) => t + x.debit - x.credit, 0);
    expect(net('CASH DISCOUNT')).toBe(500);
    expect(net('Surat Weavers')).toBe(-525);
    expect(net('Output CGST') + net('CGST A/C')).toBe(12.5);
    expect((await w.api.ok(w.api.get(`/vouchers/sale-bills/${bill.id}`))).pending).toBe(0);
  });

  it('a D row on an over-paid bill makes a debit note that opens it again', async () => {
    const over = 40;
    const r2 = await w.api.ok(w.api.post('/vouchers/receipts', {
      date: '2026-09-12', partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'NEFT', amount: bill2.netAmount + over,
      allocations: [{ billId: bill2.id, amount: bill2.netAmount + over }],
      deductions: [{ billId: bill2.id, accountId: lateFee.id, amount: over, dc: 'D' }]
    }));
    const notes = await notesOf(r2.id);
    expect(notes[0].type).toBe('DEBIT_NOTE');
    expect((await w.api.ok(w.api.get(`/vouchers/sale-bills/${bill2.id}`))).pending).toBe(0);
    // deleting the receipt takes its note with it, and the bill is pending again
    await w.api.ok(w.api.del(`/vouchers/receipts/${r2.id}`));
    expect((await notesOf(r2.id)).length).toBe(0);
    expect((await w.api.ok(w.api.get(`/vouchers/sale-bills/${bill2.id}`))).pending).toBe(bill2.netAmount);
  });

  it('without the D row, more than pending is refused', async () => {
    const r = await w.api.post('/vouchers/receipts', { date: '2026-09-12', partyId: w.customer.id, bankAccountId: w.bank.id, amount: bill2.netAmount + 1, allocations: [{ billId: bill2.id, amount: bill2.netAmount + 1 }] });
    expect(r.status).toBe(422);
  });

  it('gives the next slip no and cheque no as the old form', async () => {
    await w.api.ok(w.api.post('/vouchers/payments', { date: '2026-09-01', partyId: w.supplier.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '2311270', amount: 10, extra: { slipNo: '41' } }));
    await w.api.ok(w.api.post('/vouchers/payments', { date: '2026-09-01', partyId: w.supplier.id, bankAccountId: w.bank.id, mode: 'CHEQUE', instrumentNo: '325693', amount: 10, extra: { slipNo: '42' } }));
    // same date: the cheque no compared as text, so 325693 is the latest (old Order By Rec_VchDt Desc, RecS_Chkno Desc)
    expect((await w.api.ok(w.api.get(`/vouchers/payments/next-cheque?bankAccountId=${w.bank.id}`))).chequeNo).toBe('325694');
    expect((await w.api.ok(w.api.get(`/vouchers/payments/next-slip?bankAccountId=${w.bank.id}`))).slipNo).toBe('43');
  });
});

describe('Search Bill No (old FindPartyFromBillNo)', () => {
  it('finds the party of a sale bill by its number, in any case; an unknown number is not found', async () => {
    const hit = await w.api.ok(w.api.get(`/bills/find?number=${encodeURIComponent(bill2.number.toLowerCase())}&side=receivable`));
    expect(hit).toMatchObject({ id: bill2.id, number: bill2.number, partyId: w.customer.id });
    const miss = await w.api.get('/bills/find?number=NO-SUCH-BILL&side=receivable');
    expect(miss.status).toBe(404);
  });
});
