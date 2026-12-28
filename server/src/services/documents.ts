/**
 * Document engine — create / update / delete / workflow actions for every
 * voucher type (see types.ts). Everything happens in one DB transaction:
 *
 *   validate → number → calculate GST → save header + lines →
 *   post ledger (double entry) → post stock → bill-wise allocations →
 *   refresh order / schedule status → audit log
 */
import { billInPeriod, pendingSql } from './bills.js';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import {
  accounts, approvalLogs, auditLogs, billAllocations, books, companies, counters, financialYears, godowns, items,
  ledgerEntries, persons, stockEntries, voucherLines, vouchers
} from '../db/schema.js';
import { addDays, today } from '../lib/dates.js';
import { badRequest, conflict, forbidden, locked, notFound, unprocessable } from '../lib/errors.js';
import { r2, r3, sum } from '../lib/money.js';
import { calcDocument } from './calc.js';
import { requireRole, type Ctx } from './context.js';
import { defaultBook, SYS, sysAccount, usableBooks } from './setup.js';
import { BILL_SQL, BILL_TYPES, isBill, ORDER_TYPES, TYPES, type TypeDef, type VoucherType } from './types.js';
import { enqueueFor } from './whatsapp.js';
import { enqueueEmailFor } from './email.js';
import { clearDashboardCache } from './reports.js';
import * as schedule from './schedule.js';
import { assertNotLocked } from './transactionLock.js';
import { assertRight, formOfDoc, rightsOf } from './rights.js';
import { orderDecided } from './push.js';
import { deductionSchema, deductionsOf, makeNotes, releaseNotes } from './receiptNotes.js';

/** over-delivery allowed against an order / schedule (yarn weights vary) */
export const TOLERANCE = 0.1;

/* ------------------------------------------------------------- input schema */
const num = z.coerce.number();
const optNum = z.coerce.number().optional().nullable();
const optStr = z.string().trim().max(240).optional().nullable();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const optDate = dateStr.optional().nullable().or(z.literal('').transform(() => null));

export const lineSchema = z.object({
  itemId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive().optional().nullable(),
  description: optStr,
  brand: optStr,
  lotNo: optStr,
  grade: optStr,
  hsn: optStr,
  unit: z.string().max(10).optional().nullable(),
  godownId: z.coerce.number().int().positive().optional().nullable(),
  pcs: optNum,
  cops: optNum,
  qty: optNum,
  /** the line's weight where it is kept apart from the quantity (old Purs_Weight — the general purchase's Qty. and Weight) */
  weight: optNum,
  rate: optNum,
  discPct: optNum,
  discAmount: optNum,
  freightPct: optNum,
  freightAmount: optNum,
  insurancePct: optNum,
  insuranceAmount: optNum,
  gstRate: optNum,
  amount: optNum,
  debit: optNum,
  credit: optNum,
  remark1: optStr,
  remark2: optStr,
  challanNo: optStr,
  challanDate: optDate,
  purchaseRef: optStr,
  purchaseInvNo: optStr,
  lrNo: optStr,
  sourceLineId: z.coerce.number().int().positive().optional().nullable(),
  /** dispatch schedule: the purchase bill line whose stock it takes */
  stockLineId: z.coerce.number().int().positive().optional().nullable(),
  /** fields of the old software's line that have no column of their own (TCS %, order rate, box/pallet …);
   *  `rateBreakup` is the grade-wise rate list of an order line (the old Grade Wise Rate window, one row per grade) */
  extra: z.record(z.string(), z.union([z.string().max(120), z.array(z.record(z.string(), z.string().max(60).nullable())).max(60)])).optional().nullable()
});
export type LineIn = z.infer<typeof lineSchema>;

export const docSchema = z.object({
  bookId: z.coerce.number().int().positive().optional().nullable(),
  number: z.string().trim().max(40).optional().nullable(),
  date: dateStr,
  partyId: z.coerce.number().int().positive().optional().nullable(),
  deliveryPartyId: z.coerce.number().int().positive().optional().nullable(),
  brokerId: z.coerce.number().int().positive().optional().nullable(),
  agentId: z.coerce.number().int().positive().optional().nullable(),
  orderMode: optStr,
  brokerageRate: optNum,
  brokerageType: z.enum(['PER_KG', 'PERCENT']).optional(),
  millId: z.coerce.number().int().positive().optional().nullable(),
  salesPersonId: z.coerce.number().int().positive().optional().nullable(),
  costCenterId: z.coerce.number().int().positive().optional().nullable(),
  godownId: z.coerce.number().int().positive().optional().nullable(),
  toGodownId: z.coerce.number().int().positive().optional().nullable(),
  bankAccountId: z.coerce.number().int().positive().optional().nullable(),
  /** the old form (Ftype) a receipt / payment was made in: BANKREC, CASHREC, BANKRECON …; other types take their own */
  subtype: z.string().trim().max(20).optional().nullable(),
  collectionPerson: optStr,
  collectionPersonId: z.coerce.number().int().positive().optional().nullable(),
  sourceId: z.coerce.number().int().positive().optional().nullable(),
  refNo: optStr,
  refDate: optDate,
  refName: optStr,
  doNo: optStr,
  opportunityNo: optStr,
  extra: z.record(z.string(), z.string().max(240)).optional().nullable(),
  reason: optStr,
  creditDays: z.coerce.number().int().min(0).optional().nullable(),
  dueDate: optDate,
  expDeliveryDate: optDate,
  processType: optStr,
  orderType: optStr,
  priority: z.enum(['URGENT', 'NORMAL', 'LOW']).optional(),
  terms: z.string().max(4000).optional().nullable(),
  transporterId: z.coerce.number().int().positive().optional().nullable(),
  vehicleNo: optStr,
  lrNo: optStr,
  lrDate: optDate,
  parcels: z.coerce.number().int().optional().nullable(),
  driverName: optStr,
  deliveryAddress: z.string().max(1000).optional().nullable(),
  distanceKm: z.coerce.number().int().optional().nullable(),
  placeOfSupply: z.string().length(2).optional().nullable(),
  reverseCharge: z.boolean().optional(),
  isTcs: z.boolean().optional(),
  tcsRate: optNum,
  tdsRate: optNum,
  currency: z.string().length(3).optional(),
  exchangeRate: optNum,
  addLess: optNum,
  discounts: z.array(z.object({ label: z.string().max(60), amount: num })).optional(),
  mode: z.enum(['NEFT', 'RTGS', 'CHEQUE', 'UPI', 'CASH', 'OTHER']).optional().nullable(),
  instrumentNo: optStr,
  instrumentDate: optDate,
  amount: optNum,
  remark: z.string().max(2000).optional().nullable(),
  narration: z.string().max(2000).optional().nullable(),
  ewbNo: optStr,
  /** 'journal': the old software's journal form (account lines with debit / credit), used for journals, debit and credit notes */
  format: z.enum(['journal']).optional().nullable(),
  lines: z.array(lineSchema).default([]),
  /** receipts / payments: positive; a note entered in the journal form may be negative (a debit note on a sale bill reopens it) */
  allocations: z.array(z.object({ billId: z.coerce.number().int().positive(), amount: num.refine((v) => v !== 0, 'Amount must not be 0'),
    /** old RecSubBilladjustMst.RecSS_DiffDays: days past the credit days on the receipt date */
    diffDays: z.coerce.number().int().optional().nullable() })).optional(),
  /** receipt / payment: the Add/Less booked on each bill (old Bill Adjustment's Add/Less panel → credit / debit notes) */
  deductions: z.array(deductionSchema).max(200).optional(),
  autoAdjust: z.boolean().optional()
});
export type DocIn = z.infer<typeof docSchema>;

/* ---------------------------------------------------------------- helpers */
export async function audit(ctx: Ctx, entity: string, entityId: number, action: string, summary: string, data?: unknown) {
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity, entityId, action, summary, data: (data ?? null) as never });
}

export async function loadFy(ctx: Ctx) {
  const [fy] = await ctx.db.select().from(financialYears).where(and(eq(financialYears.id, ctx.fyId), eq(financialYears.companyId, ctx.companyId)));
  if (!fy) throw notFound('Financial year');
  return fy;
}

export async function assertWritableFy(ctx: Ctx, date: string) {
  const fy = await loadFy(ctx);
  if (fy.isLocked) throw locked(`Year End Is Done For Period ${fy.label} Due To Can Not Edit`);
  if (date < fy.startDate || date > fy.endDate) throw unprocessable(`Date must be within FY ${fy.label} (${fy.startDate} to ${fy.endDate})`);
  return fy;
}

export async function nextNumber(ctx: Ctx, bookId: number, fyLabel: string) {
  const [book] = await ctx.db.select().from(books).where(eq(books.id, bookId));
  const res = await ctx.db.execute<{ last_number: number }>(sql`
    insert into counters (book_id, fy_id, last_number) values (${bookId}, ${ctx.fyId}, 1)
    on conflict (book_id, fy_id) do update set last_number = counters.last_number + 1
    returning last_number`);
  const seq = Number(res.rows[0].last_number);
  return { seq, number: formatNumber(book.prefix, book.padding, book.withFySuffix, seq, fyLabel) };
}

export const formatNumber = (prefix: string, padding: number, fySuffix: boolean, seq: number, fy: string) =>
  prefix + String(seq).padStart(padding, '0') + (fySuffix ? '/' + fy : '');

/** what the next number will be (not reserved) */
export async function peekNumber(ctx: Ctx, type: VoucherType, bookId?: number | null) {
  const book = bookId ? (await ctx.db.select().from(books).where(and(eq(books.id, bookId), usableBooks(ctx.companyId, ctx.mcId))))[0] : await defaultBook(ctx.db, ctx.companyId, type);
  if (!book) throw notFound('Book');
  const fy = await loadFy(ctx);
  const [c] = await ctx.db.select().from(counters).where(and(eq(counters.bookId, book.id), eq(counters.fyId, ctx.fyId)));
  return { bookId: book.id, number: formatNumber(book.prefix, book.padding, book.withFySuffix, (c?.lastNumber ?? 0) + 1, fy.label) };
}

async function getAccount(ctx: Ctx, id: number | null | undefined, what: string) {
  if (!id) return null;
  const [a] = await ctx.db.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.companyId, ctx.mcId)));
  if (!a) throw unprocessable(`${what} not found`);
  return a;
}

/** current ledger balance of an account (Dr positive), opening included */
export async function accountBalance(ctx: Pick<Ctx, 'db' | 'companyId' | 'mcId' | 'period'>, accountId: number, upto?: string) {
  const [a] = await ctx.db.select().from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.companyId, ctx.mcId)));
  if (!a) return 0;
  const opening = a.openingType === 'DR' ? a.openingBalance : -a.openingBalance;
  const res = await ctx.db.execute<{ bal: string }>(sql`
    select coalesce(sum(debit - credit), 0) as bal from ledger_entries
    where account_id = ${accountId} and company_id = ${ctx.companyId} and ledger_period = ${ctx.period} ${upto ? sql`and date <= ${upto}` : sql``}`);
  return r2(opening + Number(res.rows[0].bal));
}

/** pending amount of bills in the current books (net − settled; TDS is a settlement of its own) */
export async function billPending(ctx: { db: Tx; period: number }, billIds: number[], excludeVoucherId?: number) {
  if (!billIds.length) return new Map<number, number>();
  const rows = await ctx.db.execute<{ id: number; pending: string }>(sql`
    select v.id, ${pendingSql(ctx, 'v', { excludeVoucherId })} as pending
    from vouchers v where v.id in ${sql.raw('(' + billIds.map(Number).join(',') + ')')}`);
  return new Map(rows.rows.map((r) => [Number(r.id), r2(Number(r.pending))]));
}

/** available stock for an item / lot / grade (optionally in one godown) */
export async function stockAvailable(db: Tx, companyId: number, k: { itemId: number; lotNo?: string | null; grade?: string | null; godownId?: number | null }) {
  const res = await db.execute<{ q: string }>(sql`
    select coalesce(sum(qty_in - qty_out), 0) as q from stock_entries
    where company_id = ${companyId} and item_id = ${k.itemId}
      and coalesce(lot_no, '') = ${k.lotNo ?? ''} and coalesce(grade, '') = ${k.grade ?? ''}
      ${k.godownId ? sql`and godown_id = ${k.godownId}` : sql``}`);
  return r3(Number(res.rows[0].q));
}

/* --------------------------------------------- source line / pending logic */
interface SourceLine {
  id: number;
  voucherId: number;
  qty: number;
  pcs: number;
  orderLineId: number | null;
  lineStatus: string | null;
  vType: VoucherType;
  vStatus: string;
  vPartyId: number | null;
  vNumber: string;
  vOrderType: string | null;
}

async function loadSourceLines(db: Tx, companyId: number, ids: number[]) {
  if (!ids.length) return new Map<number, SourceLine>();
  const rows = await db
    .select({
      id: voucherLines.id, voucherId: voucherLines.voucherId, qty: voucherLines.qty, pcs: voucherLines.pcs,
      orderLineId: voucherLines.orderLineId, lineStatus: voucherLines.lineStatus,
      vType: vouchers.type, vStatus: vouchers.status, vPartyId: vouchers.partyId, vNumber: vouchers.number, vOrderType: vouchers.orderType
    })
    .from(voucherLines)
    .innerJoin(vouchers, eq(vouchers.id, voucherLines.voucherId))
    .where(and(inArray(voucherLines.id, ids), eq(vouchers.companyId, companyId)));
  return new Map(rows.map((r) => [r.id, r as SourceLine]));
}

/**
 * Quantity already consumed from each source line by documents of `childTypes`
 * (e.g. schedule lines consumed by sale bills), optionally excluding one voucher.
 */
export async function consumedQty(db: Tx, lineIds: number[], childTypes: VoucherType[], by: 'source' | 'order', excludeVoucherId?: number) {
  if (!lineIds.length) return new Map<number, number>();
  const col = by === 'source' ? voucherLines.sourceLineId : voucherLines.orderLineId;
  const rows = await db
    .select({ lid: col, q: sql<string>`sum(${voucherLines.qty})`, p: sql<string>`sum(${voucherLines.pcs})` })
    .from(voucherLines)
    .innerJoin(vouchers, eq(vouchers.id, voucherLines.voucherId))
    .where(and(
      inArray(col, lineIds),
      inArray(vouchers.type, childTypes),
      ne(vouchers.status, 'CANCELLED'),
      excludeVoucherId ? ne(vouchers.id, excludeVoucherId) : undefined
    ))
    .groupBy(col);
  return new Map(rows.map((r) => [Number(r.lid), r3(Number(r.q))]));
}

/** child document types that consume a source type's lines */
const CONSUMERS: Partial<Record<VoucherType, { types: VoucherType[]; by: 'source' | 'order' }>> = {
  SALES_ORDER: { types: ['SALE_BILL'], by: 'order' },
  PURCHASE_ORDER: { types: ['PURCHASE_BILL'], by: 'order' },
  DISPATCH_SCHEDULE: { types: ['SALE_BILL'], by: 'source' },
  SALE_BILL: { types: ['SALE_RETURN'], by: 'source' },
  PURCHASE_BILL: { types: ['PURCHASE_RETURN'], by: 'source' }
};
/** for schedules against an order, how much of the order is already scheduled */
const SCHEDULED_BY: Partial<Record<VoucherType, VoucherType[]>> = { SALES_ORDER: ['DISPATCH_SCHEDULE'] };

/** voucher ids of the root orders behind some lines */
async function orderVouchersOf(db: Tx, orderLineIds: (number | null | undefined)[]) {
  const ids = [...new Set(orderLineIds.filter(Boolean))] as number[];
  if (!ids.length) return [];
  const rows = await db.select({ v: voucherLines.voucherId }).from(voucherLines).where(inArray(voucherLines.id, ids));
  return rows.map((r) => r.v);
}

/** the kg left at which an order line closes by itself (the old ValuesMst "Sales / Purchase Soda Auto Close Qty", kept on
 *  the main company: saleAutoCloseQty / purAutoCloseQty); 0 = off, and for anything but an order */
