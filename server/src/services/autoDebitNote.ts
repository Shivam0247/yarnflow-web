/**
 * Auto DebitNote (Interest) — the old frmAutoDebitNote (Transaction › Journal Entries, Ftype DBNT).
 *
 * Get Data lists the sale bills as the old stored procedure spAutoDebitNote did over OutStandingView: one row a bill
 * and receipt (Bill List On "Receipt Wise", the receipts of the dates) or a bill and its adjustments (Bill List On
 * "Bill Wise", the bills of the dates), filtered on Bill Status On (Pending / Clear / All) and Only Reciept, with the
 * interest of each row worked out as the old UpdateCalculation (Int (%) a year of Int Calc Days, on the receipt —
 * or the bill amount Bill Wise — for the days past the credit days). The rows already in a note come ticked with the
 * values they were saved with.
 *
 * Save makes, as the old BtnSave_Click: the note (AutoDebitNoteMst / SubMst — kept here as the INTEREST_DEBIT_NOTE with
 * a line a bill row; it is the bill the party owes) and its posting (JVMst Jv_Type DBNT, Jv_IsAutoDebiteNote — kept as
 * a DEBIT_NOTE of the same number in the old journal form: party Dr, LPC Account Cr, the G.S.T. against the LPC
 * Account). A saved note is not edited (old "You Can not edit Auto Debite Note..."); it is deleted and made again.
 * T.D.S. Details are added to / deleted from a saved note (old BarBtnSaveTDS / BarBtnDeleteTds).
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, billAllocations, books, companies, voucherLines, vouchers } from '../db/schema.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { billInPeriod } from './bills.js';
import { requireRole, type Ctx } from './context.js';
import { audit, bookSetting, createDoc, deleteDoc, getDoc, loadFy, ruleOn, updateDoc } from './documents.js';
import { TYPES } from './types.js';

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const n = (v: unknown) => Number(String(v ?? '').replace(/,/g, '')) || 0;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** .NET Math.Round(x, d): to even at the half */
export function roundEven(x: number, d = 2) {
  const f = 10 ** d; const v = x * f; const r = Math.round(v);
  const half = Math.abs(v - Math.trunc(v)) === 0.5;
  return (half ? (r % 2 === 0 ? r : r - Math.sign(v)) : r) / f;
}
/** Math.Round(x, d, MidpointRounding.AwayFromZero) */
const roundAway = (x: number, d = 0) => { const f = 10 ** d; return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9)) / f; };
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const d10 = (v: unknown) => (v ? s(v).slice(0, 10) : null);

/* ------------------------------------------------------------------------------------------- book settings */

/** the book's old OTHERSETTING switches the screen follows and the value of AuDbNtDaysMinusFromTotalDaysByGivenValue /
 *  AuDbNtCrDaysValidationBYGivenValue (Bok_PageSize) */
async function bookOf(ctx: Ctx, bookId: number) {
  const [b] = await ctx.db.select().from(books).where(and(eq(books.id, bookId), eq(books.voucherType, 'DEBIT_NOTE')));
  if (!b) throw unprocessable('Please Select Book.');
  const x = (b.extra ?? {}) as Record<string, unknown>;
  const vals = (x.otherSettingValues ?? {}) as Record<string, unknown>;
  const on = (k: string) => bookSetting(b.extra, k);
  return {
    book: b,
    onTaxable: on('CalOnTaxableAmtInAutoDbNt'), onTaxableRecv: on('CalOnTaxableReceiveAmtInAutoDbNt'), onNetInRecpt: on('CalOnNetAmtInAutoDbNtInRecipt'),
    daysMinus: on('AuDbNtDaysMinusFromTotalDaysByGivenValue') ? Math.round(n(vals.AuDbNtDaysMinusFromTotalDaysByGivenValue)) : 0,
    crDaysMax: on('AuDbNtCrDaysValidationBYGivenValue') ? Math.round(n(vals.AuDbNtCrDaysValidationBYGivenValue)) : null,
    disableTaxable: on('DisableTotTaxableInAutoDbnt'),
    provisional: ['1', 'true', 'True'].includes(s(x.Bok_IsProvisionalDebitNt)),
    isTds: ['1', 'true', 'True'].includes(s(x.Bok_IsTds))
  };
}

/* ------------------------------------------------------------------------------------------- Get Data */

export const dataQuery = z.object({
  bookId: z.coerce.number().int().positive(),
  from: iso, to: iso,
  intPer: z.coerce.number().positive(), intDays: z.coerce.number().positive(),
  /** Bill List On: 0 Receipt Wise, 1 Bill Wise */
  billType: z.coerce.number().int().min(0).max(1).default(0),
  /** Bill Status On: 0 Pending, 1 Clear, 2 All */
  status: z.coerce.number().int().min(0).max(2).default(0),
  partyId: z.coerce.number().int().positive().optional(),
  onlyReceipt: z.union([z.literal('1'), z.literal('0'), z.literal('true'), z.literal('false'), z.boolean()]).optional()
});

type Alloc = { bill: number; date: string | null; amount: number; rtype: string; jv: number; sp: string; taxRec: number };
export type Row = Record<string, unknown> & { key: string; billId: number; recDate: string | null };

