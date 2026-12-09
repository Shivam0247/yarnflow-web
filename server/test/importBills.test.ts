/**
 * Purchase Bill Import (old FrmImportExcelData): the mill's invoice Excel against our purchase orders — Get Data marks
 * the bills already in (YES), Save makes one bill per invoice that waits for approval (stock yes, accounts no) until it
 * is saved in Purchase Bill.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
let po: any, book: any;
const row = (over: Record<string, unknown> = {}) => ({
  Agent_Name: 'MILL AGENT', Int_Ref_Excise_Invoice_No: 'INV-9001', Challan_ref: '0086882332/1', Challan_date: '12-10-2026', Order_ref: po.number, Billing_document: 'RV001',
  LR_No: 'LR-77', Transporter_Name: 'Import Test Roadways', Vehicle_No: 'GJ05AB1234', Batch_Ref: 'LOT-IMP-1', Grade: 'AA', Cops: 12, No_Of_Packs: 4,
  Quantity: 400.5, Rate: 136, Net_Amount: 120000, ...over
});

beforeAll(async () => {
  w = await makeWorld('ImportBills');
  po = await w.api.ok(w.api.post('/vouchers/purchase-orders', { date: '2026-10-01', partyId: w.localSupplier.id, creditDays: 30, lines: [{ itemId: w.item2.id, brand: 'Garden', qty: 5000, rate: 136, gstRate: 5 }] }));
  const lk = await w.api.ok(w.api.get('/lookups'));
  book = lk.books.find((b: any) => b.voucherType === 'PURCHASE_BILL' && b.isDefault);
});
afterAll(async () => (await getApp()).close());

describe('purchase bill import', () => {
  it('stops on an order that is not in the system', async () => {
    const r = await w.api.post('/import/purchase-bills/check', { rows: [row({ Order_ref: 'NOPE/1' })] });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toBe('Order Not Found in System, Please check Order No : NOPE/1');
  });

  it('passes over the mill total row (no Agent_Name, no order) as the old Get Data, and makes the masters there', async () => {
    const rows = [row({ Int_Ref_Excise_Invoice_No: 'INV-9050', Transporter_Name: 'Get Data Roadways', Batch_Ref: 'LOT-GD-1', Grade: 'GDX' }),
      { Agent_Name: '', Order_ref: '', Quantity: 400.5, Net_Amount: 120000 }];
    const chk = await w.api.ok(w.api.post('/import/purchase-bills/check', { rows }));
    expect(chk.rows.length).toBe(2);
    const t = await w.db.execute(sql`select count(*)::int as n from transporters where name = 'Get Data Roadways'`);
    expect(t.rows[0].n).toBe(1);
    const v = await w.db.execute(sql`select count(*)::int as n from vouchers where type = 'PURCHASE_BILL' and ref_no = 'INV-9050'`);
    expect(v.rows[0].n).toBe(0); // Get Data saves no bill
  });

  it('imports one bill per invoice, waiting for approval: stock in, no ledger', async () => {
    const rows = [row(), row({ Challan_ref: '0086882332/2', Quantity: 399.5, No_Of_Packs: 4 }), row({ Int_Ref_Excise_Invoice_No: 'INV-9002', Quantity: 100 })];
    const chk = await w.api.ok(w.api.post('/import/purchase-bills/check', { rows }));
    expect(chk.rows.map((r: any) => r.Yes_No)).toEqual(['NO', 'NO', 'NO']);
    const out = await w.api.ok(w.api.post('/import/purchase-bills', { bookId: book.id, rows }));
    expect(out.bills.length).toBe(2);
    expect(out.message).toBe('Purchase Bill Import Import Successfully!!!!');
    const b1 = await w.api.ok(w.api.get(`/vouchers/purchase-bills/${out.bills[0].id}`));
    expect(b1.status).toBe('PENDING_APPROVAL');
    expect(b1.refNo).toBe('INV-9001');
    expect(b1.date).toBe('2026-10-12');
    expect(b1.partyId).toBe(w.localSupplier.id);
    expect(b1.creditDays).toBe(30);
    expect(b1.lines.length).toBe(2);
    expect(Number(b1.lines[0].qty)).toBe(400.5);
    expect(b1.lines[0].lotNo).toBe('LOT-IMP-1');
    expect(b1.lines[0].grade).toBe('AA');
    expect(b1.lines[0].challanNo).toBe('0086882332/1');
    expect(b1.lines[0].remark1).toBe('RV001');
    // kept as the old import wrote it: amount = the sheet's Net_Amount, weight = Quantity, no tax; net = their sum
    expect(Number(b1.lines[0].amount)).toBe(120000);
    expect(Number(b1.lines[0].weight)).toBe(400.5);
    expect(Number(b1.lines[0].cgstAmount) + Number(b1.lines[0].sgstAmount) + Number(b1.lines[0].igstAmount)).toBe(0);
    expect(Number(b1.netAmount)).toBe(240000);
    expect(Number(b1.totalWeight)).toBe(800);
    const led = await w.db.execute(sql`select count(*)::int as n from ledger_entries where voucher_id = ${b1.id}`);
    expect(led.rows[0].n).toBe(0);
    const st = await w.db.execute(sql`select coalesce(sum(qty_in),0)::float as q from stock_entries where voucher_id = ${b1.id}`);
    expect(st.rows[0].q).toBe(800);
    // the transporter was made
    const t = await w.db.execute(sql`select count(*)::int as n from transporters where name = 'Import Test Roadways'`);
    expect(t.rows[0].n).toBe(1);
  });

  it('marks the bills already in as YES on the next Get Data, and Save makes none of them again', async () => {
    const chk = await w.api.ok(w.api.post('/import/purchase-bills/check', { rows: [row(), row({ Int_Ref_Excise_Invoice_No: 'INV-9003' })] }));
    expect(chk.rows.map((r: any) => r.Yes_No)).toEqual(['YES', 'NO']);
    const out = await w.api.ok(w.api.post('/import/purchase-bills', { bookId: book.id, rows: [row(), row({ Int_Ref_Excise_Invoice_No: 'INV-9003' })] }));
    expect(out.bills.map((b: any) => b.invNo)).toEqual(['INV-9003']);
  });

  it('saves nothing new when every bill is already in, with the old message', async () => {
    const out = await w.api.ok(w.api.post('/import/purchase-bills', { bookId: book.id, rows: [row()] }));
    expect(out.bills).toEqual([]);
    expect(out.message).toBe('Purchase Bill Import Import Successfully!!!!');
  });

  it('is not approved from the Approvals list: it is opened in Purchase Bill', async () => {
    const list = await w.db.execute(sql`select id from vouchers where type = 'PURCHASE_BILL' and ref_no = 'INV-9001'`);
    const r = await w.api.post(`/vouchers/purchase-bills/${Number(list.rows[0].id)}/actions/approve`, { reason: 'ok' });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/approved by opening it in Purchase bill/);
  });

  it('needs a grade on every row', async () => {
    const r = await w.api.post('/import/purchase-bills', { bookId: book.id, rows: [row({ Int_Ref_Excise_Invoice_No: 'INV-9010', Grade: '' })] });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/^Grade Not Found in Excel Sheet/);
  });

  it('is approved by saving it in Purchase Bill: it goes into the accounts', async () => {
    const list = await w.db.execute(sql`select id from vouchers where type = 'PURCHASE_BILL' and ref_no = 'INV-9002'`);
    const id = Number(list.rows[0].id);
    const b = await w.api.ok(w.api.get(`/vouchers/purchase-bills/${id}`));
    const body = { bookId: b.bookId, date: b.date, partyId: b.partyId, refNo: b.refNo, refDate: b.refDate, creditDays: b.creditDays,
      lines: b.lines.map((l: any) => ({ itemId: l.itemId, brand: l.brand, grade: l.grade, lotNo: l.lotNo, qty: Number(l.qty), pcs: Number(l.pcs), rate: Number(l.rate), gstRate: Number(l.gstRate), sourceLineId: l.sourceLineId ?? l.orderLineId ?? undefined })) };
    const saved = await w.api.ok(w.api.put(`/vouchers/purchase-bills/${id}`, body));
    expect(saved.status).toBe('POSTED');
    const led = await w.db.execute(sql`select count(*)::int as n from ledger_entries where voucher_id = ${id}`);
    expect(led.rows[0].n).toBeGreaterThan(0);
  });
});