async function autoCloseQty(db: Tx, companyId: number, type: VoucherType) {
  const key = type === 'SALES_ORDER' ? 'saleAutoCloseQty' : type === 'PURCHASE_ORDER' ? 'purAutoCloseQty' : null;
  if (!key) return 0;
  const r = (await db.execute<{ q: string | null }>(sql`select (m.extra->>${key}) as q from companies c join companies m on m.id = coalesce(c.master_company_id, c.id) where c.id = ${companyId}`)).rows[0];
  const n = Number(r?.q ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The old ValuesMst setting 50 "Sales Lock Qty?" (on, 50 kg in the books brought over), checked when a dispatch
 * schedule is saved (FrmDispatchSchedule BtnSave_Click): on a Yarn order a user may schedule up to this many kg more
 * than the order has pending ("Order Quantity More then Schedule Quantity. Your Schedule Is Lock. Please Contact
 * Admin."); an admin, and orders of the other types, are not held. null = not set (a new company): a schedule never
 * goes over what the order has pending.
 */
export async function scheduleLockQty(db: Tx, companyId: number): Promise<number | null> {
  const r = (await db.execute<{ q: string | null }>(sql`select (m.extra->>'saleLockQty') as q from companies c join companies m on m.id = coalesce(c.master_company_id, c.id) where c.id = ${companyId}`)).rows[0];
  if (r?.q === null || r?.q === undefined || r.q === '') return null;
  const n = Number(r.q);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Recompute OPEN / PARTIAL / COMPLETED for orders and schedules */
export async function refreshStatuses(db: Tx, voucherIds: number[]) {
  const ids = [...new Set(voucherIds.filter(Boolean))];
  if (!ids.length) return;
  const vs = await db.select().from(vouchers).where(inArray(vouchers.id, ids));
  for (const v of vs) {
    if (!ORDER_TYPES.includes(v.type as VoucherType)) continue;
    if (!['OPEN', 'PARTIAL', 'COMPLETED'].includes(v.status)) continue;
    const lines = await db.select().from(voucherLines).where(eq(voucherLines.voucherId, v.id));
    const cons = CONSUMERS[v.type as VoucherType]!;
    const used = await consumedQty(db, lines.map((l) => l.id), cons.types, cons.by);
    const upto = await autoCloseQty(db, v.companyId, v.type as VoucherType);
    let anyDone = false;
    let allDone = lines.length > 0;
    for (const l of lines) {
      const u = used.get(l.id) ?? 0;
      if (u > 0) anyDone = true;
      // the old "Sales / Purchase Soda Auto Close Qty": once something has gone against a line, a line with this many
      // kg or fewer left closes by itself; it opens again if what went against it is taken back
      const x = (l.extra ?? {}) as Record<string, unknown>;
      const left = l.qty - u;
      const auto = upto > 0 && u > 0 && left <= upto + 0.0005;
      if (auto && l.lineStatus !== 'CLOSED') {
        await db.update(voucherLines).set({ lineStatus: 'CLOSED', extra: { ...x, autoClosed: true, ...(x.st24 !== undefined ? { st24: 'CLOSE' } : {}) } }).where(eq(voucherLines.id, l.id));
        l.lineStatus = 'CLOSED';
      } else if (!auto && l.lineStatus === 'CLOSED' && x.autoClosed) {
        const { autoClosed: _a, ...rest } = x;
        await db.update(voucherLines).set({ lineStatus: null, extra: { ...rest, ...(x.st24 !== undefined ? { st24: 'PENDING' } : {}) } }).where(eq(voucherLines.id, l.id));
        l.lineStatus = null;
      }
      const closed = l.lineStatus === 'CLOSED' || u >= l.qty * 0.995 - 0.0005;
      if (!closed) allDone = false;
    }
    const status = allDone ? 'COMPLETED' : anyDone ? 'PARTIAL' : 'OPEN';
    if (status !== v.status) await db.update(vouchers).set({ status, updatedAt: new Date() }).where(eq(vouchers.id, v.id));
  }
}

/* ------------------------------------------------------------ main engine */
interface Prepared {
  header: Record<string, unknown>;
  lines: Record<string, unknown>[];
  touchedOrders: number[];
  allocations: { billId: number; amount: number; diffDays?: number | null }[];
  approvalReasons: string[];
}

/** a purchase bill of this supplier with this invoice number in the year (old CheckPtyInvNo), if there is one */
export async function purchaseByInvoice(ctx: Ctx, partyId: number, invNo: string, exceptId?: number) {
  const r = await ctx.db.execute<{ id: number; number: string }>(sql`
    select id, number from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = 'PURCHASE_BILL'
      and party_id = ${partyId} and upper(trim(ref_no)) = upper(trim(${invNo})) and status <> 'CANCELLED'
      ${exceptId ? sql`and id <> ${exceptId}` : sql``} order by id limit 1`);
  return r.rows[0] ? { id: Number(r.rows[0].id), number: String(r.rows[0].number) } : null;
}

/** the TDS % of a purchase book: its own (extra.tdsRate), else 0.1 % (194Q) when the old book cut TDS (Bok_IsTds) */
export function tdsRateOfBook(extra: unknown) {
  const x = (extra ?? {}) as Record<string, unknown>;
  if (x.tdsRate !== undefined && x.tdsRate !== null && x.tdsRate !== '') return Number(x.tdsRate) || 0;
  return ['1', 'true', 'True'].includes(String(x.Bok_IsTds ?? '')) ? 0.1 : 0;
}
/** the book a document is (to be) saved in: the one chosen, else the saved document's, else the default of the type */
async function bookOf(ctx: Ctx, type: VoucherType, bookId?: number | null, existingId?: number) {
  let id = bookId ?? null;
  if (!id && existingId) id = (await ctx.db.select({ b: vouchers.bookId }).from(vouchers).where(eq(vouchers.id, existingId)))[0]?.b ?? null;
  return id ? (await ctx.db.select().from(books).where(and(eq(books.id, id), usableBooks(ctx.companyId, ctx.mcId))))[0] : await defaultBook(ctx.db, ctx.companyId, type);
}
async function bookTdsRate(ctx: Ctx, type: VoucherType, bookId?: number | null, existingId?: number) {
  const book = await bookOf(ctx, type, bookId, existingId);
  return book ? tdsRateOfBook(book.extra) : 0;
}
/** an old book setting of type OTHERSETTING (BookSubMst) that is on — e.g. InsuranceCalOnUnitBase */
export function bookSetting(extra: unknown, name: string) {
  const os = (extra as Record<string, unknown> | null)?.otherSettings;
  return !!os && typeof os === 'object' && (os as Record<string, unknown>)[name] === true;
}

/** an old validation rule (ValidationMst) on for a form, as kept on the master company (extra.validationRules) */
export async function ruleOn(ctx: Ctx, id: number, form: string) {
  const r = (await ctx.db.execute<{ on: boolean | null }>(sql`
    select (extra->'validationRules'->${String(id)}->>'on')::boolean and (extra->'validationRules'->${String(id)}->'forms') ? ${form} as on
    from companies where id = ${ctx.mcId}`)).rows[0];
  return r?.on === true;
}

async function prepare(ctx: Ctx, def: TypeDef, input: DocIn, existingId?: number, hadLines?: Set<number>, prevAllocs?: Map<number, number>): Promise<Prepared> {
  const db = ctx.db;
  const [company] = await db.select().from(companies).where(eq(companies.id, ctx.companyId));

  // party
  const party = await getAccount(ctx, input.partyId, 'Party');
  if (def.party !== 'none' && def.lines !== 'journal' && !party) throw unprocessable('Select a party');
  if (party) {
    // a bank / cash entry with a blocked party is refused only with the old validation rule 214 ("All Transaction
    // Block ON Party Block?") on for its form, as the old FrmBankMst; every other document refuses it
    // (the credit / debit notes a receipt's Add/Less makes follow it: rule 214 on CRNT / DBNT)
    // a note entered in the old journal form (noteEntry) is refused, as there, only with rule 214 on DBNT / CRNT too
    const autoNote = (!!input.extra?.fromVoucherId || isNoteEntry(def, input)) && (def.type === 'CREDIT_NOTE' || def.type === 'DEBIT_NOTE');
    const bankForm = ({ RECEIPT: 'BANKREC', PAYMENT: 'BANKPAY', RECEIPT_RETURN: 'BANKRECRTN', PAYMENT_RETURN: 'BANKPAYRTN', ...(autoNote ? { CREDIT_NOTE: 'CRNT', DEBIT_NOTE: 'DBNT' } : {}) } as Record<string, string>)[def.type as string];
    if (party.status === 'BLOCKED' && (!bankForm || (await ruleOn(ctx, 214, bankForm)))) throw unprocessable(bankForm ? 'This Party is Block.\nPlease Un-Block this party for transaction.' : `${party.name} is blocked — unblock the account first`);
    // like the old software, a trading party may buy and sell; only books / tax / cash ledgers are refused
    // (the old journal form's first row may be any account: its list is every Party / BOOK account)
    if (def.party !== 'none' && !isNoteEntry(def, input) && ['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(party.kind)) throw unprocessable(`${party.name} is not a party account`);
  }
  // as the old purchase bill (CheckPtyInvNo): one supplier invoice number is billed once in a year
  if (def.type === 'PURCHASE_BILL' && party && input.refNo && input.refNo.trim()) {
    // checked when the number is typed, not on every save of an old bill that already shares it
    const was = existingId ? (await db.select({ r: vouchers.refNo, p: vouchers.partyId }).from(vouchers).where(eq(vouchers.id, existingId)))[0] : undefined;
    const same = was && was.p === party.id && String(was.r ?? '').trim().toUpperCase() === input.refNo.trim().toUpperCase();
    const dup = same ? null : await purchaseByInvoice(ctx, party.id, input.refNo, existingId);
    if (dup) throw conflict(`Party Invoice No Already Exists (${dup.number})`);
  }
  for (const [k, label] of [['deliveryPartyId', 'Delivery party'], ['agentId', 'Agent'], ['millId', 'Supplier (mill)'], ['bankAccountId', 'Bank account']] as const) {
    await getAccount(ctx, input[k], label);
  }
  // broker, sales person and collection person are people (persons), not ledger accounts
  for (const [k, label] of [['brokerId', 'Broker'], ['salesPersonId', 'Sales person'], ['collectionPersonId', 'Collection person']] as const) {
    const pid = input[k];
    if (!pid) continue;
    const [p] = await ctx.db.select({ id: persons.id }).from(persons).where(and(eq(persons.id, pid), eq(persons.companyId, ctx.mcId)));
    if (!p) throw unprocessable(`${label} not found`);
  }

  const stateCode = input.placeOfSupply || party?.stateCode || party?.gstin?.slice(0, 2) || company.stateCode;
  const interState = !!party && stateCode !== company.stateCode;

  // ---- lines
  const touchedOrders: number[] = [];
  let lines: Record<string, unknown>[] = [];
  const jf = isJournalForm(def, input);
  if (jf && isNoteEntry(def, input)) {
    // old ValidatePartyDebiteNoteNo: the party's voucher no is used once by the party in the year
    const pv = String(input.extra?.partyVchNo ?? '').trim();
    if (pv && input.partyId) {
      const dup = (await db.execute(sql`select 1 from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = ${def.type}
        and party_id = ${input.partyId} and upper(btrim(extra->>'partyVchNo')) = upper(${pv}) ${existingId ? sql`and id <> ${existingId}` : sql``} limit 1`)).rows[0];
      if (dup) throw conflict('Party Vch No Already Exists');
    }
    input = { ...input, lines: await noteEntryLines(ctx, def, input) };
  }
  if (jf) {
    // old journal form: each line is an account with debit or credit. With a second account (debit / credit
    // notes, most old journals) every line is posted against it, so the lines need not balance by themselves.
    const raw = input.lines.filter((l) => l.accountId && (Number(l.debit) || Number(l.credit)));
    if (!raw.length) throw unprocessable('Add at least one account line');
    const second = Number(input.extra?.secondAccountId) || null;
    if (second) await getAccount(ctx, second, 'Second account');
    for (const [i, l] of raw.entries()) {
      await getAccount(ctx, l.accountId, `Account on line ${i + 1}`);
      if (Number(l.debit) && Number(l.credit)) throw unprocessable(`Line ${i + 1}: enter either debit or credit`);
      if (l.itemId) {
        const [it] = await db.select({ id: items.id }).from(items).where(and(eq(items.id, l.itemId), eq(items.companyId, ctx.mcId)));
        if (!it) throw unprocessable(`Line ${i + 1}: item not found`);
      }
    }
    const dr = r2(sum(raw, (l) => Number(l.debit) || 0));
    const cr = r2(sum(raw, (l) => Number(l.credit) || 0));
    if (!second && dr !== cr) throw unprocessable(`Debit (${dr}) and credit (${cr}) must be equal, or choose the second account`);
    lines = raw.map((l, i) => ({ lineNo: i + 1, accountId: l.accountId, itemId: l.itemId ?? null, description: l.description ?? null, hsn: l.hsn ?? null,
      debit: r2(Number(l.debit) || 0), credit: r2(Number(l.credit) || 0), remark1: l.remark1 ?? null, remark2: l.remark2 ?? null, extra: l.extra && Object.keys(l.extra).length ? l.extra : null }));
  } else if (def.lines === 'item') {
    const raw = input.lines.filter((l) => l.itemId || l.accountId || l.description || l.qty || l.amount);
    if (!raw.length) throw unprocessable('Add at least one item');
    const itemIds = [...new Set(raw.map((l) => l.itemId).filter(Boolean))] as number[];
    const itemRows = itemIds.length ? await db.select().from(items).where(and(inArray(items.id, itemIds), eq(items.companyId, ctx.mcId))) : [];
    const itemMap = new Map(itemRows.map((i) => [i.id, i]));
    const srcIds = raw.map((l) => l.sourceLineId).filter(Boolean) as number[];
    const src = await loadSourceLines(db, ctx.companyId, srcIds);

    // pending checks per source line
    const bySource = new Map<number, number>();
    raw.forEach((l) => l.sourceLineId && bySource.set(l.sourceLineId, (bySource.get(l.sourceLineId) ?? 0) + (Number(l.qty) || 0)));
    if (src.size) {
      const groups = new Map<VoucherType, number[]>();
      for (const s of src.values()) groups.set(s.vType, [...(groups.get(s.vType) ?? []), s.id]);
      for (const [stype, ids] of groups) {
        if (!def.sources.includes(stype)) throw unprocessable(`${def.label} cannot be made against a ${TYPES[stype].label.toLowerCase()}`);
        // how much of each source line is already used by documents of this type
        const by = ['SALES_ORDER', 'PURCHASE_ORDER'].includes(stype) && def.type !== 'DISPATCH_SCHEDULE' ? 'order' : 'source';
        const used = await consumedQty(db, ids, [def.type], by, existingId);
        // lines the saved document already took (an old bill opened and saved again) were checked when they were made
        const had = hadLines ?? new Set<number>();
        // as the old purchase bill: any pending purchase order may be billed (the list shows every party's), and a
        // purchase may go over the order quantity; a sale bill takes challans of the party or of its party group
        const anyParty = def.type === 'PURCHASE_BILL' && stype === 'PURCHASE_ORDER';
        const groupOf = async (id: number | null) => (id ? (await db.select({ g: accounts.partyGroupId }).from(accounts).where(eq(accounts.id, id)))[0]?.g ?? null : null);
        const myGroup = party ? party.partyGroupId ?? null : null;
        const lockQty = def.type === 'DISPATCH_SCHEDULE' && stype === 'SALES_ORDER' ? await scheduleLockQty(db, ctx.companyId) : null;
        const perOrder = new Map<number, { want: number; left: number; number: string; yarn: boolean }>();
        for (const id of ids) {
          const s = src.get(id)!;
          if (had.has(id)) continue;
          if (['SALES_ORDER', 'PURCHASE_ORDER', 'DISPATCH_SCHEDULE'].includes(stype) && !['OPEN', 'PARTIAL'].includes(s.vStatus)) {
            throw unprocessable(`${s.vNumber} is ${s.vStatus.toLowerCase().replace('_', ' ')} — it cannot be used`);
          }
          if (!anyParty && party && s.vPartyId && s.vPartyId !== party.id && !(myGroup && (await groupOf(s.vPartyId)) === myGroup)) throw unprocessable(`${s.vNumber} belongs to another party`);
          if (s.lineStatus === 'CLOSED') throw unprocessable(`A line of ${s.vNumber} is closed`);
          if (anyParty) continue;
          // as the old sale return: any line of the party's sale bills, its full weight or more (no check in the old save)
          if (def.type === 'SALE_RETURN') continue;
          // as the old purchase return: a purchase line goes back once (PurS_PurRtn_Code), up to the weight it was bought at
          if (def.type === 'PURCHASE_RETURN') {
            if ((used.get(id) ?? 0) > 0.0005 || (await returnedInOld(db, id, existingId))) throw unprocessable(`A line of ${s.vNumber} is already returned`, { sourceLineId: id });
            const want = bySource.get(id) ?? 0;
            if (want > s.qty + 0.0005) throw unprocessable(`Weight ${want} is more than the ${s.qty} bought on ${s.vNumber}`, { sourceLineId: id, pending: s.qty });
            continue;
          }
          const want = bySource.get(id) ?? 0;
          const left = r3(s.qty - (used.get(id) ?? 0));
          // a schedule against an order under the old Sales Lock Qty: checked per order below
          if (def.type === 'DISPATCH_SCHEDULE' && stype === 'SALES_ORDER' && lockQty !== null) {
            const o = perOrder.get(s.voucherId) ?? { want: 0, left: 0, number: s.vNumber, yarn: (s.vOrderType ?? 'Yarn') === 'Yarn' };
            o.want += want; o.left += Math.max(0, left);
            perOrder.set(s.voucherId, o);
            continue;
          }
          const allowed = ['SALE_RETURN', 'PURCHASE_RETURN', 'DISPATCH_SCHEDULE'].includes(def.type) ? left + 0.0005 : left * (1 + TOLERANCE) + 0.0005;
          if (want > allowed) {
            throw unprocessable(`Quantity ${want} is more than pending ${Math.max(0, left)} on ${s.vNumber}`, { sourceLineId: id, pending: left });
          }
        }
        if (lockQty !== null && ctx.role !== 'ADMIN') {
          for (const o of perOrder.values()) {
            if (o.yarn && o.want > r3(o.left) + lockQty + 0.0005) {
              throw unprocessable(`Order Quantity More then Schedule Quantity.\r\nYour Schedule Is Lock. Please Contact Admin. (${o.number}: pending ${r3(o.left)}, schedule ${r3(o.want)}, lock ${lockQty} kg)`, { pending: r3(o.left) });
            }
          }
        }
      }
    }

    if (def.type === 'DISPATCH_SCHEDULE') {
      // as the old schedule: a rate on every line, and the purchase stock it takes must still be there
      const z0 = raw.findIndex((l) => !(Number(l.rate) > 0));
      if (z0 >= 0) throw unprocessable('Rate Is Zero Please Enter Proper Rate.');
      await schedule.checkScheduleStock(ctx, raw, input.date, existingId);
    }
    lines = raw.map((l, i) => {
      const it = l.itemId ? itemMap.get(l.itemId) : undefined;
      if (l.itemId && !it) throw unprocessable(`Item on line ${i + 1} not found`);
      if (!it && !l.accountId && !l.description) throw unprocessable(`Line ${i + 1}: choose an item`);
      if (def.stock !== 0 && !it) throw unprocessable(`Line ${i + 1}: stock documents need a yarn item`);
      if (!(Number(l.qty) > 0) && !(Number(l.amount) > 0)) throw unprocessable(`Line ${i + 1}: enter a quantity`);
      const s = l.sourceLineId ? src.get(l.sourceLineId) : undefined;
      let orderLineId: number | null = null;
      if (s) {
        orderLineId = ['SALES_ORDER', 'PURCHASE_ORDER'].includes(s.vType) ? s.id : s.orderLineId;
        touchedOrders.push(s.voucherId);
      }
      return {
        lineNo: i + 1,
        itemId: it?.id ?? null,
        accountId: l.accountId ?? null,
        description: l.description ?? it?.name ?? null,
        brand: l.brand ?? null,
        lotNo: l.lotNo ?? null,
        grade: l.grade ?? null,
        hsn: l.hsn || it?.hsn || null,
        unit: l.unit || it?.unit || 'KG',
        godownId: l.godownId ?? input.godownId ?? null,
        pcs: Number(l.pcs) || 0,
        cops: Number(l.cops) || 0,
        qty: r3(Number(l.qty) || 0),
        weight: l.weight === undefined || l.weight === null ? null : r3(Number(l.weight) || 0),
        rate: Number(l.rate) || 0,
        discPct: Number(l.discPct) || 0,
        discAmount: Number(l.discAmount) || 0,
        freightPct: Number(l.freightPct) || 0,
        freightAmount: Number(l.freightAmount) || 0,
        insurancePct: Number(l.insurancePct) || 0,
        insuranceAmount: Number(l.insuranceAmount) || 0,
        gstRate: l.gstRate ?? it?.gstRate ?? (def.posting === 'note' ? 0 : 5),
        amount: Number(l.amount) || 0,
        remark1: l.remark1 ?? null,
        remark2: l.remark2 ?? null,
        challanNo: l.challanNo ?? null,
        challanDate: l.challanDate ?? null,
        purchaseRef: l.purchaseRef ?? null,
        purchaseInvNo: l.purchaseInvNo ?? null,
        lrNo: l.lrNo ?? null,
        extra: mergeExtra(null, l.extra),
        sourceLineId: l.sourceLineId ?? null,
        stockLineId: def.type === 'DISPATCH_SCHEDULE' ? l.stockLineId ?? null : null,
        orderLineId
      };
    });
    touchedOrders.push(...(await orderVouchersOf(db, lines.map((l) => l.orderLineId as number | null))));
  } else if (def.lines === 'journal') {
    const raw = input.lines.filter((l) => l.accountId && (Number(l.debit) || Number(l.credit)));
    if (raw.length < 2) throw unprocessable('A voucher needs at least one debit and one credit line');
    for (const [i, l] of raw.entries()) {
      await getAccount(ctx, l.accountId, `Account on line ${i + 1}`);
      if (Number(l.debit) && Number(l.credit)) throw unprocessable(`Line ${i + 1}: enter either debit or credit`);
    }
    const dr = r2(sum(raw, (l) => Number(l.debit) || 0));
    const cr = r2(sum(raw, (l) => Number(l.credit) || 0));
    if (dr !== cr) throw unprocessable(`Debit (${dr}) and credit (${cr}) must be equal`);
    lines = raw.map((l, i) => ({ lineNo: i + 1, accountId: l.accountId, description: l.description ?? null, debit: r2(Number(l.debit) || 0), credit: r2(Number(l.credit) || 0), remark1: l.remark1 ?? null }));
  }

  // ---- totals
  // TDS on a purchase: as the old software, a party marked for TDS (Map_PIsTdsReq) is cut at its own rate, else at
  // the rate of the book's TDS section (Bok_IsTds / Bok_TdsSection — 194Q, 0.1 %)
  let tdsRate = 0;
  // … and on a general purchase (old OpenTdsDetails for 'PUR' and 'GENPUR': the T.D.S. of the party's entries)
  if (def.type === 'PURCHASE_BILL' || def.type === 'GENERAL_PURCHASE') {
    if (input.tdsRate !== undefined && input.tdsRate !== null) tdsRate = Number(input.tdsRate) || 0;
    else if (party?.tdsApplicable) tdsRate = Number(party.tdsRate) || (await bookTdsRate(ctx, def.type, input.bookId, existingId));
  }
  const isTcs = input.isTcs ?? (def.posting === 'sale' ? !!party?.tcsApplicable : false);
  const tcsRate = isTcs ? Number(input.tcsRate ?? party?.tcsRate ?? 0.1) || 0 : 0;
  let totals: Record<string, number> = {};
  if (jf) {
    // like the old software the note / journal amount is the amount entered (JV_Amt); it is not a bill of its own
    const amt = r2(Number(input.amount) || Math.max(sum(lines, (l) => Number(l.debit) || 0), sum(lines, (l) => Number(l.credit) || 0)));
    // a debit note of a customer is a bill of its own (old SaleBillRecAmt lists the DBNT): its amount is the bill amount — but not the notes a receipt's Add/Less makes, nor a note
    // that adjusts bills itself
    // … nor the posting of an Auto DebitNote (Interest): its bill is the interest note made with it (extra.autoNote)
    const billNote = def.posting === 'note' && !!party && !input.extra?.fromVoucherId && input.extra?.autoNote !== 'Yes' && !input.allocations?.length && def.type === 'DEBIT_NOTE' && isBill(def.type, party.kind, 'receivable');
    totals = { amount: amt, netAmount: billNote ? amt : 0 };
  } else if (def.lines === 'item') {
    // rates that already include GST (extra.rateInclTax = '1'): kept from the saved document unless the screen says otherwise
    let inclTax = input.extra && 'rateInclTax' in input.extra ? input.extra.rateInclTax === '1' : undefined;
    if (inclTax === undefined && existingId) {
      const [o] = await ctx.db.select({ extra: vouchers.extra }).from(vouchers).where(eq(vouchers.id, existingId));
      inclTax = (o?.extra as Record<string, unknown> | null)?.rateInclTax === '1';
    }
    // insurance in Rs a unit (old book setting InsuranceCalOnUnitBase — YARN PURCHASE A/C NEW: 0.05 a kg)
    const insuranceOnUnit = lines.some((l) => Number((l as { insurancePct?: number }).insurancePct))
      ? bookSetting((await bookOf(ctx, def.type, input.bookId, existingId))?.extra, 'InsuranceCalOnUnitBase')
      : false;
    const c = calcDocument(lines as never[], { interState, tax: def.tax, isTcs, tcsRate, tdsRate, addLess: input.addLess ?? 0, discounts: input.discounts, rateIncludesTax: !!inclTax, insuranceOnUnit });
    lines = c.lines as never;
    totals = c.totals as never;
  } else if (def.lines === 'journal') {
    const amt = r2(sum(lines, (l) => Number(l.debit) || 0));
    totals = { netAmount: amt };
  } else {
    const amt = r2(Number(input.amount) || 0);
    if (!(amt > 0)) throw unprocessable('Enter an amount');
    if (!input.bankAccountId) throw unprocessable('Select the bank / cash account');
    totals = { netAmount: amt };
  }

  // ---- allocations (receipts / payments) & automatic ones (returns)
  let allocations: { billId: number; amount: number; diffDays?: number | null }[] = [];
  if (def.type === 'RECEIPT' || def.type === 'PAYMENT') {
    const side = def.type === 'RECEIPT' ? 'receivable' : 'payable';
    const kinds = BILL_TYPES[side];
    let req: { billId: number; amount: number; diffDays?: number | null }[] = input.allocations ?? [];
    if (req.some((x) => !(x.amount > 0))) throw unprocessable('Adjusted amount must be more than 0');
    if (input.autoAdjust && !req.length && party) {
      const open = await openBills(ctx, party.id, side, existingId);
      let left = totals.netAmount;
      req = [];
      for (const b of open) {
        if (left <= 0) break;
        const a = r2(Math.min(left, b.pending));
        req.push({ billId: b.id, amount: a });
        left = r2(left - a);
      }
    }
    if (req.length) {
      const bills = await db.select().from(vouchers).where(and(inArray(vouchers.id, req.map((a) => a.billId)), eq(vouchers.companyId, ctx.companyId)));
      const pend = await billPending(ctx, bills.map((b) => b.id), existingId);
      // what this voucher had adjusted on each bill: saved again unchanged it stays as it was (an old entry may be on
      // a bill the old software kept its own way, e.g. a debit note journal)
      const before = prevAllocs ?? new Map<number, number>();
      for (const a of req) {
        const b = bills.find((x) => x.id === a.billId);
        if (b && before.has(b.id) && a.amount <= (before.get(b.id) ?? 0) + 0.005 && (b.partyId === party?.id)) continue;
        if (!b || !kinds.includes(b.type as VoucherType) || !isBill(b.type, party?.kind, side)) throw unprocessable(`Bill ${a.billId} cannot be adjusted here`);
        if (party && b.partyId !== party.id) throw unprocessable(`Bill ${b.number} belongs to another party`);
        // more than is pending only by what the Add/Less opens again on that bill (old: a D note on a receipt)
        const reopen = sum((input.deductions ?? []).filter((d) => d.billId === b.id && d.notOnAccount !== false && d.dc === (def.type === 'RECEIPT' ? 'D' : 'C')), (d) => d.amount);
        if (a.amount > (pend.get(b.id) ?? 0) + reopen + 0.005) throw unprocessable(`Adjustment on ${b.number} is more than its pending ₹${pend.get(b.id)}`);
      }
      if (sum(req, (a) => a.amount) > totals.netAmount + 0.005) throw unprocessable('Adjusted amount is more than the voucher amount');
      allocations = req.map((a) => ({ billId: a.billId, amount: r2(a.amount), ...(a.diffDays != null ? { diffDays: a.diffDays } : {}) }));
    }
  }

  // a returned (bounced) receipt / payment opens again the bills it had settled: those settlements are
  // reversed with negative adjustments, never more than is settled on the bill today
  if ((def.type === 'RECEIPT_RETURN' || def.type === 'PAYMENT_RETURN') && input.allocations?.length) {
    const req = input.allocations;
    if (req.some((x) => !(x.amount > 0))) throw unprocessable('Amount must be more than 0');
    const bills = await db.select().from(vouchers).where(and(inArray(vouchers.id, req.map((a) => a.billId)), eq(vouchers.companyId, ctx.companyId)));
    const pend = await billPending(ctx, bills.map((b) => b.id), existingId);
    for (const a of req) {
      const b = bills.find((x) => x.id === a.billId);
      if (!b) throw unprocessable(`Bill ${a.billId} not found`);
      if (party && b.partyId !== party.id) throw unprocessable(`Bill ${b.number} belongs to another party`);
      const settled = r2(Number(b.netAmount) - (pend.get(b.id) ?? Number(b.netAmount)));
      if (a.amount > settled + 0.005) throw unprocessable(`Only ₹${settled} of ${b.number} is settled, so only that much can be opened again`);
    }
    if (sum(req, (a) => a.amount) > totals.netAmount + 0.005) throw unprocessable('Re-opened amount is more than the voucher amount');
    allocations = req.map((a) => ({ billId: a.billId, amount: -r2(a.amount) }));
  }

  // ---- approval rules: as the old order forms, a new sales / purchase order waits on HOLD (Sal_ApproveQuatation 0) until
  // it is approved in Sales / Purchase Order Apporval, unless its book approves on save (Bok_OrdAutoApproveReq)
  const approvalReasons: string[] = [];
  if ((def.type === 'SALES_ORDER' || def.type === 'PURCHASE_ORDER') && !existingId) {
    const bk = input.bookId ? (await db.select({ extra: books.extra }).from(books).where(eq(books.id, input.bookId)))[0] : await defaultBook(db, ctx.companyId, def.type);
    const auto = ['1', 'true', 'True'].includes(String(((bk?.extra ?? {}) as Record<string, unknown>).Bok_OrdAutoApproveReq ?? ''));
    if (!auto) approvalReasons.push(def.type === 'SALES_ORDER' ? 'Waiting for Sales Order Apporval' : 'Waiting for Purchase Order Apporval');
  }

  const creditDays = input.creditDays ?? party?.creditDays ?? 0;
  const header: Record<string, unknown> = {
    bookId: input.bookId ?? null,
    date: input.date,
    partyId: party?.id ?? null,
    deliveryPartyId: input.deliveryPartyId ?? null,
    brokerId: input.brokerId ?? party?.brokerId ?? null,
    agentId: input.agentId ?? null,
    orderMode: input.orderMode ?? null,
    brokerageRate: input.brokerageRate ?? party?.brokerageRate ?? 0,
    brokerageType: input.brokerageType ?? party?.brokerageType ?? 'PER_KG',
    millId: input.millId ?? null,
    salesPersonId: input.salesPersonId ?? party?.salesPersonId ?? null,
    costCenterId: input.costCenterId ?? null,
    godownId: input.godownId ?? null,
    toGodownId: input.toGodownId ?? null,
    bankAccountId: input.bankAccountId ?? null,
    collectionPerson: input.collectionPerson ?? null,
    collectionPersonId: input.collectionPersonId ?? (def.type === 'RECEIPT' ? party?.collectionPersonId ?? null : null),
    sourceId: input.sourceId ?? (touchedOrders[0] ?? null),
    refNo: input.refNo ?? null,
    refDate: input.refDate ?? null,
    refName: input.refName ?? null,
    doNo: input.doNo ?? null,
    opportunityNo: input.opportunityNo ?? null,
    extra: jf ? { ...(input.extra ?? {}), jvFormat: '1' } : mergeExtra(null, input.extra),
    reason: input.reason ?? null,
    creditDays,
    dueDate: input.dueDate ?? (def.bill || def.posting === 'note' || def.type === 'SALES_ORDER' ? addDays(input.date, creditDays) : null),
    expDeliveryDate: input.expDeliveryDate ?? null,
    processType: input.processType ?? null,
    orderType: input.orderType ?? null,
    priority: input.priority ?? 'NORMAL',
    terms: input.terms ?? null,
    transporterId: input.transporterId ?? (party?.transporterId || null),
    vehicleNo: input.vehicleNo ?? null,
    lrNo: input.lrNo ?? null,
    lrDate: input.lrDate ?? null,
    parcels: input.parcels ?? null,
    driverName: input.driverName ?? null,
    deliveryAddress: input.deliveryAddress ?? null,
    distanceKm: input.distanceKm ?? null,
    interState,
    placeOfSupply: party ? stateCode : null,
    reverseCharge: input.reverseCharge ?? false,
    isTcs,
    tcsRate,
    tdsRate,
    currency: input.currency ?? 'INR',
    exchangeRate: input.exchangeRate ?? 1,
    discounts: input.discounts ?? [],
    mode: input.mode ?? null,
    instrumentNo: input.instrumentNo ?? null,
    instrumentDate: input.instrumentDate ?? null,
    amount: def.lines === 'none' ? totals.netAmount : 0,
    remark: input.remark ?? null,
    narration: input.narration ?? null,
    ...totals
  };
  if (def.ewb) {
    header.ewbStatus = (totals.netAmount ?? 0) >= company.ewbThreshold ? 'PENDING' : 'NOT_REQUIRED';
    if (input.ewbNo) Object.assign(header, { ewbNo: input.ewbNo, ewbStatus: 'GENERATED' });
  }

  // old journal form: "Adjustment details" — the bills this entry settles
  if (jf && input.allocations?.length) {
    const before = new Map<number, number>();
    if (existingId) for (const a of await db.select().from(billAllocations).where(eq(billAllocations.voucherId, existingId))) before.set(a.billId, (before.get(a.billId) ?? 0) + Number(a.amount));
    const pend = await billPending(ctx, input.allocations.map((a) => a.billId), existingId);
    for (const a of input.allocations) {
      const [b] = await db.select({ id: vouchers.id, number: vouchers.number }).from(vouchers).where(and(eq(vouchers.id, a.billId), eq(vouchers.companyId, ctx.companyId)));
      if (!b) throw unprocessable('Adjusted bill not found');
      // (a negative one — a debit note on a sale bill, a credit note on a purchase bill — opens the bill again)
      // an adjustment saved earlier stays as it was; a new or bigger one must fit what is still pending
      if (a.amount > (before.get(a.billId) ?? 0) + 0.005 && a.amount > (pend.get(a.billId) ?? 0) + 0.005) throw unprocessable(`${b.number}: only ₹${pend.get(a.billId) ?? 0} is pending`);
    }
    allocations = input.allocations.map((a) => ({ billId: a.billId, amount: r2(a.amount) }));
  }

  // a note made against a bill: a credit note to a customer / debit note to a supplier settles it
  if (!jf && def.posting === 'note' && input.sourceId && party) {
    const [b] = await db.select().from(vouchers).where(and(eq(vouchers.id, input.sourceId), eq(vouchers.companyId, ctx.companyId)));
    if (!b || b.partyId !== party.id) throw unprocessable('The bill does not belong to this party');
    const settles = (def.type === 'CREDIT_NOTE' && isBill(b.type, party.kind, 'receivable')) || (def.type === 'DEBIT_NOTE' && isBill(b.type, party.kind, 'payable'));
    if (settles) {
      const pend = (await billPending(ctx, [b.id], existingId)).get(b.id) ?? 0;
      const a = r2(Math.min(pend, totals.netAmount ?? 0));
      if (a > 0) allocations = [{ billId: b.id, amount: a }];
    }
  }

  // automatic allocation of a return against its bill
  if ((def.type === 'SALE_RETURN' || def.type === 'PURCHASE_RETURN') && touchedOrders.length) {
    const billId = touchedOrders[0];
    const pend = (await billPending(ctx, [billId], existingId)).get(billId) ?? 0;
    const a = r2(Math.min(pend, totals.netAmount ?? 0));
    if (a > 0) allocations = [{ billId, amount: a }];
  }

  return { header, lines, touchedOrders, allocations, approvalReasons };
}

/** open bills of a party, oldest first */
export async function openBills(ctx: Ctx, partyId: number, side: 'receivable' | 'payable', excludeVoucherId?: number, opts: { settled?: boolean; asOn?: string } = {}) {
  const res = await ctx.db.execute(sql`
    select v.id, v.number, v.date, v.due_date as "dueDate", v.net_amount as net, v.tds_amount as tds, v.type,
      v.total_qty as qty, v.credit_days as "creditDays", br.name as "brokerName", bk.name as "bookName", cp.name as "collectionPersonName",
      v.extra->>'avgRate' as "avgRate", (select l.brand from voucher_lines l where l.voucher_id = v.id order by l.line_no limit 1) as brand,
      -- the bill's sales person (else its party's) and its first line's item and HSN (old GetSalesPersonFromBillCode / GetItemCodeFromBillCode)
      coalesce(v.sales_person_id, p.sales_person_id) as "salesPersonId",
      (select l.item_id from voucher_lines l where l.voucher_id = v.id order by l.line_no limit 1) as "itemId",
      (select l.hsn from voucher_lines l where l.voucher_id = v.id order by l.line_no limit 1) as "itemHsn",
      v.discount_amount as disc, v.freight_amount as freight, v.taxable_amount as taxable, (v.cgst_amount + v.sgst_amount + v.igst_amount) as tax,
      v.cgst_amount as cgst, v.sgst_amount as sgst, v.igst_amount as igst,
      v.status = 'LOCKED' as locked,
      -- what journals / notes have settled on it (old JVAmt)
      (select coalesce(sum(a.amount), 0) from bill_allocations a where a.bill_id = v.id and a.kind = 'JOURNAL' and a.ledger_period = ${ctx.period}
         ${excludeVoucherId ? sql`and a.voucher_id not in (select n.id from vouchers n where (n.extra->>'fromVoucherId') = ${String(excludeVoucherId)})` : sql``}) as jv
    from vouchers v join accounts p on p.id = v.party_id
      left join persons br on br.id = coalesce(v.broker_id, p.broker_id) left join books bk on bk.id = v.book_id
      left join persons cp on cp.id = coalesce(v.collection_person_id, p.collection_person_id)
    where v.company_id = ${ctx.companyId} and v.party_id = ${partyId} and ${sql.raw(BILL_SQL[side])} and ${billInPeriod(ctx)} and v.status <> 'CANCELLED'
      ${opts.asOn ? sql`and v.date <= ${opts.asOn}` : sql``}
    order by v.date, v.id`);
  const rows = res.rows.map((r: Record<string, unknown>) => ({ id: Number(r.id), number: r.number as string, date: r.date as string, dueDate: r.dueDate as string | null, net: Number(r.net), tds: Number(r.tds), type: r.type as string,
    qty: Number(r.qty) || 0, creditDays: Number(r.creditDays) || 0, brokerName: (r.brokerName as string) ?? null, bookName: (r.bookName as string) ?? null,
    collectionPersonName: (r.collectionPersonName as string) ?? null, avgRate: r.avgRate ? Number(r.avgRate) : null, brand: (r.brand as string) ?? null,
    disc: Number(r.disc) || 0, freight: Number(r.freight) || 0, taxable: Number(r.taxable) || 0, tax: Number(r.tax) || 0, locked: r.locked === true, jv: Number(r.jv) || 0,
    cgst: Number(r.cgst) || 0, sgst: Number(r.sgst) || 0, igst: Number(r.igst) || 0,
    salesPersonId: r.salesPersonId == null ? null : Number(r.salesPersonId), itemId: r.itemId == null ? null : Number(r.itemId), itemHsn: (r.itemHsn as string) ?? null,
    // old GSTPER: Round(tax ÷ taxable × 100, 0)
    gstPer: Number(r.taxable) > 0 && Number(r.tax) > 0 ? Math.round((Number(r.tax) / Number(r.taxable)) * 100) : 0 }));
  const pend = await billPending(ctx, rows.map((r) => r.id), excludeVoucherId);
  const all = rows.map((r) => ({ ...r, pending: pend.get(r.id) ?? 0, settled: r2(r.net - (pend.get(r.id) ?? 0)) }));
  // for a returned cheque: the bills that have something settled on them, latest first
  if (opts.settled) return all.filter((r) => r.settled > 0.005).reverse().slice(0, 500);
  return all.filter((r) => r.pending > 0.005);
}

/** old Search Bill No (FindPartyFromBillNo): the party of an open bill by its number — a sale bill for a receipt
 *  (SaleBillRecAmt), a purchase bill for a payment (PurchaseBillPayAmt) */
export async function findBillParty(ctx: Ctx, number: string, side: 'receivable' | 'payable') {
  const no = number.trim(); if (!no) return null;
  const res = await ctx.db.execute(sql`
    select v.id, v.number, v.party_id as "partyId" from vouchers v join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and upper(v.number) = upper(${no}) and ${sql.raw(BILL_SQL[side])} and v.status <> 'CANCELLED' and v.party_id is not null
    order by v.date desc, v.id desc limit 1`);
  const r = res.rows[0] as Record<string, unknown> | undefined;
  return r ? { id: Number(r.id), number: r.number as string, partyId: Number(r.partyId) } : null;
}

/** old UpdateCheueNo with form setting 27 ("Voucher Date Wise Check No Require?") on and 93 / 194 off: the cheque
 *  no of the bank's latest cheque payment (Order By Rec_VchDt Desc, RecS_Chkno Desc — the cheque no compared as
 *  text) with its digits (DBO.GetNumeric) + 1. The old query looks at the bank account alone, in every company. */
export async function nextChequeNo(ctx: Ctx, bankAccountId: number) {
  const res = await ctx.db.execute<{ no: string }>(sql`
    select regexp_replace(instrument_no, '[^0-9]', '', 'g') as no from vouchers
    where type = 'PAYMENT' and bank_account_id = ${bankAccountId} and mode = 'CHEQUE' and coalesce(instrument_no, '') <> ''
    order by date desc, instrument_no collate "C" desc limit 1`);
  const no = res.rows[0]?.no;
  if (!no) return { chequeNo: '' };
  return { chequeNo: String(BigInt(no) + 1n) };
}

/** old GenerateSlipNo (book number type 1, slip no not reset): the highest slip no of this bank account in this book,
 *  year and company (prefix / postfix of the slip taken off) + 1 */
export async function nextSlipNo(ctx: Ctx, def: TypeDef, bookId: number | null, bankAccountId: number) {
  if (!bankAccountId) return { slipNo: '' };
  const res = await ctx.db.execute<{ m: string | null }>(sql`
    select max(nullif(regexp_replace(extra->>'slipNo', '[^0-9]', '', 'g'), '')::bigint) as m from vouchers
    where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = ${def.type} and bank_account_id = ${bankAccountId}
      ${bookId ? sql`and book_id = ${bookId}` : sql``} and coalesce(extra->>'slipNo', '') ~ '[0-9]'`);
  const m = res.rows[0]?.m;
  return { slipNo: String((m ? BigInt(m) : 0n) + 1n) };
}

/* ----------------------------------------------------------- posting */
async function post(ctx: Ctx, def: TypeDef, v: typeof vouchers.$inferSelect, lines: (typeof voucherLines.$inferSelect)[]) {
  const db = ctx.db;
  // ledgers are shared by the master company and its companies (like every other account)
  const S = (code: string) => sysAccount(db, ctx.mcId, code);
  const entries: { accountId: number; debit: number; credit: number; narration?: string }[] = [];
  const dr = (accountId: number, amt: number, narration?: string) => amt && entries.push({ accountId, debit: amt > 0 ? r2(amt) : 0, credit: amt < 0 ? r2(-amt) : 0, narration });
  const cr = (accountId: number, amt: number, narration?: string) => dr(accountId, -amt, narration);
  const book = v.bookId ? (await db.select().from(books).where(eq(books.id, v.bookId)))[0] : null;
  const narr = `${def.label} ${v.number}`;

  if (def.posting === 'sale' || def.posting === 'saleReturn' || def.posting === 'purchase' || def.posting === 'purchaseReturn') {
    const sign = def.posting === 'sale' || def.posting === 'purchaseReturn' ? 1 : -1; // +1 = party debited
    const isSale = def.posting === 'sale' || def.posting === 'saleReturn';
    const fallback = { sale: SYS.SALES, saleReturn: SYS.SALES_RETURN, purchase: SYS.PURCHASE, purchaseReturn: SYS.PURCHASE_RETURN }[def.posting];
    const main = book?.postingAccountId ?? (await S(def.type === 'GENERAL_SALE' || def.type === 'GENERAL_SALE_RETURN' ? SYS.GENERAL_SALES : def.type === 'GENERAL_PURCHASE' || def.type === 'GENERAL_PURCHASE_RETURN' ? SYS.GENERAL_PURCHASE : fallback));
    // party
    dr(v.partyId!, sign * v.netAmount, narr);
    // revenue / cost — per line ledger when given (general sale / purchase), else book ledger
    const byAcc = new Map<number, number>();
    for (const l of lines) byAcc.set(l.accountId ?? main, (byAcc.get(l.accountId ?? main) ?? 0) + l.taxableAmount);
    const lineTaxable = sum([...byAcc.values()], (x) => x);
    const headerDisc = r2(lineTaxable - v.taxableAmount);
    if (headerDisc) byAcc.set(main, (byAcc.get(main) ?? 0) - headerDisc);
    for (const [acc, amt] of byAcc) cr(acc, sign * amt, narr);
    // taxes
    const [c, s, i] = isSale ? [SYS.CGST_OUT, SYS.SGST_OUT, SYS.IGST_OUT] : [SYS.CGST_IN, SYS.SGST_IN, SYS.IGST_IN];
    if (v.cgstAmount) cr(await S(c), sign * v.cgstAmount);
    if (v.sgstAmount) cr(await S(s), sign * v.sgstAmount);
    if (v.igstAmount) cr(await S(i), sign * v.igstAmount);
    if (v.tcsAmount) cr(await S(isSale ? SYS.TCS_PAYABLE : SYS.TCS_RECEIVABLE), sign * v.tcsAmount);
    if (v.addLess) cr(await S(SYS.OTHER_CHARGES), sign * v.addLess);
    // the old software kept the round off in the book's own sales / purchase ledger (no separate ledger)
    if (v.roundOff) cr(book?.postingAccountId ?? (await S(SYS.ROUND_OFF)), sign * v.roundOff);
    // TDS deducted on purchase (194Q): party Dr, TDS payable Cr
    if (v.tdsAmount) {
      dr(v.partyId!, v.tdsAmount, `TDS on ${v.number}`);
      // a general purchase posts it to its T.D.S. account (old Pur_TDSAccount — the party's last), else TDS payable
      const vx = (v.extra ?? {}) as Record<string, string>;
      let tdsAcc = def.type === 'GENERAL_PURCHASE' ? Number(vx.tdsAccountId) || null : null;
      // an entry from the old software names its T.D.S. account (old Pur_TDSAccount, kept by name)
      if (def.type === 'GENERAL_PURCHASE' && !tdsAcc && vx.tdsAccount) {
        tdsAcc = (await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.companyId, ctx.mcId), eq(accounts.name, String(vx.tdsAccount)))))[0]?.id ?? null;
      }
      cr(tdsAcc ?? (await S(SYS.TDS_PAYABLE)), v.tdsAmount, `TDS on ${v.number}`);
    }
  } else if (v.extra && (v.extra as Record<string, string>).jvFormat === '1') {
    // old journal form, posted as the old software did: with a second account every line goes to its account on the
    // opposite side and to the second account on its own side (the TDS line's other side is the party);
    // without one the lines are posted as they are. A provisional debit note is not posted.
    const x = v.extra as Record<string, string>;
    if (x.provisional !== 'Yes') {
      const second = Number(x.secondAccountId) || null;
      const tdsAcc = Number(x.tdsAccountId) || null;
      for (const l of lines) {
        const amt = r2((Number(l.debit) || 0) - (Number(l.credit) || 0));
        if (!amt) continue;
        if (!second) { dr(l.accountId!, amt, l.description ?? narr); continue; }
        const other = tdsAcc && l.accountId === tdsAcc && v.partyId ? v.partyId : second;
        dr(l.accountId!, -amt, l.description ?? narr);
        dr(other, amt, l.description ?? narr);
      }
    }
  } else if (def.posting === 'note') {
    // DN debits the party, CN credits it; customer side uses output GST, supplier side input GST
    const party = (await db.select().from(accounts).where(eq(accounts.id, v.partyId!)))[0];
    const supplierSide = party?.kind === 'SUPPLIER';
    const sign = def.type === 'DEBIT_NOTE' ? 1 : -1;
    const fallback = def.type === 'DEBIT_NOTE' ? (supplierSide ? SYS.DISCOUNT_RECEIVED : SYS.INTEREST_RECEIVED) : supplierSide ? SYS.INTEREST_PAID : SYS.DISCOUNT_ALLOWED;
    const main = book?.postingAccountId ?? (await S(fallback));
    dr(v.partyId!, sign * v.netAmount, narr);
    const byAcc = new Map<number, number>();
    for (const l of lines) byAcc.set(l.accountId ?? main, (byAcc.get(l.accountId ?? main) ?? 0) + l.taxableAmount);
    for (const [acc, amt] of byAcc) cr(acc, sign * amt, narr);
    const [c, s, i] = supplierSide ? [SYS.CGST_IN, SYS.SGST_IN, SYS.IGST_IN] : [SYS.CGST_OUT, SYS.SGST_OUT, SYS.IGST_OUT];
    if (v.cgstAmount) cr(await S(c), sign * v.cgstAmount);
    if (v.sgstAmount) cr(await S(s), sign * v.sgstAmount);
    if (v.igstAmount) cr(await S(i), sign * v.igstAmount);
    if (v.addLess) cr(await S(SYS.OTHER_CHARGES), sign * v.addLess);
    if (v.roundOff) cr(await S(SYS.ROUND_OFF), sign * v.roundOff);
  } else if (def.posting === 'receipt') {
    dr(v.bankAccountId!, v.amount, narr);
    cr(v.partyId!, v.amount, narr);
  } else if (def.posting === 'payment') {
    dr(v.partyId!, v.amount, narr);
    cr(v.bankAccountId!, v.amount, narr);
  } else if (def.posting === 'journal') {
    for (const l of lines) {
      if (l.debit) dr(l.accountId!, l.debit, l.description ?? narr);
      if (l.credit) cr(l.accountId!, l.credit, l.description ?? narr);
    }
  }

  // a bill waiting for approval holds its stock but stays out of the accounts (old Pur_IsApporval 0)
  if (entries.length && !(v.status === 'PENDING_APPROVAL' && def.posting !== 'none')) {
    const d = r2(sum(entries, (e) => e.debit));
    const c = r2(sum(entries, (e) => e.credit));
    if (Math.abs(d - c) > 0.01) throw new Error(`Posting for ${v.number} does not balance (Dr ${d} / Cr ${c})`);
    await db.insert(ledgerEntries).values(entries.filter((e) => e.debit || e.credit).map((e) => ({ companyId: ctx.companyId, fyId: v.fyId, voucherId: v.id, date: v.date, accountId: e.accountId, debit: e.debit, credit: e.credit, narration: e.narration ?? narr, ledgerPeriod: ctx.period })));
  }

  // stock
  if (def.stock !== 0) {
    let defGodown = v.godownId;
    if (!defGodown) {
      const [g] = await db.select().from(godowns).where(and(eq(godowns.companyId, ctx.mcId), eq(godowns.isDefault, true)));
      defGodown = g?.id ?? null;
    }
    const rows: (typeof stockEntries.$inferInsert)[] = [];
    for (const l of lines) {
      if (!l.itemId) continue;
      const base = { companyId: ctx.companyId, fyId: v.fyId, voucherId: v.id, voucherLineId: l.id, date: v.date, itemId: l.itemId, brand: l.brand, lotNo: l.lotNo, grade: l.grade, rate: l.rate, value: r2(l.qty * l.rate) };
      const g = l.godownId ?? defGodown;
      if (def.stock === 1) rows.push({ ...base, godownId: g, qtyIn: l.qty, pcsIn: l.pcs });
      else if (def.stock === -1) rows.push({ ...base, godownId: g, qtyOut: l.qty, pcsOut: l.pcs });
      else {
        rows.push({ ...base, godownId: g, qtyOut: l.qty, pcsOut: l.pcs });
        rows.push({ ...base, godownId: v.toGodownId, qtyIn: l.qty, pcsIn: l.pcs });
      }
    }
    // never allow stock to go negative — except in books brought over from the old software, which never checked it
    // (its "Nagative Stock Checking Req?" is off in every book: trading stock is held by the purchase lines a
    // dispatch schedule takes, and the old stock never came over as stock movements)
    const checkStock = !book?.legacyCode || ['1', 'true', 'True'].includes(String((book.extra as Record<string, unknown> | null)?.NagativeStockCheckingReq ?? ''));
    if ((def.stock === -1 || def.stock === 2) && checkStock) {
      const need = new Map<string, { k: { itemId: number; lotNo: string | null; grade: string | null; godownId: number | null }; q: number; name: string }>();
      for (const l of lines) {
        if (!l.itemId) continue;
        const godownId = def.stock === 2 ? l.godownId ?? defGodown : l.godownId ?? null;
        const key = [l.itemId, l.lotNo ?? '', l.grade ?? '', godownId ?? ''].join('|');
        const cur = need.get(key) ?? { k: { itemId: l.itemId, lotNo: l.lotNo, grade: l.grade, godownId }, q: 0, name: l.description ?? '' };
        cur.q += l.qty;
        need.set(key, cur);
      }
      for (const { k, q, name } of need.values()) {
        const avail = await stockAvailable(db, ctx.companyId, k);
        if (q > avail + 0.0005) throw unprocessable(`Not enough stock of ${name}${k.lotNo ? ' lot ' + k.lotNo : ''}${k.grade ? ' ' + k.grade : ''}: available ${avail} kg, needed ${r3(q)} kg`);
      }
    }
    if (rows.length) await db.insert(stockEntries).values(rows);
  }
}

async function clearPostings(db: Tx, voucherId: number) {
  await db.delete(ledgerEntries).where(eq(ledgerEntries.voucherId, voucherId));
  await db.delete(stockEntries).where(eq(stockEntries.voucherId, voucherId));
  await db.delete(billAllocations).where(eq(billAllocations.voucherId, voucherId));
}

/** settlements made by a document, plus the TDS deducted on a bill (settled on the bill itself) */
async function insertAllocations(ctx: Ctx, def: TypeDef, v: typeof vouchers.$inferSelect, allocations: { billId: number; amount: number; diffDays?: number | null }[]) {
  const kind = def.posting === 'receipt' || def.posting === 'payment' ? 'RECEIPT' : def.posting === 'journal' || def.posting === 'note' ? 'JOURNAL' : 'BILL';
  // a journal has no party of its own: each settlement is the bill's party's (old JVBillAdustMst.JVS_Pcode)
  const billParty = new Map<number, number | null>();
  if (!v.partyId && allocations.length) for (const b of await ctx.db.select({ id: vouchers.id, partyId: vouchers.partyId }).from(vouchers).where(inArray(vouchers.id, allocations.map((a) => a.billId)))) billParty.set(b.id, b.partyId);
  const rows: (typeof billAllocations.$inferInsert)[] = allocations.map(({ diffDays, ...a }) => ({ ...a, ...(diffDays != null ? { extra: { diffDays } } : {}), kind, date: v.date, companyId: ctx.companyId, voucherId: v.id, partyId: v.partyId ?? billParty.get(a.billId) ?? null, ledgerPeriod: ctx.period }));
  if (def.bill && Number(v.tdsAmount) > 0) rows.push({ billId: v.id, amount: Number(v.tdsAmount), kind: 'TDS', date: v.date, companyId: ctx.companyId, voucherId: v.id, partyId: v.partyId, ledgerPeriod: ctx.period });
  if (rows.length) await ctx.db.insert(billAllocations).values(rows);
}

/** documents built on this one (block edits / deletes) */
export async function dependents(db: Tx, voucherId: number) {
  const res = await db.execute<{ id: number; type: VoucherType; number: string; date: string }>(sql`
    select distinct c.id, c.type, c.number, c.date from voucher_lines cl
    join vouchers c on c.id = cl.voucher_id
    where cl.id in (select x.id from voucher_lines x where x.source_line_id in (select id from voucher_lines where voucher_id = ${voucherId})
                    union select x.id from voucher_lines x where x.order_line_id in (select id from voucher_lines where voucher_id = ${voucherId}))
    union
    select distinct c.id, c.type, c.number, c.date from bill_allocations a join vouchers c on c.id = a.voucher_id
    where a.bill_id = ${voucherId} and a.voucher_id <> a.bill_id
    order by date, id`);
  return res.rows.map((r) => ({ id: Number(r.id), type: r.type, number: r.number, date: r.date }));
}

/** the old Ftype (Sal_Type / Pur_Type / Rec_Type / Jv_Type) every document carries, as the migrated ones do, so the
 *  old-format registers and reports (which go by it) take what is made here too */
const OLD_FTYPE: Partial<Record<VoucherType, string>> = {
  SALES_ORDER: 'SalOrder', PURCHASE_ORDER: 'PurOrder', DISPATCH_SCHEDULE: 'DisSchChallan', SALE_BILL: 'SAL', PURCHASE_BILL: 'PUR', SALE_RETURN: 'SALRTN',
  PURCHASE_RETURN: 'PURRTN', GENERAL_SALE: 'GENSAL', GENERAL_PURCHASE: 'GENPUR', GENERAL_SALE_RETURN: 'GENSALRTN', GENERAL_PURCHASE_RETURN: 'GENPURRTN', JOURNAL: 'JOUNRAL', DEBIT_NOTE: 'DBNT', CREDIT_NOTE: 'CRNT',
  RECEIPT_RETURN: 'BANKRECRTN', PAYMENT_RETURN: 'BANKPAYRTN', INTEREST_DEBIT_NOTE: 'AUTODBNT', PENDING_ADJUSTMENT: 'PENDADJ'
};
const CASH_FORMS: Partial<Record<VoucherType, { bank: string; cash: string; allowed: string[] }>> = {
  RECEIPT: { bank: 'BANKREC', cash: 'CASHREC', allowed: ['BANKREC', 'CASHREC', 'BANKRECON', 'CASHRECON', 'BANKRECOPN'] },
  PAYMENT: { bank: 'BANKPAY', cash: 'CASHPAY', allowed: ['BANKPAY', 'CASHPAY', 'BANKPAYON', 'CASHPAYON', 'BANKPAYOPN'] }
};
async function oldFtype(ctx: Ctx, def: TypeDef, input: { subtype?: string | null; bankAccountId?: number | null }, current?: string | null) {
  const f = CASH_FORMS[def.type];
  if (!f) return current ?? OLD_FTYPE[def.type] ?? null;
  const want = String(input.subtype ?? '').toUpperCase();
  if (f.allowed.includes(want)) return want;
  if (current && f.allowed.includes(current)) return current;
  const acc = input.bankAccountId ? (await ctx.db.select({ kind: accounts.kind }).from(accounts).where(eq(accounts.id, input.bankAccountId)))[0] : null;
  return acc?.kind === 'CASH' ? f.cash : f.bank;
}

/* ------------------------------------------------------------- public API */
/** `pendingApproval`: a bill brought in from the mill's Excel (old Purchase Bill Import, Pur_IsApporval 0): it holds
 *  its stock and stays out of the accounts until it is opened and saved in its form (or approved). */
export async function createDoc(ctx: Ctx, def: TypeDef, raw: unknown, opts: { pendingApproval?: string } = {}) {
  requireRole(ctx, def.write, `create a ${def.label.toLowerCase()}`);
  const input = docSchema.parse(raw);
  const fy = await assertWritableFy(ctx, input.date);
  const p = await prepare(ctx, def, input);

  const book = p.header.bookId
    ? (await ctx.db.select().from(books).where(and(eq(books.id, p.header.bookId as number), usableBooks(ctx.companyId, ctx.mcId), eq(books.voucherType, def.type))))[0]
    : await defaultBook(ctx.db, ctx.companyId, def.type);
  if (!book) throw unprocessable('Book does not belong to this document type');
  await assertNotLocked(ctx, book.id, def.type, input.date);
  await assertRight(ctx, formOfDoc(def.type, (input as { subtype?: string }).subtype), 'add');

  let number = input.number?.trim();
  let seq = 0;
  if (number) {
    const dup = await ctx.db.select({ id: vouchers.id }).from(vouchers).where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.fyId, ctx.fyId), eq(vouchers.type, def.type), eq(vouchers.number, number)));
    if (dup.length) throw conflict(`${def.label} ${number} already exists`);
  } else {
    ({ number, seq } = await nextNumber(ctx, book.id, fy.label));
  }

  if (opts.pendingApproval) p.approvalReasons.push(opts.pendingApproval);
  const status = opts.pendingApproval ? 'PENDING_APPROVAL' : def.posting !== 'none' || def.stock !== 0 ? 'POSTED' : p.approvalReasons.length ? 'PENDING_APPROVAL' : 'OPEN';
  const [v] = await ctx.db
    .insert(vouchers)
    .values({ ...(p.header as object), subtype: await oldFtype(ctx, def, input), companyId: ctx.companyId, fyId: ctx.fyId, ledgerPeriod: ctx.period, type: def.type, bookId: book.id, number, seq, status: status as never, createdById: ctx.userId, updatedById: ctx.userId } as never)
    .returning();
  const lines = p.lines.length ? await ctx.db.insert(voucherLines).values(p.lines.map((l) => ({ ...l, voucherId: v.id })) as never).returning() : [];
  await post(ctx, def, v, lines);
  await insertAllocations(ctx, def, v, p.allocations);
  if ((def.type === 'RECEIPT' || def.type === 'PAYMENT') && input.deductions?.length) await makeNotes(ctx, def, v, input.deductions);
  if (p.approvalReasons.length) await ctx.db.insert(approvalLogs).values({ voucherId: v.id, action: 'SUBMITTED', reason: p.approvalReasons.join('; '), userId: ctx.userId });
  await refreshStatuses(ctx.db, p.touchedOrders);
  await audit(ctx, def.slug, v.id, 'CREATE', `${def.label} ${number} created`);
  await enqueueFor(ctx, v.id);
  await enqueueEmailFor(ctx, v.id);
  // a dispatch schedule makes its sale bill at once, in its book's sale book (old Bok_DispBaseSale_SlBkCode)
  const autoBill = def.type === 'DISPATCH_SCHEDULE' ? await schedule.syncAutoBill(ctx, v.id) : null;
  clearDashboardCache();
  return { ...(await getDoc(ctx, def, v.id)), ...(autoBill ? { autoBill } : {}) };
}

