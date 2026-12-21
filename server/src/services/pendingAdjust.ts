/**
 * Pending Bill Adjustment — the old FrmPendingAdjustment (Transaction › Pending Bill Adjustment, Ftype OTHERBILL).
 *
 * A party's pending bills of one kind (Type: DBNT, CRNT, SALRTN, PURRTN, GENSAL, GENPUR …) are closed for an amount
 * without a receipt or a posting — Based On says why (Cash Received, Settled, Waived, Bad Debts …). The old software
 * wrote PendingAdjustmentMst / SubMst and an OTHERBILL adjustment on each bill (JVBillAdustMst), which its outstanding
 * counted as received. Here: a PENDING_ADJUSTMENT voucher (book Bok_TraType 115) with a PENDING allocation on each bill.
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, billAllocations, books, vouchers } from '../db/schema.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { billInPeriod, pendingSql } from './bills.js';
import { requireRole, type Ctx } from './context.js';
import { assertWritableFy, audit, loadFy, nextNumber } from './documents.js';
import { assertNotLocked } from './transactionLock.js';
import { usableBooks } from './setup.js';

/** the old Type list and the bills each one adjusts */
export const ADJ_TYPES: Record<string, string[]> = {
  SALRTN: ['SALE_RETURN'], PURRTN: ['PURCHASE_RETURN'], CRNT: ['CREDIT_NOTE'], DBNT: ['DEBIT_NOTE', 'INTEREST_DEBIT_NOTE'],
  GENSAL: ['GENERAL_SALE'], GENSALRTN: ['GENERAL_SALE_RETURN'], GENPUR: ['GENERAL_PURCHASE'], GENPURRTN: ['GENERAL_PURCHASE_RETURN']
};
export const BASED_ON = ['Cash Received', 'Cheque Received', 'Settled', 'Waived', 'Against Transaction', 'Debit To Broker', 'Order Based Setup', 'Against GST', 'Bad Debts'];
const WRITE = ['ADMIN', 'ACCOUNTANT'] as const;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : null);