/** the bills of the sale book of this period with what the old grid shows of each */
async function billsOf(ctx: Ctx, where: ReturnType<typeof sql>) {
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.id, v.number, v.date, v.net_amount as net, v.taxable_amount as taxable,
      coalesce(v.cgst_amount, 0) + coalesce(v.sgst_amount, 0) + coalesce(v.igst_amount, 0) as gst, coalesce(v.credit_days, 0) as "crDays",
      v.party_id as "partyId", p.name as "partyName", coalesce(pg.name, '') as "partyGroup", p.state_code as "stateCode",
      v.book_id as "bookId", bk.name as "bookName", v.broker_id as "brokerId", coalesce(br.name, '') as broker,
      coalesce(sp.name, '') as "salesPerson", coalesce(cp.name, '') as "collectionPerson", cp.id as "collPersonId", coalesce(dp.name, '') as "deliveryName",
      coalesce(v.total_pcs, 0) as pcs, coalesce(v.total_qty, 0) as qty, coalesce(cc.name, '') as "costCenter",
      (select l.item_id from voucher_lines l where l.voucher_id = v.id and l.item_id is not null order by l.line_no limit 1) as "itemId",
      (select coalesce(it.name, '') from voucher_lines l join items it on it.id = l.item_id where l.voucher_id = v.id order by l.line_no limit 1) as item,
      (select it.hsn from voucher_lines l join items it on it.id = l.item_id where l.voucher_id = v.id order by l.line_no limit 1) as hsn,
      (select l.gst_rate from voucher_lines l where l.voucher_id = v.id and l.gst_rate is not null order by l.line_no limit 1) as "gstRate"
    from vouchers v join accounts p on p.id = v.party_id
      left join persons pg on pg.id = p.party_group_id left join books bk on bk.id = v.book_id
      left join persons br on br.id = v.broker_id left join persons sp on sp.id = coalesce(v.sales_person_id, p.sales_person_id)
      left join persons cp on cp.id = p.collection_person_id left join accounts dp on dp.id = v.delivery_party_id
      left join cost_centers cc on cc.id = v.cost_center_id
    where v.company_id = ${ctx.companyId} and v.type = 'SALE_BILL' and ${billInPeriod(ctx)} and v.status <> 'CANCELLED' and ${where}
    order by v.date, v.number`);
  return res.rows;
}

/** what settled each bill (old BillAdjustmentDetails): receipts (Rec_Type the receipt's form — BANKREC …), the sale
 *  return set against it (SALRTN), the notes / journals (JVAmt, with the type of their second account: TDS,
 *  BANK RECEIPT DISC, BANK RECEIPT INT) and what was settled before the books began (BANKREC) */
async function allocsOf(ctx: Ctx, billIds: number[]) {
  if (!billIds.length) return new Map<number, Alloc[]>();
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select a.bill_id as bill, a.date, a.amount, a.kind, t.subtype, b.net_amount as net, b.taxable_amount as taxable,
      upper(coalesce((select x.extra->>'P_InvType' from accounts x where x.id = case when t.extra->>'secondAccountId' ~ '^\\d+$' then (t.extra->>'secondAccountId')::int end), '')) as sp
    from bill_allocations a join vouchers b on b.id = a.bill_id left join vouchers t on t.id = a.voucher_id
    where a.bill_id in ${sql.raw('(' + billIds.join(',') + ')')} and a.ledger_period = ${ctx.period} and a.kind is distinct from 'PENDING'
    order by a.date nulls first, a.id`);
  const m = new Map<number, Alloc[]>();
  for (const r of res.rows) {
    const kind = s(r.kind);
    const rtype = kind === 'OPENING_PAID' ? 'BANKREC' : kind === 'BILL' ? s(r.subtype) || 'SALRTN' : s(r.subtype) || (kind === 'JOURNAL' ? 'JOUNRAL' : '');
    const amount = n(r.amount);
    const net = n(r.net);
    const a: Alloc = { bill: Number(r.bill), date: d10(r.date), amount, rtype, jv: kind === 'JOURNAL' ? amount : 0, sp: s(r.sp), taxRec: net ? (amount * n(r.taxable)) / net : 0 };
    const list = m.get(a.bill) ?? [];
    list.push(a); m.set(a.bill, list);
  }
  return m;
}