/** old FrmOrderGst: an order with a dispatch challan (sales) / a purchase bill (purchase) against it is not edited or deleted */
function orderUsed(def: TypeDef, number: string, deps: { type: VoucherType; number: string }[], what: 'Edit' | 'Delete') {
  if (def.type === 'SALES_ORDER') {
    const d = deps.find((x) => x.type === 'DISPATCH_SCHEDULE' || x.type === 'SALE_BILL');
    if (d) return `Dispatch Challan Found Agints this Order. Order No: ${number} - Challan No : ${d.number}. So, You can not ${what} this Order No`;
  }
  if (def.type === 'PURCHASE_ORDER') {
    const d = deps.find((x) => x.type === 'PURCHASE_BILL' || x.type === 'GENERAL_PURCHASE');
    if (d) return `Purchase Found Agints this Order. Order No: ${number} - Purchase Bill No : ${d.number}. So, You can not ${what} this Order No`;
  }
  return null;
}

export async function updateDoc(ctx: Ctx, def: TypeDef, id: number, raw: unknown) {
  requireRole(ctx, def.write, `edit a ${def.label.toLowerCase()}`);
  const input = docSchema.parse(raw);
  const old = await mustGet(ctx, def, id);
  await assertWritableFy(ctx, old.date);
  await assertWritableFy(ctx, input.date);
  await assertNotLocked(ctx, old.bookId, def.type, old.date);
  await assertNotLocked(ctx, input.bookId ?? old.bookId, def.type, input.date);
  await assertRight(ctx, formOfDoc(def.type, old.subtype), 'edit');
  if (['CANCELLED', 'LOCKED'].includes(old.status)) throw conflict(`${old.number} is ${old.status.toLowerCase()} and cannot be edited`);
  // a schedule's own sale bill is made again after the change (same number), as the old software
  const keepBill = def.type === 'DISPATCH_SCHEDULE' ? await schedule.releaseAutoBill(ctx, id, old.number) : null;
  const deps = (await dependents(ctx.db, id)).filter((d) => !(def.bill && ['RECEIPT', 'PAYMENT'].includes(d.type)));
  const ou = orderUsed(def, old.number, deps, 'Edit'); if (ou) throw conflict(ou);
  const pend = deps.filter((d) => d.type === 'PENDING_ADJUSTMENT');
  if (pend.length) throw conflict(`You Can Not Edit ${old.number}. It Was Already Adjust In Pending Bill Adjustment (${pend.map((d) => d.number).join(', ')})`);
  if (deps.length) throw conflict(`${old.number} is already used in ${deps.map((d) => d.number).join(', ')} — change those first`);

  // the Add/Less notes it made are made again from what is sent (old: Delete From JVMst Where JV_Reff = …)
  const withNotes = def.type === 'RECEIPT' || def.type === 'PAYMENT';
  if (withNotes && input.deductions) await releaseNotes(ctx, old);
  const oldLines = await ctx.db.select().from(voucherLines).where(eq(voucherLines.voucherId, id));
  const prevAllocs = new Map<number, number>();
  for (const a of await ctx.db.select().from(billAllocations).where(eq(billAllocations.voucherId, id))) prevAllocs.set(a.billId, r2((prevAllocs.get(a.billId) ?? 0) + Number(a.amount)));
  const oldSources = (await loadSourceLines(ctx.db, ctx.companyId, oldLines.map((l) => l.sourceLineId).filter(Boolean) as number[]));
  await clearPostings(ctx.db, id);
  await ctx.db.delete(voucherLines).where(eq(voucherLines.voucherId, id));
  const had = new Set<number>(oldLines.flatMap((l) => [l.sourceLineId, l.orderLineId]).filter(Boolean) as number[]);
  const p = await prepare(ctx, def, input, id, had, prevAllocs);

  // bills that are already (partly) settled cannot drop below the settled amount
  if (def.bill) {
    const settled = r2((await ctx.db.select({ s: sql<string>`coalesce(sum(amount),0)` }).from(billAllocations).where(eq(billAllocations.billId, id)))[0].s as unknown as number);
    if (Number(settled) > (p.header.netAmount as number) - (p.header.tdsAmount as number ?? 0) + 0.005) throw conflict(`₹${settled} of this bill is already settled; the new amount cannot be lower`);
  }

  let status = old.status;
  // a bill waiting for approval (brought in from Excel) is approved by saving it in its form (old Pur_IsApporval = 1)
  const approvedNow = def.posting !== 'none' && old.status === 'PENDING_APPROVAL';
  if (approvedNow) status = 'POSTED';
  if (def.approval && p.approvalReasons.length && !['PENDING_APPROVAL'].includes(old.status)) status = 'PENDING_APPROVAL';
  if (def.approval && !p.approvalReasons.length && ['PENDING_APPROVAL', 'REJECTED'].includes(old.status)) status = 'OPEN';
  const number = input.number?.trim() || old.number;
  await ctx.db
    .update(vouchers)
    .set({ ...(p.header as object), subtype: await oldFtype(ctx, def, input, old.subtype), extra: mergeExtra(old.extra, p.header.extra), bookId: (p.header.bookId as number) ?? old.bookId, number, status: status as never, updatedById: ctx.userId, updatedAt: new Date(), ...(approvedNow ? { approvedById: ctx.userId, approvedAt: new Date() } : {}) } as never)
    .where(eq(vouchers.id, id));
  const [v] = await ctx.db.select().from(vouchers).where(eq(vouchers.id, id));
  // a line still in its place (same item) keeps the fields the screen does not show (e.g. the old software's own values)
  oldLines.sort((x, y) => x.lineNo - y.lineNo);
  const kept = p.lines.map((l, i) => {
    const o = oldLines[i];
    // … including a line closed by hand (or closed in the old software) and the old software's line code
    return o && o.itemId === (l as { itemId?: number | null }).itemId
      ? { ...l, extra: mergeExtra(o.extra, (l as { extra?: unknown }).extra), lineStatus: o.lineStatus === 'CLOSED' ? 'CLOSED' : (l as { lineStatus?: string | null }).lineStatus ?? o.lineStatus, legacyCode: o.legacyCode }
      : l;
  });
  const lines = kept.length ? await ctx.db.insert(voucherLines).values(kept.map((l) => ({ ...l, voucherId: id })) as never).returning() : [];
  await post(ctx, def, v, lines);
  await insertAllocations(ctx, def, v, p.allocations);
  if (withNotes && input.deductions) await makeNotes(ctx, def, (await ctx.db.select().from(vouchers).where(eq(vouchers.id, id)))[0], input.deductions);
  if (approvedNow) await ctx.db.insert(approvalLogs).values({ voucherId: id, action: 'APPROVED', reason: 'Saved in its form', userId: ctx.userId });
  if (status === 'PENDING_APPROVAL' && old.status !== 'PENDING_APPROVAL') await ctx.db.insert(approvalLogs).values({ voucherId: id, action: 'SUBMITTED', reason: p.approvalReasons.join('; '), userId: ctx.userId });
  await refreshStatuses(ctx.db, [...p.touchedOrders, ...[...oldSources.values()].map((s) => s.voucherId), ...(await orderVouchersOf(ctx.db, oldLines.map((l) => l.orderLineId))), id]);
  await audit(ctx, def.slug, id, 'UPDATE', `${def.label} ${number} updated`);
  const autoBill = def.type === 'DISPATCH_SCHEDULE' ? await schedule.syncAutoBill(ctx, id, keepBill ?? undefined) : null;
  return { ...(await getDoc(ctx, def, id)), ...(autoBill ? { autoBill } : {}) };
}