/** old FrmPendingBillAdjustment: the party's bills of the Type still pending, with what this entry already adjusts */
export async function bills(ctx: Ctx, raw: unknown) {
  const q = z.object({ type: z.string(), partyId: z.coerce.number().int().positive(), date: iso.optional(), id: z.coerce.number().int().positive().optional() }).parse(raw);
  const kinds = ADJ_TYPES[q.type];
  if (!kinds) throw unprocessable('Please Select Type');
  if (!kinds.length) return { rows: [] };
  const on = q.date ?? (await loadFy(ctx)).endDate;
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.id, v.type, v.number, v.date, v.net_amount as net, coalesce(v.total_qty, 0) as qty, coalesce(v.credit_days, 0) as "crDays",
      v.taxable_amount as taxable, v.cgst_amount as cgst, v.sgst_amount as sgst, v.igst_amount as igst,
      ${pendingSql(ctx, 'v', { excludeVoucherId: q.id })} as pending, coalesce(b.name, '') as book, coalesce(br.name, '') as broker,
      ${q.id ? sql`(select sum(a.amount) from bill_allocations a where a.voucher_id = ${q.id} and a.bill_id = v.id)` : sql`null`} as mine
    from vouchers v left join books b on b.id = v.book_id left join persons br on br.id = v.broker_id
    where v.company_id = ${ctx.companyId} and v.party_id = ${q.partyId} and v.type in ${sql.raw('(' + kinds.map((k) => `'${k}'`).join(',') + ')')}
      and ${billInPeriod(ctx)} and v.status <> 'CANCELLED' and v.net_amount <> 0
    order by v.date, v.number`);
  const rows = res.rows.map((r) => {
    const pending = r2(n(r.pending)); const mine = r.mine === null ? null : r2(n(r.mine));
    const diff = Math.max(0, Math.round((Date.parse(on) - Date.parse(String(d10(r.date)))) / 86400000) - n(r.crDays));
    return { billId: Number(r.id), type: String(r.type), billNo: String(r.number), billDate: d10(r.date), net: r2(n(r.net)), paid: r2(n(r.net) - pending), pending, qty: n(r.qty),
      broker: String(r.broker), book: String(r.book), crDays: n(r.crDays), diffDays: diff, taxable: r2(n(r.taxable)), cgst: r2(n(r.cgst)), sgst: r2(n(r.sgst)), igst: r2(n(r.igst)),
      chk: mine !== null, amount: mine ?? 0 };
  }).filter((r) => r.chk || Math.abs(r.pending) > 0.005);
  return { rows };
}

const saveSchema = z.object({
  bookId: z.coerce.number().int().positive(), date: iso, partyId: z.coerce.number().int().positive(), type: z.string(),
  costCenterId: z.coerce.number().int().positive().optional().nullable(),
  basedOn: z.string().max(60).optional().default(''), remark: z.string().max(500).optional().default(''),
  rows: z.array(z.object({ billId: z.coerce.number().int().positive(), amount: z.coerce.number() })).default([])
});

async function bookOk(ctx: Ctx, bookId: number) {
  const [b] = await ctx.db.select().from(books).where(and(eq(books.id, bookId), eq(books.voucherType, 'PENDING_ADJUSTMENT'), usableBooks(ctx.companyId, ctx.mcId)));
  if (!b) throw unprocessable('Please Select Book');
  return b;
}

async function write(ctx: Ctx, raw: unknown, id?: number) {
  requireRole(ctx, [...WRITE], 'save a pending bill adjustment');
  const q = saveSchema.parse(raw);
  const book = await bookOk(ctx, q.bookId);
  const fy = await assertWritableFy(ctx, q.date);
  await assertNotLocked(ctx, book.id, 'PENDING_ADJUSTMENT', q.date);
  const kinds = ADJ_TYPES[q.type]; if (!kinds) throw unprocessable('Please Select Type');
  const [p] = await ctx.db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.id, q.partyId), eq(accounts.companyId, ctx.mcId)));
  if (!p) throw unprocessable('Please Select Party');
  const rows = q.rows.filter((r) => Math.abs(r.amount) > 0.004);
  if (!rows.length) throw unprocessable('Please Select Bill For Adjustment');
  // each bill: of the party and the Type, and not more than is pending on it
  const list = (await bills(ctx, { type: q.type, partyId: q.partyId, date: q.date, id })).rows;
  for (const r of rows) {
    const b = list.find((x) => x.billId === r.billId);
    if (!b) throw unprocessable(`Bill ${r.billId} is not a pending ${q.type} bill of this party`);
    if (Math.abs(r.amount) > Math.abs(b.pending) + 0.004) throw unprocessable(`Adj Amount of ${b.billNo} is more than its Remain Amt ${b.pending}`);
  }
  const total = r2(rows.reduce((s, r) => s + Math.abs(r.amount), 0));
  const adjNos = rows.map((r) => list.find((x) => x.billId === r.billId)!.billNo).join(',').slice(0, 900);
  const extra = { adjType: q.type, basedOn: q.basedOn, adjBillNo: adjNos };
  let vid = id;
  if (!id) {
    const { seq, number } = await nextNumber(ctx, book.id, fy.label);
    const [v] = await ctx.db.insert(vouchers).values({ companyId: ctx.companyId, fyId: ctx.fyId, ledgerPeriod: ctx.period, type: 'PENDING_ADJUSTMENT', subtype: 'PENDADJ', bookId: book.id,
      seq, number, date: q.date, status: 'POSTED', partyId: q.partyId, costCenterId: q.costCenterId ?? null, netAmount: String(total), amount: String(total), remark: q.remark || null, extra,
      createdById: ctx.userId, updatedById: ctx.userId } as never).returning();
    vid = v.id;
  } else {
    await ctx.db.update(vouchers).set({ date: q.date, partyId: q.partyId, bookId: book.id, costCenterId: q.costCenterId ?? null, netAmount: String(total), amount: String(total), remark: q.remark || null, extra, updatedById: ctx.userId, updatedAt: new Date() } as never).where(eq(vouchers.id, id));
    await ctx.db.delete(billAllocations).where(eq(billAllocations.voucherId, id));
  }
  await ctx.db.insert(billAllocations).values(rows.map((r) => ({ companyId: ctx.companyId, voucherId: vid!, billId: r.billId, amount: Math.abs(r.amount), kind: 'PENDING', date: q.date, partyId: q.partyId, ledgerPeriod: ctx.period, extra: { adjType: q.type } })) as never);
  const [v] = await ctx.db.select({ number: vouchers.number }).from(vouchers).where(eq(vouchers.id, vid!));
  await audit(ctx, 'pending-adjustments', vid!, id ? 'UPDATE' : 'CREATE', `Pending bill adjustment ${v.number} ${id ? 'updated' : 'created'}`);
  return { id: vid!, number: v.number, message: `Bill Save Successfully With No. : - ${v.number}` };
}
export const save = (ctx: Ctx, raw: unknown) => write(ctx, raw);
export async function update(ctx: Ctx, id: number, raw: unknown) {
  const v = await mine(ctx, id); const d = String(v.date).slice(0, 10);
  await assertWritableFy(ctx, d); await assertNotLocked(ctx, v.bookId, 'PENDING_ADJUSTMENT', d);
  return write(ctx, raw, id);
}

async function mine(ctx: Ctx, id: number) {
  const [v] = await ctx.db.select().from(vouchers).where(and(eq(vouchers.id, id), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'PENDING_ADJUSTMENT')));
  if (!v) throw notFound('Pending bill adjustment');
  if (v.ledgerPeriod !== ctx.period) throw conflict('You can not edit Voucher No. Because It was saved into diff prev year.');
  return v;
}

/** old FIllControl */
export async function open(ctx: Ctx, id: number) {
  const [v] = await ctx.db.select().from(vouchers).where(and(eq(vouchers.id, id), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'PENDING_ADJUSTMENT')));
  if (!v) throw notFound('Pending bill adjustment');
  const x = (v.extra ?? {}) as Record<string, unknown>;
  // the Type: kept, else (an old entry) from the bills it adjusts
  let type = String(x.adjType ?? '');
  if (!type) {
    const r = await ctx.db.execute<{ t: string }>(sql`select b.type as t from bill_allocations a join vouchers b on b.id = a.bill_id where a.voucher_id = ${id} limit 1`);
    const t = r.rows[0]?.t; type = Object.entries(ADJ_TYPES).find(([, k]) => k.includes(String(t)))?.[0] ?? 'DBNT';
  }
  const [p] = v.partyId ? await ctx.db.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, v.partyId)) : [];
  const rows = v.partyId ? (await bills(ctx, { type, partyId: v.partyId, date: d10(v.date)!, id })).rows : [];
  // a bill of an old entry not of this Type still shows
  const al = await ctx.db.execute<Record<string, unknown>>(sql`select a.bill_id, a.amount, b.number, b.date, b.net_amount from bill_allocations a join vouchers b on b.id = a.bill_id where a.voucher_id = ${id}`);
  for (const a of al.rows) if (!rows.some((r) => r.billId === Number(a.bill_id))) rows.push({ billId: Number(a.bill_id), type: '', billNo: String(a.number), billDate: d10(a.date), net: n(a.net_amount), paid: 0, pending: 0, qty: 0, broker: '', book: '', crDays: 0, diffDays: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, chk: true, amount: n(a.amount) });
  const by = v.updatedById ?? v.createdById;
  const user = by ? (await ctx.db.execute<{ name: string }>(sql`select coalesce(name, email) as name from users where id = ${by}`)).rows[0]?.name : null;
  return { id: v.id, number: v.number, date: d10(v.date), bookId: v.bookId, costCenterId: v.costCenterId, partyId: v.partyId, partyName: p?.name ?? '', type, basedOn: String(x.basedOn ?? ''), remark: v.remark ?? '',
    adjBillNo: String(x.adjBillNo ?? rows.filter((r) => r.chk).map((r) => r.billNo).join(',')), amount: n(v.netAmount), rows: rows.filter((r) => r.chk).concat(rows.filter((r) => !r.chk)),
    sameYear: v.ledgerPeriod === ctx.period, user, updatedAt: v.updatedAt };
}

export async function remove(ctx: Ctx, id: number) {
  requireRole(ctx, [...WRITE], 'delete a pending bill adjustment');
  const v = await mine(ctx, id);
  await assertWritableFy(ctx, String(v.date).slice(0, 10));
  await assertNotLocked(ctx, v.bookId, 'PENDING_ADJUSTMENT', String(v.date).slice(0, 10));
  await ctx.db.delete(billAllocations).where(eq(billAllocations.voucherId, id));
  await ctx.db.delete(vouchers).where(eq(vouchers.id, id));
  await audit(ctx, 'pending-adjustments', id, 'DELETE', `Pending bill adjustment ${v.number} deleted`, { number: v.number });
  return { ok: true, message: `Bill Deleted Successfully With No. :- ${v.number}` };
}

/** S&how Record (old ShowDateWise of the book) */
export async function list(ctx: Ctx, raw: unknown) {
  const q = z.object({ bookId: z.coerce.number().int().positive().optional(), from: iso.optional(), to: iso.optional() }).parse(raw ?? {});
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.id, v.number, v.date, v.net_amount as amount, p.name as party, v.extra->>'adjType' as type, v.extra->>'basedOn' as "basedOn", v.remark
    from vouchers v left join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and v.type = 'PENDING_ADJUSTMENT' and v.ledger_period = ${ctx.period}
      ${q.bookId ? sql`and v.book_id = ${q.bookId}` : sql``} ${q.from ? sql`and v.date >= ${q.from}` : sql``} ${q.to ? sql`and v.date <= ${q.to}` : sql``}
    order by v.date, v.seq, v.id limit 5000`);
  return res.rows.map((r) => ({ id: Number(r.id), number: String(r.number), date: d10(r.date), amount: n(r.amount), party: String(r.party ?? ''), type: String(r.type ?? ''), basedOn: String(r.basedOn ?? ''), remark: String(r.remark ?? '') }));
}

