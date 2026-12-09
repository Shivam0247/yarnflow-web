/**
 * Purchase Bill Import (old FrmImportExcelData, type "Purchase Bill Import"): the mill's invoice Excel brought in as
 * purchase bills against our purchase orders.
 *
 *   Get Data  → every row's purchase order (Order_ref) must be in the system and approved; a row whose bill is already
 *               in (the order's party + Int_Ref_Excise_Invoice_No, this company and year) is Yes_No = YES (red);
 *   Save      → the NO rows, one bill per invoice no (rows of one invoice one after another), in the chosen purchase
 *               book: party, delivery party, broker and credit days from the order, the item, brand, GST and order rate
 *               (by grade) from its line; date = Challan_date; Transporter / Vehicle / Grade / Lot made when missing.
 *               The bills wait for approval (old Pur_IsApporval 0): they hold the stock, and go into the accounts when
 *               opened and saved in Purchase Bill (or approved).
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { books, financialYears, lots, masterValues, transporters, vehicles, voucherLines, vouchers } from '../db/schema.js';
import { unprocessable } from '../lib/errors.js';
import { requireRole, type Ctx } from './context.js';
import { createDoc } from './documents.js';
import { TYPES } from './types.js';

/** the columns of the old blank Excel (btnGetBlankExcel), in its order */
export const PURCHASE_IMPORT_COLUMNS = [
  'Agent_Name', 'Int_Ref_Excise_Invoice_No', 'Challan_ref', 'Challan_date', 'Order_ref', 'Order_Date', 'Customer_Name', 'Billing_document', 'LR_No',
  'Transporter_Name', 'Vehicle_No', 'Material_Name', 'Batch_Ref', 'Grade', 'Cops', 'No_Of_Packs', 'Quantity', 'Rate', 'Net_Amount', 'Sales_Person',
  'Broker_Name', 'Item_Name', 'Cr_Days', 'Brand', 'Order_Rate'
] as const;

const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]).optional());
const checkSchema = z.object({ rows: z.array(rowSchema).max(5000) });
const saveSchema = z.object({ bookId: z.coerce.number().int().positive(), rows: z.array(rowSchema).max(5000) });

type Row = Record<string, string | number | null | undefined>;
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown) => {
  const n = Number(str(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** a date from the sheet: YYYY-MM-DD (the screen turns Excel dates into it), DD-MM-YYYY, DD/MM/YYYY or DD.MM.YYYY */
export function sheetDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

interface GradeRate { SalSS_Grade?: string; SalSS_Rate?: string }
interface Order {
  id: number; number: string; status: string; partyId: number | null; creditDays: number | null; brokerId: number | null; approvedQ: string | null;
  line: { id: number; itemId: number | null; brand: string | null; gstRate: number | null; rb: GradeRate[] } | null;
}

/** the purchase orders the rows name, by number (old QuotationMst Sal_Id), with their first line */
async function ordersOf(ctx: Ctx, rows: Row[]) {
  const nos = [...new Set(rows.map((r) => str(r.Order_ref)).filter(Boolean))];
  const map = new Map<string, Order>();
  if (!nos.length) return map;
  const vs = await ctx.db
    .select({ id: vouchers.id, number: vouchers.number, status: vouchers.status, partyId: vouchers.partyId, creditDays: vouchers.creditDays, brokerId: vouchers.brokerId, extra: vouchers.extra })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'PURCHASE_ORDER'), inArray(vouchers.number, nos)));
  const ls = vs.length
    ? await ctx.db.select({ id: voucherLines.id, voucherId: voucherLines.voucherId, itemId: voucherLines.itemId, brand: voucherLines.brand, gstRate: voucherLines.gstRate, extra: voucherLines.extra })
        .from(voucherLines).where(inArray(voucherLines.voucherId, vs.map((v) => v.id))).orderBy(asc(voucherLines.lineNo), asc(voucherLines.id))
    : [];
  for (const v of vs) {
    const l = ls.find((x) => x.voucherId === v.id);
    const x = (v.extra as Record<string, unknown> | null) ?? {};
    map.set(v.number, {
      id: v.id, number: v.number, status: v.status, partyId: v.partyId, creditDays: v.creditDays, brokerId: v.brokerId, approvedQ: typeof x.approvedQ === 'string' ? x.approvedQ : null,
      line: l ? { id: l.id, itemId: l.itemId, brand: l.brand, gstRate: l.gstRate === null ? null : Number(l.gstRate), rb: gradeRates(l.extra) } : null
    });
  }
  return map;
}

/** the order line's grade-wise rates (old QuotationSubSMst, kept on the line as extra.rb) */
function gradeRates(extra: unknown): GradeRate[] {
  const rb = (extra as Record<string, unknown> | null)?.rb;
  return Array.isArray(rb) ? (rb as GradeRate[]) : [];
}