/** a journal / debit note / credit note entered in the old software's journal form */
function isJournalForm(def: TypeDef, input: DocIn) {
  return input.format === 'journal' && (def.posting === 'note' || def.posting === 'journal');
}

/** a debit / credit note entered in the old journal form (FrmJounralVoucher with Ftype DBNT / CRNT): the screen sends its
 *  two account rows and the tax block; the voucher's rows are made here as the old save made its JVMst rows */
function isNoteEntry(def: TypeDef, input: DocIn) {
  return input.format === 'journal' && def.posting === 'note' && input.extra?.noteEntry === '1';
}

/** an account of the old type (PartyMst P_InvType — CGST, SGST, IGST, TCSREC …): the old GetGSTCode */
async function accountOfType(ctx: Ctx, invType: string, fallback?: string) {
  const r = (await ctx.db.execute<{ id: number }>(sql`
    select id from accounts where company_id = ${ctx.mcId} and upper(coalesce(extra->>'P_InvType', '')) = ${invType} order by id limit 1`)).rows[0];
  if (r) return Number(r.id);
  if (fallback) return sysAccount(ctx.db, ctx.mcId, fallback);
  throw unprocessable(`Create the ${invType} account first`);
}

/**
 * The rows of a note entered in the journal form, as the old save wrote JVMst (Jv_DC is the side of the second account):
 *   the note row       the first grid account (party) — debit note: the party debited, the second account credited
 *                      (row DC CR); credit note the other way (DB) — for the note amount (JV_Amt)
 *   CGST / SGST / IGST the tax account (P_InvType CGST / SGST / IGST) against the second account: debit note DB, credit
 *                      note CR (old GstForJVDBCR / GstForJVCRDB)
 *   TCS                the TCSREC account (GetGSTCode … TCSREC) on the same side as the taxes
 *   TDS                the T.D.S. account of T.D.S. Details against the party: debit note CR, credit note DB
 */