/** the bill rows already in a note (old AutoDebitNoteSubMst joined on bill, Ftype, bill no., receipt date and book) */
async function savedRows(ctx: Ctx, billIds: number[], exceptNoteId?: number) {
  if (!billIds.length) return new Map<string, Record<string, unknown>>();
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select l.extra as x, v.id as "noteId", v.number, v.date
    from voucher_lines l join vouchers v on v.id = l.voucher_id
    where v.company_id = ${ctx.companyId} and v.type = 'INTEREST_DEBIT_NOTE' and v.ledger_period = ${ctx.period}
      and (l.extra->>'billId') in ${sql.raw('(' + billIds.map((x) => `'${x}'`).join(',') + ')')} and l.extra->>'recDate' is not null
      ${exceptNoteId ? sql`and v.id <> ${exceptNoteId}` : sql``}`);
  const m = new Map<string, Record<string, unknown>>();
  for (const r of res.rows) {
    const x = (r.x ?? {}) as Record<string, unknown>;
    m.set(`${s(x.billId)}|${s(x.recDate)}`, { ...x, noteId: Number(r.noteId), noteNo: s(r.number), noteDate: d10(r.date) });
  }
  return m;
}

/** old spAutoDebitNote + UpdateCalculation */
export async function getData(ctx: Ctx, raw: unknown) {
  const q = dataQuery.parse(raw);
  const bs = await bookOf(ctx, q.bookId);
  const only = q.onlyReceipt === true || q.onlyReceipt === '1' || q.onlyReceipt === 'true';
  const party = q.partyId ? sql`and v.party_id = ${q.partyId}` : sql``;
  const rw = q.billType === 0;
  // Receipt Wise: the bills with an adjustment in the dates; Bill Wise: the bills of the dates
  const where = rw
    ? sql`v.date <= ${q.to} ${party} and exists (select 1 from bill_allocations a where a.bill_id = v.id and a.ledger_period = ${ctx.period} and a.kind is distinct from 'PENDING' and a.date between ${q.from} and ${q.to})`
    : sql`v.date between ${q.from} and ${q.to} ${party}`;
  const bills = await billsOf(ctx, where);
  const ids = bills.map((b) => Number(b.id));
  const allocs = await allocsOf(ctx, ids);
  const saved = await savedRows(ctx, ids);
  const minus = bs.daysMinus;
  const rows: Row[] = [];
  const notRS = (t: string) => t !== 'SALRTN' && t !== 'TDS';
  for (const b of bills) {
    const id = Number(b.id); const billDt = d10(b.date)!; const net = n(b.net);
    const list = allocs.get(id) ?? [];
    const src: (Alloc | null)[] = list.length ? list : [null];
    const sumIf = (f: (a: Alloc) => boolean) => list.reduce((t, a) => t + (a.date && f(a) ? a.amount : 0), 0);
    const recOpening = Math.abs(sumIf((a) => a.date! < q.from));
    const pending = rw ? net - sumIf((a) => a.date! <= q.to) : net - sumIf((a) => a.date! < q.to);
    for (const a of src) {
      const dt = a?.date ?? null; const t = a?.rtype ?? '';
      const inRange = !!dt && dt >= q.from && dt <= q.to;
      const upTo = !!dt && dt <= q.to;
      const recDate = a && notRS(t) ? dt : null;
      const received = Math.abs(a && (rw ? inRange : upTo) && notRS(t) ? a.amount : 0);
      const retAmt = a && t === 'SALRTN' ? a.amount : 0;
      const jvIn = (f: boolean) => (a && (rw ? inRange : upTo) && f ? Math.abs(a.jv) : 0);
      const tds = jvIn(a?.sp === 'TDS'); const dis = jvIn(a?.sp === 'BANK RECEIPT DISC');
      const intRec = a && upTo && a.sp === 'BANK RECEIPT INT' ? Math.abs(a.jv) : 0;
      const taxRecv = Math.abs(a && inRange && notRS(t) ? a.taxRec : 0);
      const crDays = Number(b.crDays) || 0;
      const totDays = rw ? (dt ? days(billDt, dt) - minus : null) : days(billDt, q.to) - minus;
      const diffDays = totDays === null ? null : totDays - crDays;
      const entryReq = received > 0 ? (t === 'BANKREC' ? 1 : 0) : 1;
      // the WHERE of the old procedure
      if (rw ? !(recDate && recDate >= q.from && recDate <= q.to) : !(billDt >= q.from && billDt <= q.to)) continue;
      if (q.status === 1 && Math.abs(pending) > 0.005) continue;
      if (q.status === 0 && Math.abs(pending) <= 0.005) continue;
      if (only && !(received > 0)) continue;
      if (!entryReq) continue;
      const row: Row = {
        key: `${id}|${recDate ?? ''}|${rows.length}`, billId: id, recDate, chk: false,
        billNo: s(b.number), billDate: billDt, partyId: Number(b.partyId), partyName: s(b.partyName), partyGroup: s(b.partyGroup), stateCode: s(b.stateCode),
        itemId: b.itemId ? Number(b.itemId) : null, item: s(b.item), hsn: s(b.hsn), gstRate: n(b.gstRate),
        brokerId: b.brokerId ? Number(b.brokerId) : null, broker: s(b.broker), pcs: n(b.pcs), qty: n(b.qty),
        taxable: n(b.taxable), gst: n(b.gst), net, recOpening, received, pending, retAmt, retDate: a && t === 'SALRTN' ? dt : null,
        tds, dis, intRec, totDays, crDays, billCrDays: crDays, diffDays, intAmt: 0, brkPer: 0, brkAmt: 0, disPer: 0, disAmt: 0, finalAmt: 0,
        noteId: null, noteNo: '', noteDate: null, bookName: s(b.bookName), deliveryName: s(b.deliveryName), salesPerson: s(b.salesPerson),
        collectionPerson: s(b.collectionPerson), collPersonId: b.collPersonId ? Number(b.collPersonId) : null, costCenter: s(b.costCenter), taxRecv
      };
      const sv = recDate ? saved.get(`${id}|${recDate}`) : undefined;
      if (sv) {
        Object.assign(row, { chk: true, noteId: sv.noteId, noteNo: sv.noteNo, intAmt: n(sv.intAmt), brkPer: n(sv.brkPer), brkAmt: n(sv.brkAmt), disPer: n(sv.disPer),
          disAmt: n(sv.disAmt), finalAmt: n(sv.finalAmt), crDays: sv.crDays != null ? n(sv.crDays) : crDays, diffDays: sv.diffDays != null ? n(sv.diffDays) : diffDays,
          retAmt: sv.retAmt != null ? n(sv.retAmt) : retAmt, retDate: sv.retDate ?? row.retDate });
      }
      // UpdateCalculation: the interest of every row past its credit days
      const dd = Number(row.diffDays) || 0;
      if (dd > 0) {
        const base = rw ? (bs.onNetInRecpt ? net : received) : net;
        row.intAmt = roundEven(((base * (q.intPer * 0.01)) / q.intDays) * dd, 2);
      }
      rows.push(row);
    }
  }
  return { rows, settings: { daysMinus: minus, crDaysMax: bs.crDaysMax, onTaxable: bs.onTaxable, onTaxableRecv: bs.onTaxableRecv, onNetInRecpt: bs.onNetInRecpt, disableTaxable: bs.disableTaxable } };
}

/** old Calculation: the row's interest from its Cr Days, Brokrage (%) and Dis (%) */
export function calcRow(row: Row, q: { billType: number; intPer: number; intDays: number }, bs: { onTaxable: boolean; onTaxableRecv: boolean; onNetInRecpt: boolean }, crDays: number, brkPer: number, disPer: number) {
  const base = q.billType === 0
    ? bs.onTaxable ? n(row.taxable) : bs.onTaxableRecv ? n(row.taxRecv) : bs.onNetInRecpt ? n(row.net) : n(row.received)
    : bs.onTaxable ? n(row.taxable) : n(row.net);
  const diff = (Number(row.totDays) || 0) - crDays;
  const out = { crDays, brkPer, disPer, diffDays: diff, intAmt: n(row.intAmt), brkAmt: n(row.brkAmt), disAmt: n(row.disAmt), finalAmt: n(row.finalAmt) };
  if (diff > 0) {
    const int = roundEven(((base * (q.intPer * 0.01)) / q.intDays) * diff, 2);
    if (int > 0) {
      const brk = roundEven((brkPer * int) / 100, 2); const dis = roundEven((disPer * int) / 100, 2);
      Object.assign(out, { intAmt: int, brkAmt: brk, disAmt: dis, finalAmt: int - (dis + brk) });
    }
  }
  return out;
}

/* ------------------------------------------------------------------------------------------- Save */

const saveSchema = dataQuery.extend({
  date: iso,
  partyId: z.coerce.number().int().positive().optional().nullable(),
  brokerId: z.coerce.number().int().positive().optional().nullable(),
  lpcAccountId: z.coerce.number().int().positive().optional().nullable(),
  hsn: z.string().trim().max(20).optional().default(''),
  gstPct: z.coerce.number().min(0).max(100).default(0),
  remark: z.string().max(500).optional().default(''),
  /** Total Taxable Amt as on the screen (it may be typed over unless DisableTotTaxableInAutoDbnt) */
  taxable: z.coerce.number().optional().nullable(),
  rows: z.array(z.object({ billId: z.coerce.number().int().positive(), recDate: iso, crDays: z.coerce.number().int(), brkPer: z.coerce.number().default(0), disPer: z.coerce.number().default(0) })).default([])
});

async function stateOf(ctx: Ctx, partyId: number) {
  const [p] = await ctx.db.select().from(accounts).where(eq(accounts.id, partyId));
  const [c] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const st = p?.stateCode || p?.gstin?.slice(0, 2) || c?.stateCode || '';
  return { party: p, same: !st || !c?.stateCode || st === c.stateCode };
}

/** old FooterValuCalculation / TxtDbtTaxableAmt_TextChanged: CGST and SGST half the GST (%) each for a party of the
 *  company's state, else IGST the whole; Debit Note Amt the taxable and tax to the rupee */
export function taxesOf(taxable: number, gstPct: number, same: boolean, typed: boolean) {
  const cgst = same ? roundEven(((gstPct / 2) * taxable) / 100, 2) : 0;
  const igst = same ? 0 : roundEven((gstPct * taxable) / 100, 2);
  const tax = cgst * 2 + igst;
  const amount = typed ? roundEven(taxable + tax, 0) : roundAway(taxable + tax, 0);
  return { cgst, sgst: cgst, igst, tax: Math.round(tax * 100) / 100, amount };
}

export async function save(ctx: Ctx, raw: unknown) {
  requireRole(ctx, TYPES.DEBIT_NOTE.write, 'create a debit note');
  const q = saveSchema.parse(raw);
  if (!s(q.hsn)) throw unprocessable('HSN Code is Blank. Please Enter HSN Code.');
  if (!q.lpcAccountId) throw unprocessable('Please Select LPC Account');
  const bs = await bookOf(ctx, q.bookId);
  if (!q.partyId) throw unprocessable('Please Select Party.');
  if (!q.brokerId) throw unprocessable('Please Select Broker.');
  const [lpc] = await ctx.db.select().from(accounts).where(and(eq(accounts.id, q.lpcAccountId), eq(accounts.companyId, ctx.mcId)));
  if (!lpc) throw unprocessable('Please Select LPC Account');
  const fy = await loadFy(ctx);
  if (q.date < fy.startDate || q.date > fy.endDate) throw unprocessable(`Please Enter Date Between ${fy.startDate.split('-').reverse().join('-')} TO ${fy.endDate.split('-').reverse().join('-')}`);
  if (!q.rows.length) throw unprocessable('Please Select Bill');
  // the rows as Get Data lists them now, worked out again from what was typed on the screen
  const data = await getData(ctx, { ...q, partyId: q.partyId });
  const picked: { row: Row; c: ReturnType<typeof calcRow> }[] = [];
  const crMax = bs.crDaysMax;
  const rule213 = await ruleOn(ctx, 213, 'DBNT');
  for (const r of q.rows) {
    const row = data.rows.find((x) => x.billId === r.billId && x.recDate === r.recDate);
    if (!row) throw unprocessable(`Bill ${r.billId} (${r.recDate}) is not in the list of this party — Get Data again`);
    if (row.noteId) throw conflict(`Bill ${s(row.billNo)} of ${r.recDate.split('-').reverse().join('-')} is already in Debit Note ${s(row.noteNo)}`);
    if (rule213 && r.crDays > 50) throw unprocessable('Can Not Add CrDays More Than 50');
    if (crMax !== null && r.crDays > crMax) throw unprocessable(`Can Not Add CrDays More Than ${crMax}`);
    picked.push({ row, c: calcRow(row, q, bs, r.crDays, r.brkPer, r.disPer) });
  }
  // old validation rule 157: the bill's broker is the broker chosen
  if (await ruleOn(ctx, 157, 'DBNT')) {
    for (const p of picked) if (p.row.brokerId && p.row.brokerId !== q.brokerId) throw unprocessable('Please Bill Broker And Selected Broker Is Diff Please Change Broker');
  }
  const sum = Math.round(picked.reduce((t, p) => t + p.c.finalAmt, 0) * 100) / 100;
  const typed = !bs.disableTaxable && q.taxable !== null && q.taxable !== undefined && Math.abs(n(q.taxable) - sum) > 0.004;
  const taxable = typed ? n(q.taxable) : sum;
  const { same, party } = await stateOf(ctx, q.partyId);
  const tx = taxesOf(taxable, q.gstPct, same, typed);
  if (!bs.provisional && !(tx.tax > 0)) throw unprocessable('Please Enter GST Details.');
  if (!(tx.amount > 0)) throw unprocessable('Debit Note Amt is 0');
  const first = picked[0].row;
  const billNos = [...new Set(picked.map((p) => s(p.row.billNo)))];
  const mainRmk = `${s(q.remark)} - '${billNos.join("','")}'`.slice(0, 2000);
  const extra: Record<string, string> = {
    noteEntry: '1', jvFormat: '1', autoNote: 'Yes', secondAccountId: String(lpc.id), secondAccount: lpc.name,
    billNo: s(first.billNo), billDate: s(first.billDate).split('-').reverse().join('-'), beforeTax: String(taxable), hsn: s(q.hsn),
    gstTranType: party?.gstin ? 'CDNR' : 'CDNUR', gstPct: String(q.gstPct),
    ...(tx.cgst ? { cgst: String(tx.cgst), cgstPct: String(q.gstPct / 2), sgst: String(tx.sgst), sgstPct: String(q.gstPct / 2) } : {}),
    ...(tx.igst ? { igst: String(tx.igst), igstPct: String(q.gstPct) } : {}),
    ...(bs.provisional ? { provisional: 'Yes' } : {})
  };
  // the posting (old JVMst DBNT) — makes the number of the book
  const dn = (await createDoc(ctx, TYPES.DEBIT_NOTE, {
    format: 'journal', bookId: q.bookId, date: q.date, partyId: q.partyId, brokerId: q.brokerId, amount: tx.amount,
    refNo: s(first.billNo), refDate: s(first.billDate), remark: mainRmk, narration: `DBNT - ${party?.name ?? ''} - ${billNos.join(',')} - AUTODBNT`.slice(0, 2000),
    lines: [{ itemId: first.itemId ?? undefined, remark2: s(first.billNo) }], extra
  })) as { id: number; number: string };
  // the note itself (old AutoDebitNoteMst / AutoDebitNoteSubMst), the bill the party owes
  const [note] = await ctx.db.insert(vouchers).values({
    companyId: ctx.companyId, fyId: ctx.fyId, ledgerPeriod: ctx.period, type: 'INTEREST_DEBIT_NOTE', subtype: 'AUTODBNT', bookId: q.bookId,
    number: dn.number, date: q.date, status: 'POSTED', partyId: q.partyId, brokerId: q.brokerId,
    taxableAmount: String(taxable), cgstAmount: String(tx.cgst), sgstAmount: String(tx.sgst), igstAmount: String(tx.igst), netAmount: String(tx.amount), amount: String(tx.amount),
    remark: mainRmk, createdById: ctx.userId, updatedById: ctx.userId,
    extra: { autoNote: 'Yes', billType: String(q.billType), intPer: String(q.intPer), intDays: String(q.intDays), gstPct: String(q.gstPct), hsn: s(q.hsn),
      lpcAccountId: String(lpc.id), beforeTax: String(taxable), postingId: String(dn.id), from: q.from, to: q.to, billStatus: String(q.status), ...(bs.provisional ? { provisional: 'Yes' } : {}) }
  } as never).returning();
  await ctx.db.insert(voucherLines).values(picked.map((p, i) => ({
    voucherId: note.id, lineNo: i + 1, itemId: p.row.itemId ?? null, description: s(p.row.billNo), pcs: String(p.row.pcs), qty: String(p.row.qty),
    taxableAmount: String(p.c.finalAmt), amount: String(p.c.finalAmt),
    extra: { ftype: 'SAL', billId: p.row.billId, billNo: s(p.row.billNo), billDate: p.row.billDate, recDate: p.row.recDate, netAmt: String(p.row.net), recAmt: String(p.row.received),
      crDays: String(p.c.crDays), billCrDays: String(p.row.billCrDays), diffDays: String(p.c.diffDays), intAmt: String(p.c.intAmt), brkPer: String(p.c.brkPer), brkAmt: String(p.c.brkAmt),
      disPer: String(p.c.disPer), disAmt: String(p.c.disAmt), finalAmt: String(p.c.finalAmt), retAmt: String(p.row.retAmt), ...(p.row.retDate ? { retDate: p.row.retDate } : {}),
      ...(p.row.brokerId ? { brokerId: p.row.brokerId } : {}), ...(p.row.collPersonId ? { collPersonId: p.row.collPersonId } : {}) }
  })) as never);
  await ctx.db.execute(sql`update vouchers set extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('interestNoteId', ${String(note.id)}::text) where id = ${dn.id}`);
  await audit(ctx, 'interest-debit-notes', note.id, 'CREATE', `Auto Debit Note ${dn.number} created`);
  return { id: note.id, number: dn.number, postingId: dn.id, amount: tx.amount, message: `Voucher Save Successfully With No. :- ${dn.number}` };
}

/* ------------------------------------------------------------------------------------------- open / list / delete */

async function mustNote(ctx: Ctx, id: number) {
  const [v] = await ctx.db.select().from(vouchers).where(and(eq(vouchers.id, id), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'INTEREST_DEBIT_NOTE')));
  if (!v) throw notFound('Auto Debite Note');
  return v;
}

/** the posting of a note: the DEBIT_NOTE made with it (new: its id; old: the same old JV code / number of the book) */
async function postingOf(ctx: Ctx, v: typeof vouchers.$inferSelect) {
  const x = (v.extra ?? {}) as Record<string, unknown>;
  const byId = Number(x.postingId) || 0;
  const res = await ctx.db.execute<{ id: number }>(sql`
    select id from vouchers d where d.company_id = ${v.companyId} and d.type = 'DEBIT_NOTE' and d.ledger_period = ${v.ledgerPeriod}
      and (d.id = ${byId} or (${v.legacyCode}::text is not null and split_part(d.legacy_code, '/', 1) = ${v.legacyCode}) or (d.number = ${v.number} and d.book_id is not distinct from ${v.bookId} and d.extra->>'autoNote' = 'Yes'))
    order by (d.id = ${byId}) desc limit 1`);
  return res.rows[0] ? Number(res.rows[0].id) : null;
}

/** old FillControl: the note with its rows */
export async function open(ctx: Ctx, id: number) {
  const v = await mustNote(ctx, id);
  const x = (v.extra ?? {}) as Record<string, unknown>;
  const lines = await ctx.db.select().from(voucherLines).where(eq(voucherLines.voucherId, id)).orderBy(asc(voucherLines.lineNo));
  const billIds = [...new Set(lines.map((l) => Number(((l.extra ?? {}) as Record<string, unknown>).billId) || 0).filter(Boolean))];
  const bills = billIds.length ? await billsOf(ctx, sql`v.id in ${sql.raw('(' + billIds.join(',') + ')')}`) : [];
  // the bills may be of the other ledger period (an old note of a bill carried forward): read them without the period
  const more = billIds.filter((b) => !bills.some((r) => Number(r.id) === b));
  if (more.length) {
    const r2 = await ctx.db.execute<Record<string, unknown>>(sql`select v.id, v.number, v.date, v.net_amount as net, v.taxable_amount as taxable, 0 as gst, coalesce(v.credit_days,0) as "crDays", v.party_id as "partyId" from vouchers v where v.id in ${sql.raw('(' + more.join(',') + ')')}`);
    bills.push(...r2.rows);
  }
  const posting = await postingOf(ctx, v);
  const [p] = v.partyId ? await ctx.db.select({ name: accounts.name, stateCode: accounts.stateCode }).from(accounts).where(eq(accounts.id, v.partyId)) : [];
  const rows = lines.map((l, i) => {
    const e = (l.extra ?? {}) as Record<string, unknown>;
    const b = bills.find((r) => Number(r.id) === Number(e.billId)) ?? {};
    const billDate = s(e.billDate) || d10(b.date) || '';
    const recDate = s(e.recDate) || null;
    return {
      key: `${s(e.billId)}|${recDate ?? ''}|${i}`, billId: Number(e.billId) || null, recDate, chk: true,
      billNo: s(e.billNo) || s(l.description), billDate, partyId: v.partyId, partyName: s(b.partyName) || s(p?.name), partyGroup: s(b.partyGroup),
      itemId: l.itemId, item: s(b.item), broker: s(b.broker), brokerId: b.brokerId ? Number(b.brokerId) : null, pcs: n(l.pcs), qty: n(l.qty),
      taxable: n(b.taxable), gst: n(b.gst), net: n(e.netAmt) || n(b.net), recOpening: 0, received: n(e.recAmt), pending: 0, retAmt: n(e.retAmt), retDate: e.retDate ?? null,
      tds: 0, dis: 0, intRec: 0, totDays: recDate && billDate ? days(billDate, recDate) : null, crDays: n(e.crDays), billCrDays: n(e.billCrDays), diffDays: n(e.diffDays),
      intAmt: n(e.intAmt), brkPer: n(e.brkPer), brkAmt: n(e.brkAmt), disPer: n(e.disPer), disAmt: n(e.disAmt), finalAmt: n(e.finalAmt) || n(l.amount),
      noteId: v.id, noteNo: v.number, noteDate: v.date, bookName: s(b.bookName), deliveryName: s(b.deliveryName), salesPerson: s(b.salesPerson), collectionPerson: s(b.collectionPerson), costCenter: s(b.costCenter)
    };
  });
  // the pending of each bill as on the note's date
  if (billIds.length) {
    const al = await allocsOf(ctx, billIds);
    for (const r of rows) {
      const list = al.get(Number(r.billId)) ?? [];
      r.pending = r.net - list.reduce((t, a) => t + (a.date && a.date <= v.date ? a.amount : 0), 0);
      r.recOpening = Math.abs(list.reduce((t, a) => t + (a.date && r.recDate && a.date < r.recDate ? a.amount : 0), 0));
    }
  }
  let tds: Record<string, string> | null = null;
  let remark = s(v.remark);
  if (posting) {
    const [d] = await ctx.db.select({ extra: vouchers.extra, remark: vouchers.remark }).from(vouchers).where(eq(vouchers.id, posting));
    const dx = (d?.extra ?? {}) as Record<string, unknown>;
    remark = s(d?.remark) || remark;
    if (n(dx.tdsAmt) > 0) tds = { amt: s(dx.tdsAmt), accountId: s(dx.tdsAccountId), sectionId: s(dx.tdsSectionId), section: s(dx.tdsSection), pct: s(dx.tdsPct), sur: s(dx.tdsSurcharge), cess: s(dx.tdsCess), gross: s(dx.tdsGross || dx.beforeTax), date: s(dx.tdsDate) };
  }
  const by = v.updatedById ?? v.createdById;
  const user = by ? (await ctx.db.execute<{ name: string }>(sql`select coalesce(name, email) as name from users where id = ${by}`)).rows[0]?.name : null;
  return {
    id: v.id, postingId: posting, number: v.number, date: v.date, bookId: v.bookId, partyId: v.partyId, partyName: s(p?.name), brokerId: v.brokerId,
    billType: Number(x.billType) || 0, intPer: s(x.intPer), intDays: s(x.intDays), gstPct: s(x.gstPct), hsn: s(x.hsn), lpcAccountId: Number(x.lpcAccountId) || null,
    from: s(x.from) || null, to: s(x.to) || null, status: x.billStatus !== undefined ? Number(x.billStatus) : null,
    taxable: n(v.taxableAmount) || n(x.beforeTax), cgst: n(v.cgstAmount), sgst: n(v.sgstAmount), igst: n(v.igstAmount), amount: n(v.netAmount), remark,
    provisional: x.provisional === 'Yes', tds, rows, user, updatedAt: v.updatedAt
  };
}

const listQuery = z.object({ bookId: z.coerce.number().int().positive().optional(), from: iso.optional(), to: iso.optional() });

/** Show Records (old ShowDateWise of the book's auto debit notes) */
export async function list(ctx: Ctx, raw: unknown) {
  const q = listQuery.parse(raw ?? {});
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.id, v.number, v.date, v.net_amount as amount, p.name as party, b.name as book
    from vouchers v left join accounts p on p.id = v.party_id left join books b on b.id = v.book_id
    where v.company_id = ${ctx.companyId} and v.type = 'INTEREST_DEBIT_NOTE' and v.ledger_period = ${ctx.period}
      ${q.bookId ? sql`and v.book_id = ${q.bookId}` : sql``} ${q.from ? sql`and v.date >= ${q.from}` : sql``} ${q.to ? sql`and v.date <= ${q.to}` : sql``}
    order by v.date, v.seq, v.number, v.id limit 5000`);
  return res.rows.map((r) => ({ id: Number(r.id), number: s(r.number), date: d10(r.date), amount: n(r.amount), party: s(r.party), book: s(r.book) }));
}