const approved = (o: Order) => o.status !== 'PENDING_APPROVAL' && o.status !== 'REJECTED' && o.approvedQ !== '0';

/** Get Data: each row with Yes_No — YES when its bill is already in (shown red) */
export async function checkPurchaseImport(ctx: Ctx, raw: unknown) {
  const { rows } = checkSchema.parse(raw);
  const orders = await ordersOf(ctx, rows);
  for (const r of rows) {
    const ref = str(r.Order_ref);
    const o = orders.get(ref);
    if (!o) throw unprocessable('Order Not Found in System, Please check Order No : ' + ref);
    if (!approved(o)) throw unprocessable('Please Approve Purchase Order. Order No : ' + ref);
  }
  const keys = [...new Set(rows.map((r) => `${orders.get(str(r.Order_ref))!.partyId}|${str(r.Int_Ref_Excise_Invoice_No)}`))];
  const have = new Set<string>();
  if (keys.length) {
    const inv = [...new Set(rows.map((r) => str(r.Int_Ref_Excise_Invoice_No)).filter(Boolean))];
    if (inv.length) {
      const got = await ctx.db.select({ partyId: vouchers.partyId, refNo: vouchers.refNo }).from(vouchers)
        .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.fyId, ctx.fyId), eq(vouchers.type, 'PURCHASE_BILL'), inArray(vouchers.refNo, inv)));
      for (const g of got) have.add(`${g.partyId}|${str(g.refNo)}`);
    }
  }
  return {
    rows: rows.map((r): Row & { Yes_No: string } => ({ ...r, Yes_No: have.has(`${orders.get(str(r.Order_ref))!.partyId}|${str(r.Int_Ref_Excise_Invoice_No)}`) ? 'YES' : 'NO' })),
    columns: [...PURCHASE_IMPORT_COLUMNS, 'Yes_No']
  };
}

/** a master by name, made when missing (as the old Get Data) */
async function transporterOf(ctx: Ctx, name: string) {
  if (!name) return null;
  const [t] = await ctx.db.select({ id: transporters.id }).from(transporters).where(and(eq(transporters.companyId, ctx.mcId), sql`upper(trim(${transporters.name})) = ${name.toUpperCase()}`));
  if (t) return t.id;
  const [n] = await ctx.db.insert(transporters).values({ companyId: ctx.mcId, name }).returning({ id: transporters.id });
  return n.id;
}
async function vehicleOf(ctx: Ctx, no: string) {
  if (!no) return;
  const [v] = await ctx.db.select({ id: vehicles.id }).from(vehicles).where(and(eq(vehicles.companyId, ctx.mcId), sql`upper(trim(${vehicles.number})) = ${no.toUpperCase()}`));
  if (!v) await ctx.db.insert(vehicles).values({ companyId: ctx.mcId, number: no.slice(0, 20) });
}
async function gradeOf(ctx: Ctx, name: string) {
  const [g] = await ctx.db.select({ id: masterValues.id, code: masterValues.legacyCode }).from(masterValues)
    .where(and(eq(masterValues.companyId, ctx.mcId), eq(masterValues.kind, 'GRADE'), sql`upper(trim(${masterValues.name})) = ${name.toUpperCase()}`));
  if (g) return g.code ?? 'G' + g.id;
  const [n] = await ctx.db.insert(masterValues).values({ companyId: ctx.mcId, kind: 'GRADE', name }).returning({ id: masterValues.id });
  return 'G' + n.id;
}
async function lotOf(ctx: Ctx, no: string, itemId: number | null, partyId: number | null) {
  if (!no) return;
  const [l] = await ctx.db.select({ id: lots.id }).from(lots).where(and(eq(lots.companyId, ctx.mcId), sql`upper(trim(${lots.number})) = ${no.toUpperCase()}`));
  // as the old Get Data: the lot is the order's party's, of its item
  if (l) await ctx.db.update(lots).set({ partyId, itemId }).where(eq(lots.id, l.id));
  else await ctx.db.insert(lots).values({ companyId: ctx.mcId, number: no.slice(0, 60), itemId, partyId });
}