async function noteEntryLines(ctx: Ctx, def: TypeDef, input: DocIn) {
  const x = (input.extra ?? {}) as Record<string, string>;
  const n = (v: unknown) => r2(Number(String(v ?? '').replace(/,/g, '')) || 0);
  const amt = n(input.amount);
  if (!input.partyId) throw unprocessable('Please Select Account Name First...');
  if (!Number(x.secondAccountId)) throw unprocessable('Please Select Account Name First...');
  if (!(amt > 0)) throw unprocessable('Debit And Credit Amount Not Match');
  const dn = def.type === 'DEBIT_NOTE';
  const main = (a: number) => (dn ? { debit: 0, credit: a } : { debit: a, credit: 0 });
  const tax = (a: number) => (dn ? { debit: a, credit: 0 } : { debit: 0, credit: a });
  const first = input.lines[0] ?? {};
  const bill = first.remark2 ?? null;
  const lines: DocIn['lines'] = [{ accountId: input.partyId, itemId: first.itemId ?? null, description: first.description ?? null, remark1: first.remark1 ?? null, remark2: bill, extra: first.extra ?? undefined, ...main(amt) } as never];
  for (const [k, t] of [['cgst', 'CGST'], ['sgst', 'SGST'], ['igst', 'IGST']] as const) {
    const a = n(x[k]);
    if (a) lines.push({ accountId: await accountOfType(ctx, t, ({ CGST: SYS.CGST_OUT, SGST: SYS.SGST_OUT, IGST: SYS.IGST_OUT } as const)[t]), remark2: bill, ...tax(a) } as never);
  }
  if (n(x.tcs)) lines.push({ accountId: await accountOfType(ctx, 'TCSREC', SYS.TCS_RECEIVABLE), remark2: bill, ...tax(n(x.tcs)) } as never);
  if (n(x.tdsAmt)) {
    if (!Number(x.tdsAccountId)) throw unprocessable('Select the T.D.S. Account in T.D.S. Details');
    lines.push({ accountId: Number(x.tdsAccountId), remark2: null, ...(dn ? { debit: 0, credit: n(x.tdsAmt) } : { debit: n(x.tdsAmt), credit: 0 }) } as never);
  }
  return lines;
}

