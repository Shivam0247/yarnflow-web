/**
 * The Sales app works over the whole group at once: a customer's sauda can be booked in any company of the group
 * (the Customer app books it in the company the firm last dealt with), so a sales person sees every company's orders,
 * books and stock together and never picks a company.
 *
 * "The group" for a user = the companies sharing the signed-in company's masters (accounts, items, rates) that the
 * user may open (ERP › Users › companies). Each company keeps its own books: figures are worked out company by
 * company, in that company's current financial year, and added up here.
 */
import { sql, type SQL } from 'drizzle-orm';
import { forbidden } from '../lib/errors.js';
import { memo } from '../lib/cache.js';
import { periodOf, type Ctx } from './context.js';
import * as rep from './reports.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export type Co = { id: number; name: string; fyId: number; start: string };

/** the group's companies the user may open, the main company first, each in its current financial year */
export function cosOf(ctx: Ctx): Promise<Co[]> {
  const t = today();
  return memo(`salescos|${ctx.userId}|${ctx.mcId}|${t}`, 300_000, async () => (await ctx.db.execute<Row>(sql`
    select c.id, c.name, f.id as "fyId", f.start_date::text as start
    from companies c join user_companies uc on uc.company_id = c.id and uc.user_id = ${ctx.userId}
      join lateral (select id, start_date from financial_years where company_id = c.id
        order by (start_date <= ${t} and end_date >= ${t}) desc, start_date desc limit 1) f on true
    where coalesce(c.master_company_id, c.id) = ${ctx.mcId}
    order by (c.id = ${ctx.mcId}) desc, c.id`)).rows.map((r) => ({ id: Number(r.id), name: S(r.name), fyId: Number(r.fyId), start: S(r.start) })), { masters: true });
}

/** `col in (…the user's companies…)`, for a where clause */
export async function inCos(ctx: Ctx, col: string): Promise<SQL> {
  const ids = (await cosOf(ctx)).map((c) => c.id);
  return sql.raw(`${col} in (${(ids.length ? ids : [ctx.companyId]).join(',')})`);
}

/** the request's context moved to one company of the group (its current year), e.g. to approve an order booked there */
export async function ctxOn(ctx: Ctx, companyId: number): Promise<Ctx> {
  if (companyId === ctx.companyId) return ctx;
  const co = (await cosOf(ctx)).find((c) => c.id === companyId);
  if (!co) throw forbidden('You do not have access to the company of this document');
  return { ...ctx, companyId: co.id, fyId: co.fyId, period: periodOf(co.start) };
}

/** the companies whose books have these parties (an entry with an amount); the whole group when no parties are named */
async function booksOf(ctx: Ctx, partyIds?: number[]) {
  const cos = await cosOf(ctx);
  if (!partyIds) return cos;
  if (!partyIds.length) return [];
  const used = new Set((await ctx.db.execute<Row>(sql`select distinct company_id as id from ledger_entries
    where account_id in ${sql.raw('(' + [...new Set(partyIds.map(Number))].join(',') + ')')} and (debit <> 0 or credit <> 0)
      and ${await inCos(ctx, 'company_id')}`)).rows.map((r) => Number(r.id)));
  return cos.filter((c) => used.has(c.id));
}

type Party = Row & { partyId: number; net: number; overdue: number; billsPending: number; onAccount: number; maxDays: number; bills: number; creditLimit: number;
  lastPayment: string | null; buckets: number[]; overLimit: boolean };

/**
 * Bill-wise receivable outstanding over every company of the group: the parties' balances added up, their bills
 * side by side (each bill keeps its companyId). Some parties: only the companies that have them in their books;
 * none named: the whole group, from each company's shared outstanding (kept until the next save).
 */
