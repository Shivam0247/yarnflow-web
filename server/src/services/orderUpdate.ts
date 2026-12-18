/**
 * Sales order → "Update Broker To All Transaction" / "Update Sale Person To All Transaction" / "Update Crdays To All
 * Transaction" (old FrmOrderGst menu → FrmPasswordVerify → FrmWayBillInfo): the order's broker, sales person or credit
 * days is written to the order and to every dispatch challan and sale bill made from it dated in Transaction From – To
 * (old: SalesChallanMst / SalesMst / PurchaseMst / GrnMst / DispatchMst by the order code, and the order itself).
 * Credit days also move each document's due date. Logged as the old "Updated Data To All Transation".
 */
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { auditLogs, users } from '../db/schema.js';
import { notFound, unprocessable } from '../lib/errors.js';
import type { Ctx } from './context.js';
import { requireRole } from './context.js';

const schema = z.object({
  field: z.enum(['broker', 'salesPerson', 'creditDays']), value: z.coerce.number().int().min(0),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), password: z.string().max(200).optional()
});
const dmy = (s: string) => s.split('-').reverse().join('/');

export async function updateAll(ctx: Ctx, orderId: number, raw: unknown) {
  requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'update all transactions');
  const q = schema.parse(raw);
  const [o] = (await ctx.db.execute<{ id: number; number: string; legacy_code: string | null }>(sql`select id, number, legacy_code from vouchers where id = ${orderId} and company_id = ${ctx.companyId} and type = 'SALES_ORDER'`)).rows;
  if (!o) throw notFound('Sales order not found');
  // old FrmPasswordVerify
  const [u] = await ctx.db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId));
  if (!q.password || !u || !(await bcrypt.compare(q.password, u.hash))) throw unprocessable('Invalid Password');
  let label = '';
  if (q.field === 'broker') {
    if (!q.value) throw unprocessable('Please Select Broker');
    const [b] = (await ctx.db.execute<{ name: string }>(sql`select name from persons where id = ${q.value}`)).rows; if (!b) throw unprocessable('Please Select Broker'); label = 'Broker :' + b.name;
  } else if (q.field === 'salesPerson') {
    if (!q.value) throw unprocessable('Please Select Sales Perosn');
    const [b] = (await ctx.db.execute<{ name: string }>(sql`select name from persons where id = ${q.value}`)).rows; if (!b) throw unprocessable('Please Select Sales Perosn'); label = 'Sales Person :' + b.name;
  } else { if (!q.value) throw unprocessable('Please Enter CrDays'); label = 'Credit Days :' + q.value; }
  const set = q.field === 'broker' ? sql`broker_id = ${q.value}` : q.field === 'salesPerson' ? sql`sales_person_id = ${q.value}`
    : sql`credit_days = ${q.value}, due_date = date + ${q.value}::int`;
  const docs = await ctx.db.execute<{ id: number }>(sql`
    update vouchers v set ${set}, updated_at = now()
    where v.company_id = ${ctx.companyId} and v.type in ('DISPATCH_SCHEDULE', 'SALE_BILL', 'PURCHASE_BILL') and v.date between ${q.from} and ${q.to}
      and exists (select 1 from voucher_lines l where l.voucher_id = v.id and (
        l.order_line_id in (select ol.id from voucher_lines ol where ol.voucher_id = ${o.id})
        or l.source_line_id in (select ol.id from voucher_lines ol where ol.voucher_id = ${o.id})
        ${o.legacy_code ? sql`or (l.extra ? 'orderCode' and l.extra->>'orderCode' = ${o.legacy_code})` : sql``}))
    returning v.id`);
  await ctx.db.execute(sql`update vouchers set ${set}, updated_at = now() where id = ${o.id}`);
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'vouchers', entityId: o.id, action: 'UPDATE',
    summary: `Updated Data To All Transation\n${label} Updated To Sale/Purchase Bill And Challan/Order/GRN Transaction By Order No:${o.number} Date = ${dmy(q.from)} To ${dmy(q.to)}` });
  return { message: 'Updated Successfully...', documents: docs.rows.length };
}