/** saved extra fields stay unless the screen sends a new value; an empty value clears one */
function mergeExtra(old: unknown, next: unknown): Record<string, unknown> | null {
  const m: Record<string, unknown> = { ...((old as Record<string, unknown>) ?? {}), ...((next as Record<string, unknown>) ?? {}) };
  for (const k of Object.keys(m)) if (m[k] === '' || m[k] === null || (Array.isArray(m[k]) && !(m[k] as unknown[]).length)) delete m[k];
  return Object.keys(m).length ? m : null;
}

export async function deleteDoc(ctx: Ctx, def: TypeDef, id: number) {
  requireRole(ctx, def.write, `delete a ${def.label.toLowerCase()}`);
  const old = await mustGet(ctx, def, id);
  await assertWritableFy(ctx, old.date);
  await assertNotLocked(ctx, old.bookId, def.type, old.date);
  await assertRight(ctx, formOfDoc(def.type, old.subtype), 'delete');
  if (old.status === 'LOCKED') throw conflict(`${old.number} is locked`);
  // deleting a schedule deletes the sale bill made with it
  if (def.type === 'DISPATCH_SCHEDULE') await schedule.releaseAutoBill(ctx, id, old.number);
  const deps = await dependents(ctx.db, id);
  const ou = orderUsed(def, old.number, deps, 'Delete'); if (ou) throw conflict(ou);
  const pend = deps.filter((d) => d.type === 'PENDING_ADJUSTMENT');
  if (pend.length) throw conflict(`You Can Not Delete ${old.number}. It Was Already Adjust In Pending Bill Adjustment (${pend.map((d) => d.number).join(', ')})`);
  if (deps.length) throw conflict(`${old.number} is used in ${deps.map((d) => d.number).join(', ')} — delete those first`);
  // a receipt / payment takes its Add/Less notes with it (old BtnDelete_Click: Delete From JVMst Where JV_Reff = …)
  if (def.type === 'RECEIPT' || def.type === 'PAYMENT') await releaseNotes(ctx, old);
  const lines = await ctx.db.select().from(voucherLines).where(eq(voucherLines.voucherId, id));
  const src = await loadSourceLines(ctx.db, ctx.companyId, lines.map((l) => l.sourceLineId).filter(Boolean) as number[]);
  const orders = await orderVouchersOf(ctx.db, lines.map((l) => l.orderLineId));
  await ctx.db.delete(vouchers).where(eq(vouchers.id, id));
  await refreshStatuses(ctx.db, [...[...src.values()].map((s) => s.voucherId), ...orders]);
  await audit(ctx, def.slug, id, 'DELETE', `${def.label} ${old.number} deleted`, { number: old.number });
  return { ok: true };
}

/** Workflow actions: approve | reject | cancel | close | lock | unlock | reopen */
/** merge print / tracking fields (sign copy received, adjusted, …) without re-posting the document */
export async function setExtra(ctx: Ctx, def: TypeDef, id: number, raw: unknown) {
  requireRole(ctx, def.write, `edit a ${def.label.toLowerCase()}`);
  const patch = z.record(z.string(), z.string().max(240)).parse(raw);
  const v = await mustGet(ctx, def, id);
  const extra = { ...(v.extra ?? {}), ...patch };
  await ctx.db.update(vouchers).set({ extra, updatedById: ctx.userId, updatedAt: new Date() }).where(eq(vouchers.id, id));
  return { id, extra };
}

export async function docAction(ctx: Ctx, def: TypeDef, id: number, action: string, reason?: string) {
  const v = await mustGet(ctx, def, id);
  await assertWritableFy(ctx, v.date);
  const set = async (status: string, log?: string) => {
    await ctx.db.update(vouchers).set({ status: status as never, updatedById: ctx.userId, updatedAt: new Date(), ...(log === 'APPROVED' ? { approvedById: ctx.userId, approvedAt: new Date(), approvalNote: reason ?? null } : {}), ...(log === 'REJECTED' ? { approvalNote: reason ?? null } : {}) }).where(eq(vouchers.id, id));
    if (log) await ctx.db.insert(approvalLogs).values({ voucherId: id, action: log, reason: reason ?? null, userId: ctx.userId });
  };
  switch (action) {
    case 'approve':
    case 'reject': {
      // old: Sales Order Apporval / Purchase Order Apprval menus — an ADMIN, or a user given that menu
      if (ctx.role !== 'ADMIN') {
        const form = def.type === 'SALES_ORDER' ? 87 : def.type === 'PURCHASE_ORDER' ? 89 : null;
        const r = form ? await rightsOf(ctx.db, ctx.userId) : null;
        if (!form || !r || !String(r[form] ?? '').includes('S')) requireRole(ctx, ['ADMIN'], 'approvals');
      }
      if (v.status !== 'PENDING_APPROVAL') throw conflict(`${v.number} is not waiting for approval`);
      if (def.posting !== 'none') {
        // a bill brought in from Excel holds the mill's amounts as they came (no tax worked out): as the old software,
        // it is approved only by opening it in its form, checking it and saving it there
        throw conflict(`${v.number} is approved by opening it in ${def.label} and saving it there`);
      } else if (action === 'approve') {
        await set('OPEN', 'APPROVED');
        await refreshStatuses(ctx.db, [id]);
        if (def.type === 'DISPATCH_SCHEDULE') await schedule.syncAutoBill(ctx, id);
        if (def.type === 'SALES_ORDER') await orderDecided(ctx.db, id, 'APPROVED').catch(() => null);
      } else {
        if (!reason) throw unprocessable('Give a reason for rejecting');
        await set('REJECTED', 'REJECTED');
        if (def.type === 'SALES_ORDER') await orderDecided(ctx.db, id, 'REJECTED', reason).catch(() => null);
      }
      break;
    }
    case 'cancel': {
      requireRole(ctx, def.write, 'cancel');
      if (!ORDER_TYPES.includes(def.type)) throw badRequest('Only orders and schedules can be cancelled; delete bills instead');
      // old order list Cancel: the order's lines go to CANCEL also when part of it was already dispatched (what was
      // dispatched stays; nothing more is pending). A schedule with its bill made is still refused.
      if (def.type === 'DISPATCH_SCHEDULE') {
        const deps = await dependents(ctx.db, id);
        if (deps.length) throw conflict(`${v.number} already has ${deps.map((d) => d.number).join(', ')}`);
      }
      await set('CANCELLED', 'CANCELLED');
      break;
    }
    case 'hold': {
      // old order list Order Hold: the order goes back to waiting for approval (Sal_ApproveQuatation = 0)
      requireRole(ctx, def.write, 'hold');
      if (!['SALES_ORDER', 'PURCHASE_ORDER'].includes(def.type) || !['OPEN', 'PARTIAL'].includes(v.status)) throw conflict(`${v.number} cannot be put on hold now`);
      await set('PENDING_APPROVAL', 'HELD');
      break;
    }
    case 'close': {
      requireRole(ctx, def.write, 'close');
      if (!ORDER_TYPES.includes(def.type) || !['OPEN', 'PARTIAL'].includes(v.status)) throw conflict(`${v.number} cannot be closed now`);
      await ctx.db.update(voucherLines).set({ lineStatus: 'CLOSED' }).where(eq(voucherLines.voucherId, id));
      await refreshStatuses(ctx.db, [id]);
      break;
    }
    case 'reopen': {
      requireRole(ctx, def.write, 'reopen');
      if (!ORDER_TYPES.includes(def.type)) throw badRequest('Only orders can be reopened');
      if (v.status === 'LOCKED') throw conflict('Unlock it first');
      await ctx.db.update(voucherLines).set({ lineStatus: null }).where(eq(voucherLines.voucherId, id));
      if (['CANCELLED', 'REJECTED', 'COMPLETED'].includes(v.status)) await set('OPEN', 'REOPENED');
      await refreshStatuses(ctx.db, [id]);
      break;
    }
    case 'lock':
      requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'lock');
      await ctx.db.update(vouchers).set({ status: 'LOCKED', approvalNote: v.status }).where(eq(vouchers.id, id));
      break;
    case 'unlock': {
      requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'unlock');
      if (v.status !== 'LOCKED') throw conflict(`${v.number} is not locked`);
      const prev = (v.approvalNote && ['OPEN', 'PARTIAL', 'COMPLETED', 'POSTED', 'PENDING_APPROVAL'].includes(v.approvalNote) ? v.approvalNote : def.posting !== 'none' ? 'POSTED' : 'OPEN');
      await ctx.db.update(vouchers).set({ status: prev as never, approvalNote: null }).where(eq(vouchers.id, id));
      await refreshStatuses(ctx.db, [id]);
      break;
    }
    default:
      throw badRequest(`Unknown action ${action}`);
  }
  await audit(ctx, def.slug, id, 'ACTION', `${def.label} ${v.number}: ${action}${reason ? ' — ' + reason : ''}`);
  return getDoc(ctx, def, id);
}

async function mustGet(ctx: Ctx, def: TypeDef, id: number) {
  const [v] = await ctx.db.select().from(vouchers).where(and(eq(vouchers.id, id), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, def.type)));
  if (!v) throw notFound(def.label);
  return v;
}

/* ------------------------------------------------------------------ reads */
export async function getDoc(ctx: Ctx, def: TypeDef, id: number) {
  const v = await mustGet(ctx, def, id);
  const db = ctx.db;
  const lines = await db
    .select({ l: voucherLines, itemName: items.name, itemCode: items.code, accountName: accounts.name })
    .from(voucherLines)
    .leftJoin(items, eq(items.id, voucherLines.itemId))
    .leftJoin(accounts, eq(accounts.id, voucherLines.accountId))
    .where(eq(voucherLines.voucherId, id))
    .orderBy(voucherLines.lineNo);
  const lineIds = lines.map((x) => x.l.id);
  // pending per line for orders / schedules / bills (returns)
  const cons = CONSUMERS[def.type];
  const used = cons ? await consumedQty(db, lineIds, cons.types, cons.by) : new Map<number, number>();
  const scheduled = SCHEDULED_BY[def.type] ? await consumedQty(db, lineIds, SCHEDULED_BY[def.type]!, 'source') : new Map<number, number>();
  const srcIds = lines.flatMap((x) => [x.l.sourceLineId, x.l.orderLineId]).filter(Boolean) as number[];
  const src = await loadSourceLines(db, ctx.companyId, srcIds);

  const names = await nameMap(ctx, [v.partyId, v.deliveryPartyId, v.millId, v.bankAccountId, v.agentId]);
  const broker = v.brokerId ? (await ctx.db.select({ name: persons.name }).from(persons).where(eq(persons.id, v.brokerId)))[0] : undefined;
  const party = v.partyId ? (await db.select().from(accounts).where(eq(accounts.id, v.partyId)))[0] : null;
  const allocations = await db
    .select({ billId: billAllocations.billId, amount: billAllocations.amount, number: vouchers.number, date: vouchers.date, net: vouchers.netAmount, type: vouchers.type, extra: billAllocations.extra })
    .from(billAllocations)
    .innerJoin(vouchers, eq(vouchers.id, billAllocations.billId))
    .where(eq(billAllocations.voucherId, id));
  const deductions = def.type === 'RECEIPT' || def.type === 'PAYMENT' ? await deductionsOf(ctx, v) : undefined;
  const settledBy = def.bill || def.posting === 'note'
    ? await db.select({ voucherId: billAllocations.voucherId, amount: billAllocations.amount, number: vouchers.number, date: vouchers.date, type: vouchers.type }).from(billAllocations).innerJoin(vouchers, eq(vouchers.id, billAllocations.voucherId)).where(and(eq(billAllocations.billId, id), sql`${billAllocations.voucherId} <> ${billAllocations.billId}`))
    : [];
  const isBillDoc = def.posting === 'note' ? isBill(def.type, party?.kind, def.type === 'DEBIT_NOTE' ? 'receivable' : 'payable') : !!def.bill;
  const pending = isBillDoc ? (await billPending(ctx, [id])).get(id) ?? 0 : null;
  const sourceDoc = v.sourceId ? (await db.select({ id: vouchers.id, number: vouchers.number, type: vouchers.type, date: vouchers.date }).from(vouchers).where(eq(vouchers.id, v.sourceId)))[0] ?? null : null;
  const approvals = await db.select().from(approvalLogs).where(eq(approvalLogs.voucherId, id)).orderBy(approvalLogs.at);

  return {
    ...v,
    typeSlug: def.slug,
    party: party ? { id: party.id, name: party.name, city: party.city, gstin: party.gstin, pan: party.pan, stateCode: party.stateCode, creditLimit: party.creditLimit, creditDays: party.creditDays, status: party.status } : null,
    partyName: names.get(v.partyId ?? 0) ?? null,
    deliveryPartyName: names.get(v.deliveryPartyId ?? 0) ?? null,
    brokerName: broker?.name ?? null,
    millName: names.get(v.millId ?? 0) ?? null,
    agentName: names.get(v.agentId ?? 0) ?? null,
    bankAccountName: names.get(v.bankAccountId ?? 0) ?? null,
    source: sourceDoc,
    lines: lines.map(({ l, itemName, itemCode, accountName }) => {
      const u = used.get(l.id) ?? 0;
      const sc = scheduled.get(l.id) ?? 0;
      const s = l.sourceLineId ? src.get(l.sourceLineId) : undefined;
      return {
        ...l,
        itemName,
        itemCode,
        accountName,
        sourceNumber: s?.vNumber ?? null,
        sourceQty: s?.qty ?? null,
        orderNumber: l.orderLineId ? src.get(l.orderLineId)?.vNumber ?? null : null,
        doneQty: cons ? u : undefined,
        pendingQty: cons ? (l.lineStatus === 'CLOSED' ? 0 : r3(Math.max(0, l.qty - u))) : undefined,
        scheduledQty: SCHEDULED_BY[def.type] ? sc : undefined
      };
    }),
    allocations: allocations.map(({ extra, ...a }) => ({ ...a, diffDays: (extra as { diffDays?: number; RecSS_DiffDays?: string } | null)?.diffDays ?? (Number((extra as { RecSS_DiffDays?: string } | null)?.RecSS_DiffDays) || null) })),
    ...(deductions ? { deductions } : {}),
    settledBy,
    pending,
    dependents: await dependents(db, id),
    approvals
  };
}

