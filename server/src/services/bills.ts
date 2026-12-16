/**
 * Bill-wise outstanding, the same way the old software computed it:
 *   pending = bill amount − everything settled against it in the same books (ledger period):
 *   receipts / payments, journals, debit / credit notes, returns, TDS, and amounts paid before the
 *   books began. A bill carried forward into the next books (carried_to_period) is outstanding there too.
 */
import { sql } from 'drizzle-orm';

type P = { period: number };
const raw = (s: string) => sql.raw(s);

/** the bill belongs to the outstanding of this ledger period */
export const billInPeriod = (ctx: P, v = 'v') => raw(`(${v}.ledger_period = ${Number(ctx.period)} or ${v}.carried_to_period = ${Number(ctx.period)})`);

/** the Add/Less notes a receipt / payment made (new: extra.fromVoucherId; migrated: the old JV codes it kept) —
 *  left out with it while it is being edited, since saving it makes them again */
const notesBy = (id: number) => sql`select n.id from vouchers n where n.type in ('CREDIT_NOTE', 'DEBIT_NOTE') and ((n.extra->>'fromVoucherId') = ${String(id)}
  or split_part(n.legacy_code, '/', 1) in (select d->>'Rec_JV' from vouchers r, jsonb_array_elements(case when jsonb_typeof(r.extra->'deductions') = 'array' then r.extra->'deductions' else '[]'::jsonb end) d
    where r.id = ${id}) and n.company_id = (select company_id from vouchers where id = ${id}))`;

/** amount settled on the bill within this period. A Pending Bill Adjustment settles the bill as the old OTHERBILL
 *  adjustment did; on a copy that carries no amount (the posting of an old auto debit note, whose bill is the interest
 *  note) it settles nothing */
export const settledSql = (ctx: P, v = 'v', o: { asOn?: string; excludeVoucherId?: number } = {}) => sql`coalesce((select sum(a.amount) from bill_allocations a
  where a.bill_id = ${raw(v)}.id and a.ledger_period = ${Number(ctx.period)} and (a.kind is distinct from 'PENDING' or ${raw(v)}.net_amount <> 0)
  ${o.asOn ? sql`and a.date <= ${o.asOn}` : sql``} ${o.excludeVoucherId ? sql`and a.voucher_id is distinct from ${o.excludeVoucherId} and a.voucher_id not in (${notesBy(o.excludeVoucherId)})` : sql``}), 0)`;

/** pending amount of the bill within this period */
export const pendingSql = (ctx: P, v = 'v', o: { asOn?: string; excludeVoucherId?: number } = {}) => sql`(${raw(v)}.net_amount - ${settledSql(ctx, v, o)})`;