export async function outstanding(ctx: Ctx, opts: { partyIds?: number[]; overdueOnly?: boolean } = {}) {
  const cos = await booksOf(ctx, opts.partyIds);
  const each = await Promise.all(cos.map(async (co) => {
    const c = await ctxOn(ctx, co.id);
    const o = opts.partyIds ? await rep.outstanding(c, 'receivable', { partyIds: opts.partyIds, overdueOnly: opts.overdueOnly })
      : await rep.outstandingAsOn(c, 'receivable', today());
    return { co, o };
  }));
  const parties = new Map<number, Party>();
  const seen = new Map<number, number>();
  const bills: Row[] = [];
  for (const { co, o } of each) {
    for (const b of o.bills as Row[]) {
      if (opts.overdueOnly && !(N(b.overdueDays) > 0 && N(b.pending) > 0)) continue;
      bills.push({ ...b, companyId: co.id });
    }
    for (const p of o.parties as Row[]) {
      const id = Number(p.partyId);
      seen.set(id, (seen.get(id) ?? 0) + 1);
      const e = parties.get(id);
      if (!e) { parties.set(id, { ...(p as Party), buckets: [...(p.buckets as number[])] }); continue; }
      e.net = r2(e.net + N(p.net));
      e.overdue = r2(e.overdue + N(p.overdue));
      e.billsPending = r2(e.billsPending + N(p.billsPending));
      e.onAccount = r2(e.onAccount + N(p.onAccount));
      e.bills += N(p.bills);
      e.maxDays = Math.max(e.maxDays, N(p.maxDays));
      e.buckets = e.buckets.map((x, i) => r2(x + N((p.buckets as number[])[i])));
      if (p.lastPayment && (!e.lastPayment || S(p.lastPayment) > S(e.lastPayment))) e.lastPayment = S(p.lastPayment);
    }
  }
  // a party's opening on its master record is in every company's balance: it counts once
  const twice = [...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  if (twice.length) {
    const op = (await ctx.db.execute<Row>(sql`select id, case when opening_type = 'DR' then opening_balance else -opening_balance end as o from accounts
      where id in ${sql.raw('(' + twice.join(',') + ')')} and opening_balance <> 0`)).rows;
    for (const r of op) {
      const e = parties.get(Number(r.id))!;
      const extra = N(r.o) * ((seen.get(Number(r.id)) ?? 1) - 1);
      e.net = r2(e.net - extra);
      e.onAccount = r2(e.onAccount - extra);
    }
  }
  const list = [...parties.values()].map((p) => ({ ...p, overLimit: p.creditLimit > 0 && p.net > p.creditLimit }));
  return { parties: list, bills };
}

/** a party's balance in every company, added up (opening + entries of each company's current year) */
export async function balances(ctx: Ctx, ids: number[]) {
  const m = new Map<number, number>();
  if (!ids.length) return m;
  const cos = await cosOf(ctx);
  const each = sql.join(cos.map((c) => sql`(e.company_id = ${c.id} and e.ledger_period = ${periodOf(c.start)})`), sql` or `);
  const b = await ctx.db.execute<Row>(sql`
    select a.id, (case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end)
      + coalesce((select sum(e.debit - e.credit) from ledger_entries e where e.account_id = a.id and (${each})), 0) as bal
    from accounts a where a.company_id = ${ctx.mcId} and a.id in ${sql.raw('(' + [...new Set(ids)].map(Number).join(',') + ')')}`);
  for (const r of b.rows) m.set(Number(r.id), r2(N(r.bal)));
  return m;
}

/** a party's ledger over every company that has it in its books (this financial year), entries in date order */
export async function ledger(ctx: Ctx, partyId: number) {
  const cos = await booksOf(ctx, [partyId]);
  const each = await Promise.all((cos.length ? cos : (await cosOf(ctx)).slice(0, 1)).map(async (co) => ({ co, l: await rep.ledger(await ctxOn(ctx, co.id), partyId) })));
  const signed = (amt: number, type: unknown) => (type === 'CR' ? -amt : amt);
  const op = (await ctx.db.execute<Row>(sql`select case when opening_type = 'DR' then opening_balance else -opening_balance end as o from accounts where id = ${partyId}`)).rows[0];
  // the master opening is in each company's opening: once
  let bal = r2(each.reduce((s, { l }) => s + signed(N(l.opening), l.openingType), 0) - N(op?.o) * Math.max(0, each.length - 1));
  const opening = bal;
  const entries = each.flatMap(({ co, l }) => (l.entries as Row[]).map((e): Row => ({ ...e, companyId: co.id })))
    .sort((a, b) => S(a.date).localeCompare(S(b.date)) || N(a.voucherId) - N(b.voucherId) || N(a.id) - N(b.id))
    .map((e): Row => {
      bal = r2(bal + N(e.debit) - N(e.credit));
      return { ...e, balance: Math.abs(bal), balanceType: bal >= 0 ? 'DR' : 'CR' };
    });
  const dr = r2(entries.reduce((s, e) => s + N(e.debit), 0)), cr = r2(entries.reduce((s, e) => s + N(e.credit), 0));
  const close = r2(opening + dr - cr);
  return { opening: Math.abs(opening), openingType: opening >= 0 ? 'DR' : 'CR', entries, totalDebit: dr, totalCredit: cr, closing: Math.abs(close), closingType: close >= 0 ? 'DR' : 'CR' };
}