/** First / Previous / Next / Last of the book (old BarBtnFirst … ) */
export async function nav(ctx: Ctx, raw: unknown) {
  const q = z.object({ bookId: z.coerce.number().int().positive(), id: z.coerce.number().int().positive().optional(), dir: z.enum(['first', 'prev', 'next', 'last']) }).parse(raw);
  const base = and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'INTEREST_DEBIT_NOTE'), eq(vouchers.ledgerPeriod, ctx.period), eq(vouchers.bookId, q.bookId));
  const cur = q.id ? (await ctx.db.select({ date: vouchers.date, id: vouchers.id }).from(vouchers).where(eq(vouchers.id, q.id)))[0] : undefined;
  const fwd = q.dir === 'first' || q.dir === 'next';
  let cond = base;
  if (cur && (q.dir === 'prev' || q.dir === 'next')) {
    cond = and(base, q.dir === 'next' ? sql`(${vouchers.date}, ${vouchers.id}) > (${cur.date}, ${cur.id})` : sql`(${vouchers.date}, ${vouchers.id}) < (${cur.date}, ${cur.id})`);
  }
  const [r] = await ctx.db.select({ id: vouchers.id }).from(vouchers).where(cond).orderBy(fwd ? asc(vouchers.date) : desc(vouchers.date), fwd ? asc(vouchers.id) : desc(vouchers.id)).limit(1);
  return { id: r ? r.id : null };
}