async function nameMap(ctx: Ctx, ids: (number | null)[]) {
  const list = [...new Set(ids.filter(Boolean))] as number[];
  if (!list.length) return new Map<number, string>();
  const rows = await ctx.db.select({ id: accounts.id, name: accounts.name }).from(accounts).where(inArray(accounts.id, list));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export interface ListQuery {
  from?: string;
  to?: string;
  status?: string;
  partyId?: number;
  /** one book only (the old Show Record lists the book chosen on the entry form) */
  bookId?: number;
  q?: string;
  page?: number;
  pageSize?: number;
  view?: 'header' | 'lines' | 'nav';
  ewbStatus?: string;
  /** comma list of the fields the screen shows (`extra.key` for one key of extra); omitted → every field */
  fields?: string;
  /** columns → { cols, rows: [[…]] }: each field name sent once instead of once per row */
  format?: 'columns';
}

/** The register sends what the screen shows and nothing more: a year of sale bills is ~38 MB with every field, ~3 MB without. */
function fieldSet(qy: ListQuery) {
  const list = String(qy.fields || '').split(',').map((f) => f.trim()).filter(Boolean);
  if (!list.length) return null;
  return { list, has: (k: string) => list.includes(k), extraKeys: list.filter((f) => f.startsWith('extra.')).map((f) => f.slice(6)) };
}

function shapeRows(rows: Record<string, unknown>[], qy: ListQuery) {
  const fs = fieldSet(qy);
  if (!fs) return qy.format === 'columns' ? { cols: Object.keys(rows[0] ?? {}), rows: rows.map((r) => Object.values(r)) } : { data: rows };
  const pick = (r: Record<string, unknown>) => fs.list.map((f) => {
    if (!f.startsWith('extra.')) return r[f] ?? null;
    const ex = r.extra as Record<string, unknown> | null;
    return ex ? ex[f.slice(6)] ?? null : null;
  });
  if (qy.format === 'columns') return { cols: fs.list, rows: rows.map(pick) };
  return { data: rows.map((r) => Object.fromEntries(fs.list.map((f, i) => [f, pick(r)[i]]))) };
}

/** Register data. view=lines → one row per item line with pending quantities (order registers). */
export async function listDocs(ctx: Ctx, def: TypeDef, qy: ListQuery) {
  const db = ctx.db;
  const pageSize = Math.min(Math.max(Number(qy.pageSize) || 100, 1), 100000);
  const page = Math.max(Number(qy.page) || 1, 1);
  const where = sql.join(
    [
      sql`v.company_id = ${ctx.companyId}`,
      sql`v.fy_id = ${ctx.fyId}`,
      sql`v.type = ${def.type}`,
      qy.from ? sql`v.date >= ${qy.from}` : undefined,
      qy.to ? sql`v.date <= ${qy.to}` : undefined,
      qy.status ? sql`v.status = ${qy.status}` : undefined,
      qy.ewbStatus ? sql`v.ewb_status = ${qy.ewbStatus}` : undefined,
      qy.partyId ? sql`v.party_id = ${qy.partyId}` : undefined,
      Number(qy.bookId) ? sql`v.book_id = ${Number(qy.bookId)}` : undefined,
      qy.q ? sql`(v.number ilike ${'%' + qy.q + '%'} or p.name ilike ${'%' + qy.q + '%'})` : undefined
    ].filter(Boolean) as ReturnType<typeof sql>[],
    sql` and `
  );

  const counts = await db.execute<{ status: string; n: string; ewb: string }>(sql`
    select v.status, v.ewb_status as ewb, count(*) as n from vouchers v left join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and v.fy_id = ${ctx.fyId} and v.type = ${def.type}
      ${qy.from ? sql`and v.date >= ${qy.from}` : sql``} ${qy.to ? sql`and v.date <= ${qy.to}` : sql``}
      ${Number(qy.bookId) ? sql`and v.book_id = ${Number(qy.bookId)}` : sql``}
    group by v.status, v.ewb_status`);
  const byStatus: Record<string, number> = {};
  const byEwb: Record<string, number> = {};
  for (const r of counts.rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + Number(r.n);
    byEwb[r.ewb] = (byEwb[r.ewb] ?? 0) + Number(r.n);
  }

  // previous / next on an entry screen: only id, number and date (the full register is tens of MB)
  if (qy.view === 'nav') {
    const rows = await db.execute(sql`select v.id, v.number, v.date from vouchers v left join accounts p on p.id = v.party_id
      where ${where} order by v.date desc, v.id desc limit ${pageSize}`);
    return { data: rows.rows, total: rows.rows.length, page: 1, pageSize, counts: byStatus, ewbCounts: byEwb };
  }
  const cons = CONSUMERS[def.type];
  if (qy.view === 'lines') {
    const consumers = cons ? sql.raw(`('${cons.types.join("','")}')`) : sql.raw(`('__none__')`);
    const col = sql.raw(cons?.by === 'order' ? 'order_line_id' : 'source_line_id');
    // what later documents already took from each line, totalled once for all lines (one sub-query per line took over a minute)
    const rows = await db.execute(sql`
      with base as (select l.id from vouchers v join voucher_lines l on l.voucher_id = v.id left join accounts p on p.id = v.party_id where ${where}
                    order by v.date desc, v.id desc, l.line_no limit ${pageSize} offset ${(page - 1) * pageSize}),
      done as (select c.${col} as lid, sum(c.qty) as q, count(distinct cv.id) as n from voucher_lines c join vouchers cv on cv.id = c.voucher_id
               where c.${col} in (select id from base) and cv.type in ${consumers} and cv.status <> 'CANCELLED' group by 1)
      select v.id, v.number, v.date, v.status, v.due_date as "dueDate", v.credit_days as "creditDays", v.party_id as "partyId",
             p.name as "partyName", p.city as "partyCity", pg.name as "partyGroupName", b.name as "brokerName", sp.name as "salesPersonName",
             m.name as "millName", ag.name as "agentName", dpl.name as "deliveryPartyName", dpl.id as "deliveryPartyId", v.delivery_address as "deliveryAddress", v.lr_no as "lrNo", v.ref_no as "refNo", v.ref_name as "refName", v.approval_note as "approvalNote", v.net_amount as "netAmount", v.priority, v.exp_delivery_date as "expDeliveryDate",
             v.remark, v.brokerage_rate as "brokerageRate", v.brokerage_type as "brokerageType", v.extra->>'brokeragePct' as "brokeragePct",
             coalesce(nullif(v.extra->>'partyGroup', ''), pg.name) as "orderPartyGroup", v.book_id as "bookId",
             l.id as "lineId", l.line_no as "lineNo", l.item_id as "itemId", i.name as "itemName", i.denier, i.code as "itemCode",
             l.brand, l.lot_no as "lotNo", l.grade, l.unit, l.pcs, l.qty, l.rate, l.amount, l.taxable_amount as "taxableAmount", l.line_status as "lineStatus",
             l.challan_no as "challanNo", l.purchase_ref as "purchaseRef", l.purchase_inv_no as "purchaseInvNo", coalesce(nullif(l.lr_no, ''), v.lr_no) as "lineLrNo",
             coalesce(dn.q, 0) as "doneQty", coalesce(dn.n, 0) as "doneCount",
             -- the old order Show Record list (FrmPendingPurOrder) columns
             cp.name as "collectionPersonName", l.freight_pct as "freightPct", l.remark1, l.extra->>'netRate' as "netRate", l.extra->>'st24' as "st24", v.extra->>'approved' as "approved"
      from base
      join voucher_lines l on l.id = base.id
      join vouchers v on v.id = l.voucher_id
      left join done dn on dn.lid = l.id
      left join items i on i.id = l.item_id
      left join accounts p on p.id = v.party_id
      left join persons pg on pg.id = p.party_group_id
      left join persons b on b.id = v.broker_id
      left join accounts m on m.id = v.mill_id
      left join accounts ag on ag.id = v.agent_id
      left join accounts dpl on dpl.id = v.delivery_party_id
      left join persons sp on sp.id = v.sales_person_id
      left join persons cp on cp.id = coalesce(v.collection_person_id, p.collection_person_id)
      order by v.date desc, v.id desc, l.line_no`);
    const total = await db.execute<{ n: string }>(sql`select count(*) as n from vouchers v join voucher_lines l on l.voucher_id = v.id left join accounts p on p.id = v.party_id where ${where}`);
    const data = rows.rows.map((r: Record<string, unknown>) => {
      const qty = Number(r.qty), done = Number(r.doneQty);
      const closed = r.lineStatus === 'CLOSED' || ['CANCELLED', 'COMPLETED'].includes(r.status as string);
      return { ...r, qty, rate: Number(r.rate), pcs: Number(r.pcs), amount: Number(r.amount), taxableAmount: Number(r.taxableAmount), netAmount: Number(r.netAmount), freightPct: Number(r.freightPct ?? 0), doneQty: r3(done), doneCount: Number(r.doneCount), pendingQty: closed ? 0 : r3(Math.max(0, qty - done)) };
    });
    return { ...shapeRows(data, qy), total: Number(total.rows[0].n), page, pageSize, counts: byStatus, ewbCounts: byEwb };
  }

  // per-row sub-queries cost time on 25,000 rows: run each only when the screen shows that field
  const fs = fieldSet(qy);
  const want = (k: string) => !fs || fs.has(k);
  const rows = await db.execute(sql`
    select v.id, v.number, v.date, v.status, v.party_id as "partyId", p.name as "partyName", p.city as "partyCity", p.gstin as "partyGstin",
           v.ref_no as "refNo", v.due_date as "dueDate", v.total_qty as "totalQty", v.total_pcs as "totalPcs",
           v.taxable_amount as "taxableAmount", v.cgst_amount as "cgstAmount", v.sgst_amount as "sgstAmount", v.igst_amount as "igstAmount",
           v.tcs_amount as "tcsAmount", v.tds_amount as "tdsAmount", v.net_amount as "netAmount", v.amount, v.mode, v.instrument_no as "instrumentNo",
           v.ewb_status as "ewbStatus", v.ewb_no as "ewbNo", v.ewb_valid_till as "ewbValidTill", v.vehicle_no as "vehicleNo", v.lr_no as "lrNo",
           v.distance_km as "distanceKm", t.name as "transporterName", t.transporter_id as "transporterGstin",
           ba.name as "bankAccountName", src.number as "sourceNumber", v.remark, v.narration, v.created_at as "createdAt",
           ${want('itemNames') ? sql`(select string_agg(distinct coalesce(i.name, l.description), ', ') from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id)` : sql`null`} as "itemNames",
           ${want('lots') ? sql`(select string_agg(distinct l.lot_no, ', ') from voucher_lines l where l.voucher_id = v.id)` : sql`null`} as "lots",
           ${want('brands') ? sql`(select string_agg(distinct l.brand, ', ') from voucher_lines l where l.voucher_id = v.id)` : sql`null`} as "brands",
           ${want('grades') ? sql`(select string_agg(distinct l.grade, ', ') from voucher_lines l where l.voucher_id = v.id)` : sql`null`} as "grades",
           ${want('orderNumbers') ? sql`(select string_agg(distinct ov.number, ', ') from voucher_lines l join voucher_lines ol on ol.id = l.order_line_id join vouchers ov on ov.id = ol.voucher_id where l.voucher_id = v.id)` : sql`null`} as "orderNumbers",
           pg.name as "partyGroupName", ag.name as "agentName", v.irn, (v.irn is not null) as "hasIrn", v.extra - 'einvQr' as extra, p.area as "partyArea", p.state as "partyState",
           br.name as "brokerName", sp.name as "salesPersonName", cp.name as "collectionPersonName", dp.name as "deliveryPartyName", ml.name as "millName",
           v.reason, v.reverse_charge as "reverseCharge", v.source_id as "sourceId", src.date as "sourceDate", v.ewb_date as "ewbDate", v.credit_days as "creditDays", v.approval_note as "approvalNote",
           bk.name as "bookName", v.book_id as "bookId",
           ${(def.lines === 'journal' || def.posting === 'note') && want('partyDc')
             ? sql`(select case when l.debit > 0 then 'Dr' else 'Cr' end from voucher_lines l where l.voucher_id = v.id and l.account_id = v.party_id order by l.line_no limit 1)`
             : sql`null`} as "partyDc",
           ${(def.posting === 'receipt' || def.posting === 'payment') && want('billNos')
             ? sql`p.mobile as "partyMobile", (select string_agg(b.number, ', ' order by b.date) from bill_allocations a join vouchers b on b.id = a.bill_id where a.voucher_id = v.id and a.bill_id <> v.id) as "billNos"`
             : def.posting === 'receipt' || def.posting === 'payment' ? sql`p.mobile as "partyMobile", null as "billNos"` : sql`null as "partyMobile", null as "billNos"`}
    from vouchers v
    left join books bk on bk.id = v.book_id
    left join accounts p on p.id = v.party_id
    left join persons pg on pg.id = p.party_group_id
    left join accounts ag on ag.id = v.agent_id
    left join persons br on br.id = v.broker_id
    left join accounts dp on dp.id = v.delivery_party_id
    left join accounts ml on ml.id = v.mill_id
    left join persons sp on sp.id = v.sales_person_id
    left join persons cp on cp.id = v.collection_person_id
    left join accounts ba on ba.id = v.bank_account_id
    left join transporters t on t.id = v.transporter_id
    left join vouchers src on src.id = v.source_id
    where ${where}
    order by v.date desc, v.id desc
    limit ${pageSize} offset ${(page - 1) * pageSize}`);
  const agg = await db.execute<Record<string, string>>(sql`
    select count(*) as n, coalesce(sum(v.total_qty),0) as qty, coalesce(sum(v.taxable_amount),0) as taxable,
           coalesce(sum(v.cgst_amount + v.sgst_amount + v.igst_amount),0) as gst, coalesce(sum(v.net_amount),0) as net
    from vouchers v left join accounts p on p.id = v.party_id where ${where}`);
  const nums = ['totalQty', 'totalPcs', 'taxableAmount', 'cgstAmount', 'sgstAmount', 'igstAmount', 'tcsAmount', 'tdsAmount', 'netAmount', 'amount', 'distanceKm'];
  let data = rows.rows.map((r: Record<string, unknown>) => {
    for (const k of nums) if (r[k] !== null && r[k] !== undefined) r[k] = Number(r[k]);
    return r;
  });
  if ((def.bill || def.posting === 'note') && want('pending')) {
    const pend = await billPending(ctx, data.map((r) => Number(r.id)));
    data = data.map((r) => ({ ...r, pending: pend.get(Number(r.id)) ?? 0 }));
  }
  const a = agg.rows[0];
  return {
    ...shapeRows(data, qy),
    total: Number(a.n),
    page,
    pageSize,
    totals: { qty: Number(a.qty), taxable: Number(a.taxable), gst: Number(a.gst), net: Number(a.net) },
    counts: byStatus,
    ewbCounts: byEwb
  };
}

/**
 * Bills / schedules made against a document (order → its sale bills, schedule → its bills, bill → returns),
 * with the quantity taken from it and the payment position of each bill.
 */
export async function related(ctx: Ctx, def: TypeDef, id: number) {
  await mustGet(ctx, def, id);
  const res = await ctx.db.execute(sql`
    select c.id, c.type, c.number, c.date, c.due_date as "dueDate", c.status, c.net_amount as net, c.tds_amount as tds,
      c.taxable_amount as taxable, c.cgst_amount + c.sgst_amount + c.igst_amount as gst, c.cgst_amount as cgst, c.round_off as "roundOff",
      c.vehicle_no as "vehicleNo", c.lr_no as "lrNo", c.ewb_no as "ewbNo", c.ewb_status as "ewbStatus", c.ref_no as "refNo", t.name as "transporterName", g.name as "godownName",
      sum(cl.qty) as qty, sum(cl.pcs) as pcs, max(cl.rate) as rate, sum(cl.taxable_amount) as "lineTaxable",
      ${pendingSql(ctx, 'c')} as pending
    from voucher_lines cl join vouchers c on c.id = cl.voucher_id left join transporters t on t.id = c.transporter_id left join godowns g on g.id = coalesce(c.godown_id, (select gl.godown_id from voucher_lines gl where gl.voucher_id = c.id and gl.godown_id is not null limit 1))
    where c.company_id = ${ctx.companyId} and c.status <> 'CANCELLED'
      -- two index lookups joined (an "or" across the two columns scanned every line: ~37 s → under 1 s)
      and cl.id in (select x.id from voucher_lines x where x.order_line_id in (select id from voucher_lines where voucher_id = ${id})
                    union select x.id from voucher_lines x where x.source_line_id in (select id from voucher_lines where voucher_id = ${id}))
    group by c.id, t.name, g.name order by c.date, c.id`);
  return res.rows.map((r: Record<string, unknown>) => {
    const num = (k: string) => Number(r[k] ?? 0);
    const t = TYPES[r.type as VoucherType];
    return { ...r, slug: t.slug, typeLabel: t.label, net: num('net'), tds: num('tds'), taxable: num('taxable'), gst: num('gst'), cgst: num('cgst'), roundOff: num('roundOff'), qty: r3(num('qty')), pcs: num('pcs'), rate: num('rate'), lineTaxable: num('lineTaxable'), pending: t.bill ? r2(num('pending')) : null };
  });
}

export interface PendingLine {
  voucherId: number; number: string; date: string; partyId: number; partyName: string; deliveryPartyName: string | null;
  transporterId: number | null; transporterName: string | null; vehicleNo: string | null; sourceId: number | null; orderNumber: string | null;
  lineId: number; itemId: number; itemName: string; itemCode: string; brand: string | null; lotNo: string | null; grade: string | null;
  hsn: string | null; unit: string; pcs: number; cops: number; qty: number; rate: number; gstRate: number; discPct: number; freightPct: number;
  godownId: number | null; orderLineId: number | null; usedQty: number; pendingQty: number;
  bookId: number | null; deliveryPartyId: number | null; brokerId: number | null; brokerName: string | null; salesPersonId: number | null; millId: number | null; millName: string | null;
  creditDays: number | null; remark: string | null; partyGroup: string | null; refNo: string | null; remark1: string | null; challanNo: string | null; challanDate: string | null;
  purchaseRef: string | null; purchaseInvNo: string | null; lrNo: string | null; boxType: string | null; vLrNo: string | null; lrDate: string | null;
  freightAmount: number; discAmount: number; purchaseCode: string | null; purchase: { transporterId: number | null; vehicleNo: string | null } | null;
}

/**
 * Old General Purchase Bill, Enter on Party Name (UpdatePartyDetailsOnEnter / OpenTdsDetails): the party's last debit
 * account (old 'Select Top 1 AccountCode From GeneralPurchase Where P_Code=… Order By …'), the book's last item (the item
 * the transpoter's purchase bills are charged with: 'Select Top 1 PurS_Icode … Where Pur_Bkcode=… Order by Pur_Date
 * Desc') and the T.D.S. % of the party's last entry in the book.
 */
export async function generalPurchaseDefaults(ctx: Ctx, partyId: number, bookId: number | null, vtype: 'GENERAL_PURCHASE' | 'GENERAL_SALE' = 'GENERAL_PURCHASE') {
  const one = async (q: ReturnType<typeof sql>) => (await ctx.db.execute<Record<string, unknown>>(q)).rows[0] ?? null;
  const acc = await one(sql`select l.account_id as id from vouchers v join voucher_lines l on l.voucher_id = v.id
    where v.company_id = ${ctx.companyId} and v.type = ${vtype} and v.party_id = ${partyId} and v.status <> 'CANCELLED' and l.account_id is not null
    order by v.date desc, v.id desc, l.line_no limit 1`);
  const item = bookId ? await one(sql`select l.item_id as id from vouchers v join voucher_lines l on l.voucher_id = v.id
    where v.company_id = ${ctx.companyId} and v.type = ${vtype} and v.book_id = ${bookId} and v.status <> 'CANCELLED' and l.item_id is not null
    order by v.date desc, v.id desc, l.line_no limit 1`) : null;
  const tds = await one(sql`select v.tds_rate as rate, v.extra->>'tdsSection' as section,
      (select e.account_id from ledger_entries e where e.voucher_id = v.id and e.credit = v.tds_amount and e.account_id <> v.party_id limit 1) as account
    from vouchers v
    where v.company_id = ${ctx.companyId} and v.type = ${vtype} and v.party_id = ${partyId} and v.status <> 'CANCELLED'
      ${bookId ? sql`and v.book_id = ${bookId}` : sql``} and coalesce(v.tds_amount, 0) <> 0
    order by v.date desc, v.id desc limit 1`);
  return { accountId: acc ? Number(acc.id) : null, itemId: item ? Number(item.id) : null, tdsRate: tds ? Number(tds.rate) : null,
    tdsAccountId: tds && tds.account ? Number(tds.account) : null, tdsSection: tds ? (tds.section as string | null) : null };
}

/**
 * Old 'Pending Purchase Bill List For Selected Transpoter' (book ImportTranPurInGenPur): the purchase bills of the year
 * carried by the party's transpoter (Pur_Transpoter) that no general purchase has charged yet (old PurS_GenPurCode
 * empty — a line is charged by a general purchase line that names it, or, from the old software, by the general
 * purchase written on it while that one is still there), line by line.
 */
export async function transporterPurchaseLines(ctx: Ctx, partyId: number, to: string | null, exceptId: number | null) {
  // the transpoter is the one on the party's master (old 'Select P_Transpoter From PartyMst Where P_Code=…'); a party
  // without one lists the purchase bills that have none; the year's bills up to the bill date (Pur_YearCode, FromPeriod)
  const tr = (await ctx.db.select({ t: accounts.transporterId }).from(accounts).where(eq(accounts.id, partyId)))[0]?.t ?? null;
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select l.id as "lineId", v.id as "voucherId", v.number, v.date, p.name as "partyName", v.net_amount as "netAmount",
           v.ref_no as "invNo", v.ref_date as "invDate", l.brand, coalesce(l.weight, l.qty) as weight, l.challan_no as "challanNo",
           l.challan_date as "challanDate", l.lot_no as "lotNo", b.name as "bookName", l.pcs, l.cops, l.grade,
           coalesce(nullif(l.lr_no, ''), v.lr_no) as "lrNo", l.extra->>'boxType' as "boxType", l.insurance_pct as "insurancePct"
    from vouchers v join voucher_lines l on l.voucher_id = v.id
    left join accounts p on p.id = v.party_id left join books b on b.id = v.book_id
    where v.company_id = ${ctx.companyId} and v.fy_id = ${ctx.fyId} and v.type = 'PURCHASE_BILL' and v.status <> 'CANCELLED'
      and ${tr ? sql`v.transporter_id = ${tr}` : sql`v.transporter_id is null`}
      ${to ? sql`and v.date <= ${to}` : sql``} and l.item_id is not null
      and not exists (select 1 from voucher_lines g join vouchers gv on gv.id = g.voucher_id
        where gv.company_id = v.company_id and gv.type = 'GENERAL_PURCHASE' and gv.status <> 'CANCELLED' and g.extra->>'genPurLineId' = l.id::text
          ${exceptId ? sql`and gv.id <> ${exceptId}` : sql``})
      and not exists (select 1 from vouchers gv where l.extra->>'genPurCode' is not null and gv.company_id = v.company_id
        and gv.type = 'GENERAL_PURCHASE' and gv.legacy_code = l.extra->>'genPurCode' and gv.status <> 'CANCELLED'
        ${exceptId ? sql`and gv.id <> ${exceptId}` : sql``})
    order by v.date, v.id, l.line_no`);
  return r.rows.map((x) => ({ ...x, netAmount: Number(x.netAmount) || 0, weight: Number(x.weight) || 0, pcs: Number(x.pcs) || 0, cops: Number(x.cops) || 0, insurancePct: Number(x.insurancePct) || 0 }));
}

/**
 * Old 'Purchase Bill List' of a purchase return (FrmItemSelection, TransactionMode 'PURRTN', a YarnWise book without
 * Bok_GrnListReq): every line of the party's purchase bills (Pur_Type 'PUR' / 'AUTPUR') of the year that no purchase
 * return has taken yet (PurS_PurRtn_Code empty — a line is taken by a return line made from it, or, from the old
 * software, by the return written on it while that one is still there), ordered by bill date. A line once returned is
 * gone from the list, whatever weight went back.
 */
export async function purchaseReturnLines(ctx: Ctx, partyId: number, exceptId: number | null) {
  if (!partyId) return [];
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select l.id as "lineId", v.id as "voucherId", v.number, v.date, v.party_id as "partyId", p.name as "partyName", p.legacy_code as "partyCode",
           l.challan_no as "challanNo", l.challan_date as "challanDate", v.ref_no as "invNo", v.ref_date as "invDate", v.net_amount as "netAmount",
           v.credit_days as "creditDays", v.vehicle_no as "vehicleNo", v.broker_id as "brokerId", b.name as "bookName",
           l.item_id as "itemId", i.code as "itemCode", i.name as "itemName", l.brand, l.lot_no as "lotNo", l.grade, l.hsn, l.unit,
           l.pcs, l.cops, coalesce(l.weight, l.qty) as qty, l.rate, l.gst_rate as "gstRate", l.disc_pct as "discPct", l.remark1, l.godown_id as "godownId"
    from vouchers v join voucher_lines l on l.voucher_id = v.id
    left join accounts p on p.id = v.party_id left join items i on i.id = l.item_id left join books b on b.id = v.book_id
    where v.company_id = ${ctx.companyId} and v.fy_id = ${ctx.fyId} and v.type = 'PURCHASE_BILL' and v.status <> 'CANCELLED'
      and v.party_id = ${partyId} and l.item_id is not null
      and not exists (select 1 from voucher_lines c join vouchers cv on cv.id = c.voucher_id
        where c.source_line_id = l.id and cv.type = 'PURCHASE_RETURN' and cv.status <> 'CANCELLED' ${exceptId ? sql`and cv.id <> ${exceptId}` : sql``})
      and not exists (select 1 from vouchers rv where l.extra->>'purRtnCode' is not null and rv.company_id = v.company_id
        and rv.type = 'PURCHASE_RETURN' and rv.legacy_code = l.extra->>'purRtnCode' and rv.status <> 'CANCELLED' ${exceptId ? sql`and rv.id <> ${exceptId}` : sql``})
    order by v.date, v.id, l.line_no`);
  const n = (x: unknown) => Number(x) || 0;
  return r.rows.map((x) => ({ ...x, netAmount: n(x.netAmount), qty: n(x.qty), pcs: n(x.pcs), cops: n(x.cops), rate: n(x.rate), gstRate: n(x.gstRate), discPct: n(x.discPct), creditDays: x.creditDays === null ? null : n(x.creditDays) }));
}