const dmy = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** Save: the NO rows as purchase bills waiting for approval, one per invoice no */
export async function savePurchaseImport(ctx: Ctx, raw: unknown) {
  requireRole(ctx, TYPES.PURCHASE_BILL.write, 'import purchase bills');
  const { bookId, rows: all } = saveSchema.parse(raw);
  const [book] = await ctx.db.select().from(books).where(and(eq(books.id, bookId), eq(books.voucherType, 'PURCHASE_BILL')));
  if (!book) throw unprocessable('Please Select Book');
  const checked = (await checkPurchaseImport(ctx, { rows: all })).rows;
  const rows = checked.filter((r) => r.Yes_No === 'NO');
  if (!rows.length) throw unprocessable('No New Bill Found To Import');
  const orders = await ordersOf(ctx, rows);
  const [fy] = await ctx.db.select().from(financialYears).where(eq(financialYears.id, ctx.fyId));

  // book setting "PurImportBillShouldNotWorkOverDays": bills of this book waiting for approval longer than its days
  // stop the next import (not for an administrator)
  const bx = (book.extra as Record<string, unknown> | null) ?? {};
  const osOn = !!(bx.otherSettings as Record<string, unknown> | undefined)?.PurImportBillShouldNotWorkOverDays;
  const days = Number((bx.otherSettingValues as Record<string, unknown> | undefined)?.PurImportBillShouldNotWorkOverDays) || 0;
  if (osOn && ctx.role !== 'ADMIN') {
    const [old] = (await ctx.db.execute<{ number: string; d: number }>(sql`
      select number, (current_date - date) as d from vouchers
      where company_id = ${ctx.companyId} and book_id = ${bookId} and fy_id = ${ctx.fyId} and type = 'PURCHASE_BILL' and status = 'PENDING_APPROVAL'
      order by date asc limit 1`)).rows;
    if (old && Number(old.d) > days) throw unprocessable(`Please Approve Pending Bill\nPurchase BIll No\n\nBill No : ${old.number}  Over Days : ${old.d}`);
  }

  // rows of one invoice, one after another, make one bill (old PreviousPBillNo)
  const groups: Row[][] = [];
  let prev: string | null = null;
  for (const r of rows) {
    const inv = str(r.Int_Ref_Excise_Invoice_No);
    if (prev !== null && inv === prev) groups[groups.length - 1].push(r);
    else groups.push([r]);
    prev = inv;
  }

  const made: { id: number; number: string; invNo: string }[] = [];
  for (const g of groups) {
    const first = g[0];
    const invNo = str(first.Int_Ref_Excise_Invoice_No);
    const date = sheetDate(first.Challan_date);
    if (!date || date < fy.startDate || date > fy.endDate) throw unprocessable(`Please Enter Date Between ${dmy(fy.startDate)}TO${dmy(fy.endDate)}`);
    const o = orders.get(str(first.Order_ref))!;
    if (!approved(o)) throw unprocessable('Please Approve Purchase Order. Order No : ' + o.number);
    const transporterId = await transporterOf(ctx, str(first.Transporter_Name));
    await vehicleOf(ctx, str(first.Vehicle_No));
    const lines = [];
    for (const r of g) {
      const ro = orders.get(str(r.Order_ref))!;
      const grade = str(r.Grade);
      if (!grade) throw unprocessable(`Grade Not Found in Excel Sheet.\nPlease check Excel Sheet.\n\nBill No : ${invNo}  Challan No : ${str(r.Challan_ref)}`);
      const gradeCode = await gradeOf(ctx, grade);
      const itemId = ro.line?.itemId ?? null;
      if (!itemId) throw unprocessable('Item Not Found In Order No : ' + ro.number);
      await lotOf(ctx, str(r.Batch_Ref), itemId, ro.partyId);
      const rb = ro.line?.rb ?? [];
      const orderRate = rb.find((x) => str(x.SalSS_Grade) === gradeCode || str(x.SalSS_Grade).toUpperCase() === grade.toUpperCase())?.SalSS_Rate ?? '';
      const open = ['OPEN', 'PARTIAL'].includes(ro.status);
      lines.push({
        itemId, brand: ro.line?.brand ?? null, grade, lotNo: str(r.Batch_Ref) || null, cops: num(r.Cops), pcs: num(r.No_Of_Packs), qty: num(r.Quantity), rate: num(r.Rate),
        gstRate: ro.line?.gstRate ?? undefined, remark1: str(r.Billing_document) || null, challanNo: str(r.Challan_ref) || null, challanDate: sheetDate(r.Challan_date),
        lrNo: str(r.LR_No) || null, sourceLineId: open && ro.line ? ro.line.id : undefined,
        extra: { orderId: ro.number, orderRate: orderRate ? String(orderRate) : '', netAmountSheet: str(r.Net_Amount) }
      });
    }
    const doc = (await createDoc(ctx, TYPES.PURCHASE_BILL, {
      bookId, date, partyId: o.partyId, deliveryPartyId: o.partyId, brokerId: o.brokerId, creditDays: o.creditDays ?? 0,
      refNo: invNo, refDate: date, transporterId, lrNo: str(first.LR_No) || null, lrDate: date, vehicleNo: str(first.Vehicle_No) || null,
      extra: { importedFrom: 'Excel', netAmountSheet: str(first.Net_Amount) }, lines
    }, { pendingApproval: 'Imported from the mill Excel (Purchase Bill Import)' })) as { id: number; number: string };
    made.push({ id: doc.id, number: doc.number, invNo });
  }
  return { bills: made, message: 'Purchase Bill Import Import Successfully!!!!' };
}
