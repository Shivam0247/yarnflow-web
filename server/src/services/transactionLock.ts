/**
 * Transaction Lock, as the old FrmTransactionLock (TrnLockMst): a period of the company is locked for the transaction
 * types ticked; no entry of a book of such a type can then be inserted, updated or deleted with a date in the period
 * (old check: "SELECT Count(*) FROM TrnLockMst WHERE date >= TLOC_StDt and date <= TLOC_EndDt and TLOC_Selected = 1 and
 * CompCode = … AND TLOC_Type = Bok_TraType"). The screen lists the locked periods of the year; picking one shows its
 * types; Save replaces the period's types, Delete removes the period. A year closed by the Year End Process is the
 * financial year's own lock.
 */
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { books, transactionLocks, auditLogs } from '../db/schema.js';
import { locked, unprocessable } from '../lib/errors.js';
import type { Ctx } from './context.js';
import { requireRole } from './context.js';
import { loadFy } from './documents.js';
import { TRAN_TYPES } from './tranTypes.js';

/** the old transaction type of a document type, for a book that has none of its own (books made here) */
const TYPE_OF: Record<string, number> = {
  SALE_BILL: 0, PURCHASE_BILL: 1, SALE_RETURN: 2, PURCHASE_RETURN: 3, GENERAL_PURCHASE: 13, SALES_ORDER: 15, PURCHASE_ORDER: 16,
  DEBIT_NOTE: 19, INTEREST_DEBIT_NOTE: 19, CREDIT_NOTE: 20, JOURNAL: 22, RECEIPT: 24, RECEIPT_RETURN: 25, PAYMENT: 26, PAYMENT_RETURN: 27,
  GENERAL_SALE: 52, GENERAL_PURCHASE_RETURN: 62, DISPATCH_SCHEDULE: 79, PENDING_ADJUSTMENT: 115, GENERAL_SALE_RETURN: 148
};
export const LOCK_MSG = 'Period has been locked. So, you can not update, delete or insert entries. Please contact your administrator.';

export async function tranTypeOf(ctx: Ctx, bookId: number | null | undefined, voucherType: string) {
  if (bookId) {
    const [b] = await ctx.db.select({ extra: books.extra }).from(books).where(eq(books.id, bookId));
    const t = (b?.extra as Record<string, unknown> | null)?.Bok_TraType;
    if (t !== undefined && t !== null && String(t).trim() !== '' && Number.isFinite(Number(t))) return Number(t);
  }
  return TYPE_OF[voucherType] ?? null;
}

/** refuse an insert / update / delete of an entry dated in a locked period of its type */
export async function assertNotLocked(ctx: Ctx, bookId: number | null | undefined, voucherType: string, date: string) {
  const t = await tranTypeOf(ctx, bookId, voucherType);
  if (t === null) return;
  const [hit] = (await ctx.db.execute<{ n: number }>(sql`select 1 as n from transaction_locks
    where company_id = ${ctx.companyId} and tran_type = ${t} and ${date}::date between start_date and end_date limit 1`)).rows;
  if (hit) throw locked(LOCK_MSG);
}

const dmy = (s: string) => String(s).slice(0, 10).split('-').reverse().join('-');

/** the locked periods of the year (old "Locked Period List") */
export async function list(ctx: Ctx) {
  const fy = await loadFy(ctx);
  const rows = (await ctx.db.execute<{ start: string; end: string; n: number }>(sql`
    select start_date::text as start, end_date::text as end, count(*)::int as n from transaction_locks
    where company_id = ${ctx.companyId} and start_date >= ${fy.startDate} and end_date <= ${fy.endDate}
    group by 1, 2 order by 1, 2`)).rows;
  return { fy: { label: fy.label, startDate: fy.startDate, endDate: fy.endDate, yearEnd: !!fy.isLocked }, periods: rows.map((r) => ({ start: r.start, end: r.end, types: r.n })) };
}

/** every transaction type with its tick for a period (old Entry Detail grid) */
export async function detail(ctx: Ctx, q: { start?: string; end?: string }) {
  const on = new Set<number>();
  if (q.start && q.end) {
    const rows = await ctx.db.select({ t: transactionLocks.tranType }).from(transactionLocks)
      .where(and(eq(transactionLocks.companyId, ctx.companyId), eq(transactionLocks.startDate, q.start), eq(transactionLocks.endDate, q.end)));
    rows.forEach((r) => on.add(r.t));
  }
  const types = [...TRAN_TYPES].sort((a, b) => a.group.localeCompare(b.group) || a.id - b.id)
    .map((t) => ({ id: t.id, name: t.name, account: t.group || t.name, selected: on.has(t.id) }));
  return { types };
}

const saveSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  oldStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), oldEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  types: z.array(z.number().int().min(0)).max(500)
});

async function periodChecks(ctx: Ctx, start: string, end: string) {
  const fy = await loadFy(ctx);
  if (fy.isLocked) throw locked(`Year End Is Done For Period ${fy.label} Due To Can Not Edit`);
  for (const d of [start, end]) if (d < fy.startDate || d > fy.endDate) throw unprocessable(`Please Enter Date Between ${dmy(fy.startDate)} TO ${dmy(fy.endDate)}`);
  if (end < start) throw unprocessable('End Date should not be less than Start Date');
  return fy;
}

export async function save(ctx: Ctx, body: unknown) {
  requireRole(ctx, ['ADMIN'], 'lock transactions');
  const q = saveSchema.parse(body);
  await periodChecks(ctx, q.start, q.end);
  const known = new Set(TRAN_TYPES.map((t) => t.id));
  const types = [...new Set(q.types)].filter((t) => known.has(t));
  if (!types.length) throw unprocessable('Please Select Any One Entry Type..!!');
  await ctx.db.transaction(async (tx) => {
    // old Save: delete the period, insert its ticked types
    for (const [s, e] of [[q.start, q.end], ...(q.oldStart && q.oldEnd ? [[q.oldStart, q.oldEnd]] : [])])
      await tx.delete(transactionLocks).where(and(eq(transactionLocks.companyId, ctx.companyId), eq(transactionLocks.startDate, s), eq(transactionLocks.endDate, e)));
    await tx.insert(transactionLocks).values(types.map((t) => ({ companyId: ctx.companyId, startDate: q.start, endDate: q.end, tranType: t, createdById: ctx.userId })));
    await tx.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'transaction_locks', entityId: 0, action: 'ACTION', summary: `Transaction lock ${dmy(q.start)} to ${dmy(q.end)}: ${types.length} types` });
  });
  return { message: 'Save Successfully...', types: types.length };
}

export async function remove(ctx: Ctx, q: { start?: string; end?: string }) {
  requireRole(ctx, ['ADMIN'], 'unlock transactions');
  const p = z.object({ start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(q);
  const fy = await loadFy(ctx);
  if (fy.isLocked) throw locked(`Year End Is Done For Period ${fy.label} Due To Can Not Edit`);
  const r = await ctx.db.delete(transactionLocks).where(and(eq(transactionLocks.companyId, ctx.companyId), eq(transactionLocks.startDate, p.start), eq(transactionLocks.endDate, p.end))).returning({ id: transactionLocks.id });
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'transaction_locks', entityId: 0, action: 'ACTION', summary: `Transaction lock ${dmy(p.start)} to ${dmy(p.end)} removed` });
  return { message: 'Delete Successfully...', removed: r.length };
}