/** old BtnDelete_Click */
export async function remove(ctx: Ctx, id: number) {
  requireRole(ctx, TYPES.DEBIT_NOTE.write, 'delete a debit note');
  const v = await mustNote(ctx, id);
  const posting = await postingOf(ctx, v);
  const ids = [v.id, ...(posting ? [posting] : [])];
  // old: "Please Remove Bank Adjustment Against Debit Note" (PendingAdjustmentSubMst / RecSubBilladjustMst on the note)
  const adj = await ctx.db.select({ id: billAllocations.id }).from(billAllocations).where(inArray(billAllocations.billId, ids)).limit(1);
  if (adj.length) throw conflict('Please Remove Bank Adjustment Against Debit Note');
  if (posting) await deleteDoc(ctx, TYPES.DEBIT_NOTE, posting);
  await ctx.db.delete(vouchers).where(eq(vouchers.id, v.id));
  await audit(ctx, 'interest-debit-notes', v.id, 'DELETE', `Auto Debit Note ${v.number} deleted`, { number: v.number });
  return { ok: true, message: `Voucher Deleted Successfully With No. :- ${v.number}` };
}

/* ------------------------------------------------------------------------------------------- T.D.S. Details */

const tdsSchema = z.object({
  accountId: z.coerce.number().int().positive().optional().nullable(), sectionId: z.coerce.number().int().positive().optional().nullable(),
  section: z.string().max(60).optional().default(''), pct: z.coerce.number().min(0).default(0), sur: z.coerce.number().min(0).default(0), cess: z.coerce.number().min(0).default(0),
  amt: z.coerce.number().min(0).default(0), gross: z.coerce.number().min(0).default(0), date: iso.optional().nullable()
});