/** a purchase line the old software had already returned (its PurS_PurRtn_Code), the return still being there */
async function returnedInOld(db: Ctx['db'], lineId: number, exceptId: number | null | undefined) {
  const r = await db.execute(sql`select 1 from voucher_lines l join vouchers v on v.id = l.voucher_id
    join vouchers rv on rv.company_id = v.company_id and rv.type = 'PURCHASE_RETURN' and rv.legacy_code = l.extra->>'purRtnCode' and rv.status <> 'CANCELLED'
    where l.id = ${lineId} ${exceptId ? sql`and rv.id <> ${exceptId}` : sql``} limit 1`);
  return r.rows.length > 0;
}

/**
 * Lines of a source type that a document can be made from. A sale return lists every line of the party's sale bills
 * (old FrmItemSelection SaleBillList: SalesMst of the party, SAL_TYPE 'SAL', with the bill's full weight — nothing is
 * left out for what was returned before), with the purchase each line came from for the book's TranspoterFillFromPur.
 */
export async function pendingLines(ctx: Ctx, sourceType: VoucherType, forType: VoucherType, partyId?: number) {
  const cons = forType === 'DISPATCH_SCHEDULE' ? { types: SCHEDULED_BY[sourceType] ?? [], by: 'source' as const } : CONSUMERS[sourceType];
  if (!cons) throw badRequest('Nothing to pick from this document type');
  const col = sql.raw(cons.by === 'order' && forType !== 'DISPATCH_SCHEDULE' ? 'order_line_id' : 'source_line_id');
  const types = sql.raw(`('${cons.types.join("','")}')`);
  const openOnly = ORDER_TYPES.includes(sourceType) ? sql`and v.status in ('OPEN','PARTIAL') and coalesce(l.line_status,'') <> 'CLOSED'` : sql``;
  const retBills = sourceType === 'SALE_BILL' && forType === 'SALE_RETURN';
  const live = retBills ? sql`and v.status <> 'CANCELLED' and l.item_id is not null` : sql``;
  const rows = await ctx.db.execute(sql`
    select v.id as "voucherId", v.number, v.date, v.party_id as "partyId", p.name as "partyName", dp.name as "deliveryPartyName",
           v.transporter_id as "transporterId", t.name as "transporterName", v.vehicle_no as "vehicleNo", v.source_id as "sourceId", sv.number as "orderNumber",
           l.id as "lineId", l.item_id as "itemId", i.name as "itemName", i.code as "itemCode", l.brand, l.lot_no as "lotNo", l.grade, l.hsn, l.unit,
           l.pcs, l.cops, l.qty, l.rate, l.gst_rate as "gstRate", l.disc_pct as "discPct", l.freight_pct as "freightPct", l.godown_id as "godownId",
           l.order_line_id as "orderLineId",
           v.book_id as "bookId", v.delivery_party_id as "deliveryPartyId", v.broker_id as "brokerId", br.name as "brokerName", v.sales_person_id as "salesPersonId",
           v.mill_id as "millId", ml.name as "millName", v.credit_days as "creditDays", v.remark, pg.name as "partyGroup", v.ref_no as "refNo", v.ref_date as "refDate",
           l.remark1, l.challan_no as "challanNo", l.challan_date as "challanDate", l.purchase_ref as "purchaseRef", l.purchase_inv_no as "purchaseInvNo",
           l.lr_no as "lrNo", l.extra->>'boxType' as "boxType", v.lr_no as "vLrNo", v.lr_date as "lrDate",
           l.freight_amount as "freightAmount", l.disc_amount as "discAmount", l.extra->>'purchaseCode' as "purchaseCode",
           ${retBills ? sql`coalesce(
              (select json_build_object('transporterId', pv.transporter_id, 'vehicleNo', pv.vehicle_no) from vouchers pv
                where pv.legacy_code = l.extra->>'purchaseCode' and pv.company_id = v.company_id and pv.type = 'PURCHASE_BILL' limit 1),
              (select json_build_object('transporterId', pv.transporter_id, 'vehicleNo', pv.vehicle_no) from vouchers pv
                where l.extra->>'purchaseCode' is null and l.purchase_ref is not null and pv.company_id = v.company_id
                  and pv.fy_id in (select fy.id from financial_years fy where fy.company_id = v.company_id) and pv.type = 'PURCHASE_BILL'
                  and pv.number = l.purchase_ref and pv.status <> 'CANCELLED' limit 1))` : sql`null`} as "purchase",
           coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id
                     where c.${col} = l.id and cv.type in ${types} and cv.status <> 'CANCELLED'), 0) as used
    from vouchers v
    join voucher_lines l on l.voucher_id = v.id
    left join items i on i.id = l.item_id
    left join accounts p on p.id = v.party_id
    left join accounts dp on dp.id = v.delivery_party_id
    left join transporters t on t.id = v.transporter_id
    left join vouchers sv on sv.id = v.source_id
    left join persons br on br.id = v.broker_id
    left join accounts ml on ml.id = v.mill_id
    left join persons pg on pg.id = p.party_group_id
    where v.company_id = ${ctx.companyId} and v.type = ${sourceType} ${openOnly} ${live}
      ${partyId ? sql`and v.party_id = ${partyId}` : sql``}
    order by v.date, v.id, l.line_no`);
  return rows.rows
    .map((r: Record<string, unknown>) => {
      const qty = Number(r.qty), used = Number(r.used);
      return { ...r, qty, pcs: Number(r.pcs), cops: Number(r.cops), rate: Number(r.rate), gstRate: Number(r.gstRate), discPct: Number(r.discPct), freightPct: Number(r.freightPct),
        freightAmount: Number(r.freightAmount) || 0, discAmount: Number(r.discAmount) || 0, usedQty: r3(used), pendingQty: r3(qty - used) } as PendingLine;
    })
    .filter((r) => retBills || r.pendingQty > 0.0005);
}

export { forbidden };