/** |< < > >| of the book */
export async function nav(ctx: Ctx, raw: unknown) {
  const q = z.object({ bookId: z.coerce.number().int().positive(), id: z.coerce.number().int().positive().optional(), dir: z.enum(['first', 'prev', 'next', 'last']) }).parse(raw);
  const base = and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'PENDING_ADJUSTMENT'), eq(vouchers.ledgerPeriod, ctx.period), eq(vouchers.bookId, q.bookId));
  const cur = q.id ? (await ctx.db.select({ date: vouchers.date, id: vouchers.id }).from(vouchers).where(eq(vouchers.id, q.id)))[0] : undefined;
  const fwd = q.dir === 'first' || q.dir === 'next';
  const cond = cur && (q.dir === 'prev' || q.dir === 'next') ? and(base, q.dir === 'next' ? sql`(${vouchers.date}, ${vouchers.id}) > (${cur.date}, ${cur.id})` : sql`(${vouchers.date}, ${vouchers.id}) < (${cur.date}, ${cur.id})`) : base;
  const [r] = await ctx.db.select({ id: vouchers.id }).from(vouchers).where(cond).orderBy(fwd ? asc(vouchers.date) : desc(vouchers.date), fwd ? asc(vouchers.id) : desc(vouchers.id)).limit(1);
  return { id: r ? r.id : null };
}

export async function meta(ctx: Ctx) {
  const bk = await ctx.db.select({ id: books.id, name: books.name }).from(books).where(and(eq(books.voucherType, 'PENDING_ADJUSTMENT'), usableBooks(ctx.companyId, ctx.mcId))).orderBy(asc(books.name));
  return { books: bk, types: Object.keys(ADJ_TYPES), basedOn: BASED_ON };
}