/** the posting body again, as it was saved, with or without its T.D.S. line */
async function repost(ctx: Ctx, v: typeof vouchers.$inferSelect, posting: number, tds: z.infer<typeof tdsSchema> | null) {
  const d = (await getDoc(ctx, TYPES.DEBIT_NOTE, posting)) as Record<string, unknown> & { lines: Record<string, unknown>[]; extra: Record<string, string> | null };
  const keep = Object.fromEntries(Object.entries(d.extra ?? {}).filter(([k]) => !k.startsWith('tds')).map(([k, x]) => [k, s(x)]));
  const first = (d.lines ?? [])[0] ?? {};
  const extra: Record<string, string> = { ...keep, noteEntry: '1', jvFormat: '1', autoNote: 'Yes',
    ...(tds ? { tdsAmt: String(tds.amt), tdsAccountId: String(tds.accountId), ...(tds.sectionId ? { tdsSectionId: String(tds.sectionId) } : {}), tdsSection: tds.section, tdsPct: String(tds.pct),
      tdsSurcharge: String(tds.sur), tdsCess: String(tds.cess), tdsGross: String(tds.gross), ...(tds.date ? { tdsDate: tds.date } : {}) } : {}) };
  // an empty value clears a saved one
  for (const k of Object.keys(d.extra ?? {})) if (k.startsWith('tds') && !(k in extra)) extra[k] = '';
  await updateDoc(ctx, TYPES.DEBIT_NOTE, posting, {
    format: 'journal', bookId: d.bookId, number: d.number, date: s(d.date).slice(0, 10), partyId: d.partyId, brokerId: d.brokerId ?? undefined, amount: n(v.netAmount),
    refNo: d.refNo ?? undefined, refDate: d.refDate ? s(d.refDate).slice(0, 10) : undefined, remark: d.remark ?? undefined, narration: d.narration ?? undefined,
    lines: [{ itemId: first.itemId ?? undefined, remark2: first.remark2 ?? undefined }], extra
  });
}

/** old BarBtnSaveTDS_ItemClick */
export async function saveTds(ctx: Ctx, id: number, raw: unknown) {
  requireRole(ctx, TYPES.DEBIT_NOTE.write, 'edit a debit note');
  const t = tdsSchema.parse(raw);
  const v = await mustNote(ctx, id);
  if (!(t.accountId && t.amt > 0 && t.gross > 0 && (t.sectionId || s(t.section)))) throw unprocessable('Please Enter Proper Details.');
  const [p] = v.partyId ? await ctx.db.select({ pan: accounts.pan, name: accounts.name }).from(accounts).where(eq(accounts.id, v.partyId)) : [];
  if (p && !s(p.pan)) throw unprocessable(`Please Enter Pan no For Party : ${p.name}`);
  const posting = await postingOf(ctx, v);
  if (!posting) throw notFound('Debit note posting');
  await repost(ctx, v, posting, t);
  await ctx.db.update(vouchers).set({ tdsAmount: String(t.amt), extra: { ...((v.extra ?? {}) as Record<string, unknown>), tdsAmt: String(t.amt), tdsAccountId: String(t.accountId), tdsSection: s(t.section), tdsPct: String(t.pct) }, updatedById: ctx.userId, updatedAt: new Date() } as never).where(eq(vouchers.id, id));
  return { ok: true, message: `TDS Details Save Successfully With No. :- ${v.number}` };
}

/** old BarBtnDeleteTds_ItemClick */
export async function deleteTds(ctx: Ctx, id: number) {
  requireRole(ctx, TYPES.DEBIT_NOTE.write, 'edit a debit note');
  const v = await mustNote(ctx, id);
  const posting = await postingOf(ctx, v);
  if (!posting) throw notFound('Debit note posting');
  await repost(ctx, v, posting, null);
  const x = Object.fromEntries(Object.entries((v.extra ?? {}) as Record<string, unknown>).filter(([k]) => !k.startsWith('tds')));
  await ctx.db.update(vouchers).set({ tdsAmount: '0', extra: x, updatedById: ctx.userId, updatedAt: new Date() } as never).where(eq(vouchers.id, id));
  return { ok: true, message: `TDS Deleted Successfully For No. :- ${v.number}` };
}

/** the screen's starting values: the last note's Int (%), Int Calc Days, GST (%), HSN Code, LPC Account and Bill List On
 *  (the old form kept the last ones typed), the book's switches and the next number */
export async function defaults(ctx: Ctx, raw: unknown) {
  const q = z.object({ bookId: z.coerce.number().int().positive().optional() }).parse(raw ?? {});
  const [last] = await ctx.db.select({ extra: vouchers.extra, bookId: vouchers.bookId }).from(vouchers)
    .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'INTEREST_DEBIT_NOTE'), ...(q.bookId ? [eq(vouchers.bookId, q.bookId)] : [])))
    .orderBy(desc(vouchers.date), desc(vouchers.id)).limit(1);
  const x = (last?.extra ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { intPer: s(x.intPer) || '18', intDays: s(x.intDays) || '365', gstPct: s(x.gstPct) || '5', hsn: s(x.hsn), lpcAccountId: Number(x.lpcAccountId) || null, billType: Number(x.billType) || 0 };
  if (q.bookId) {
    const bs = await bookOf(ctx, q.bookId);
    out.book = { disableTaxable: bs.disableTaxable, provisional: bs.provisional, isTds: bs.isTds, crDaysMax: bs.crDaysMax, daysMinus: bs.daysMinus, onTaxable: bs.onTaxable, onTaxableRecv: bs.onTaxableRecv, onNetInRecpt: bs.onNetInRecpt,
      tdsAccountId: null };
  }
  return out;
}
