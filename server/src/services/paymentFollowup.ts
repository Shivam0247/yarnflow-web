/**
 * Payment Followup as the old FrmPaymentFollowupList / FrmPaymentFollowupEntry (Bank menu › Payment Followup Entry,
 * Ftype PAYFOLLOWUP, PaymentFollowUpMst; old PaymentFolloupHelper).
 *
 * List (old GetFollowUpList): the parties of the group (Sale: Sundry Debtors, Purchase: Sundry Creditors) whose
 * ledger balance is more than 0 (old PBALANCE — company-wise, or all the companies together when "Company Wise Party
 * Balance Not Req?" is ticked), with the party's details, the company's Cr Days / Cr Limit / Lock Days (old
 * ObjectMapMst), the Due Days of its oldest pending sale bill / debit note (old GetOutStandingDueDays) and the party's
 * last follow-up of the Status chosen (the one with the highest Fl_CountNo).
 * Entry: Followup Id (one series), Party, FollowUp Dt, Description, Followup User, Next Followup Days / Date, the
 * party's open follow-ups so far, Status OPEN / CLOSE and the Close Date; the grid shows the party's follow-ups.
 */
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, paymentFollowups } from '../db/schema.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { memo } from '../lib/cache.js';
import { requireRole, type Ctx } from './context.js';
import { audit } from './documents.js';

const WRITE = ['ADMIN', 'ACCOUNTANT', 'SALES', 'PURCHASE'] as const;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function groupCompanies(ctx: Ctx) {
  const r = await ctx.db.execute<{ id: number; name: string; short: string }>(sql`
    select id, name, coalesce(short_name, '') as short from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId} order by id`);
  return r.rows.map((x) => ({ id: Number(x.id), name: String(x.name), short: String(x.short) }));
}

/** old GetFollowUpList(Status, Group, …, CompanyWise, CompanyCode) */
/** worked out once until the next save (the list reads every party's bills and receipts) */
export const list = (ctx: Ctx, raw: unknown) => memo('pfl|' + [ctx.companyId, ctx.mcId, ctx.period].join('|') + '|' + JSON.stringify(raw ?? {}), 300_000, () => listNow(ctx, raw));
export async function listNow(ctx: Ctx, raw: unknown) {
  const q = z.object({ status: z.enum(['OPEN', 'CLOSE']).default('OPEN'), group: z.enum(['Sale', 'Purchase']).default('Sale'), companyWise: z.enum(['0', '1']).default('1') }).parse(raw ?? {});
  const kind = q.group === 'Sale' ? 'CUSTOMER' : 'SUPPLIER';
  const cos = await groupCompanies(ctx);
  const ids = cos.map((c) => c.id).join(',');
  const cw = q.companyWise === '1';
  const on = today();
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    with bal as (
      select e.account_id, ${cw ? sql`e.company_id` : sql`${ctx.companyId}::int`} as company_id, round(sum(e.debit - e.credit), 2) as bal
      from ledger_entries e join accounts a on a.id = e.account_id
      where a.company_id = ${ctx.mcId} and a.kind = ${kind} and e.ledger_period = ${ctx.period} and e.company_id in ${sql.raw('(' + ids + ')')}
      group by 1, 2 having round(sum(e.debit - e.credit), 2) > 0
    ), fl as (
      select distinct on (f.party_id) f.party_id, f.id, f.no, f.date, f.description, f.next_date
      from payment_followups f where f.company_id = ${ctx.mcId} and f.status = ${q.status}
      order by f.party_id, f.count_no desc, f.no desc
    ), bv as (
      select v.id, v.party_id, v.company_id, v.date, v.net_amount from vouchers v
      where v.party_id in (select account_id from bal) and v.company_id in ${sql.raw('(' + ids + ')')}
        and v.type in ('SALE_BILL', 'GENERAL_SALE', 'DEBIT_NOTE', 'INTEREST_DEBIT_NOTE') and v.status <> 'CANCELLED' and v.net_amount <> 0
        and (v.ledger_period = ${ctx.period} or v.carried_to_period = ${ctx.period}) and v.date <= ${on}
    ), st as (
      select x.bill_id, sum(x.amount) as s from bill_allocations x join bv on bv.id = x.bill_id
      where x.ledger_period = ${ctx.period} and (x.date is null or x.date <= ${on}) group by 1
    ), bills as (
      select bv.party_id, bv.company_id, max(${on}::date - bv.date) as due
      from bv left join st on st.bill_id = bv.id where round(bv.net_amount - coalesce(st.s, 0), 2) <> 0
      group by 1, 2
    )
    select b.account_id as "partyId", b.company_id as "companyId", b.bal, a.code, a.legacy_code as "legacyCode", a.extra->>'P_Id' as "pId", a.name,
      coalesce(pg.name, '') as "partyGroup", a.party_group_id as "partyGroupId", coalesce(br.name, '') as broker, coalesce(cp.name, '') as collector,
      coalesce(sp.name, '') as "salesPerson", coalesce(ac.credit_days, 0) as "crDays", coalesce(ac.credit_limit, 0) as "crLimit", coalesce(ac.lock_days, 0) as "lockDays",
      concat_ws(', ', nullif(a.address1, ''), nullif(a.address2, '')) as address, coalesce(a.mobile, '') as mobile, coalesce(a.gstin, '') as gstin,
      coalesce(a.area, '') as area, coalesce(a.city, '') as city, coalesce(a.state, '') as state, g.name as "accountHead",
      fl.id as "flId", fl.no as "flNo", fl.date as "lastDate", fl.description as "lastDesc", fl.next_date as "nextDate", coalesce(bl.due, 0) as "dueDays"
    from bal b join accounts a on a.id = b.account_id join account_groups g on g.id = a.group_id
    left join persons pg on pg.id = a.party_group_id left join persons br on br.id = a.broker_id
    left join persons cp on cp.id = a.collection_person_id left join persons sp on sp.id = a.sales_person_id
    left join account_companies ac on ac.account_id = a.id and ac.company_id = b.company_id
    left join fl on fl.party_id = a.id
    left join bills bl on bl.party_id = a.id and bl.company_id = b.company_id
    order by a.name, b.company_id`);
  const cn = new Map(cos.map((c) => [c.id, c]));
  return {
    rows: res.rows.map((r) => ({
      partyId: Number(r.partyId), companyId: Number(r.companyId), company: cn.get(Number(r.companyId))?.name ?? '', companyShort: cn.get(Number(r.companyId))?.short ?? '',
      code: String(r.legacyCode ?? r.code ?? ''), pId: r.pId ? Number(r.pId) : null, name: String(r.name), partyGroup: String(r.partyGroup), partyGroupId: r.partyGroupId ? Number(r.partyGroupId) : null,
      broker: String(r.broker), collector: String(r.collector), salesPerson: String(r.salesPerson), crDays: n(r.crDays), crLimit: n(r.crLimit), lockDays: n(r.lockDays),
      address: String(r.address ?? ''), mobile: String(r.mobile), gstin: String(r.gstin), area: String(r.area), city: String(r.city), state: String(r.state), accountHead: String(r.accountHead ?? ''),
      legBal: r2(n(r.bal)), flId: r.flId ? Number(r.flId) : null, flNo: r.flNo ? Number(r.flNo) : null, lastDate: d10(r.lastDate), lastDesc: String(r.lastDesc ?? ''), nextDate: d10(r.nextDate), dueDays: n(r.dueDays)
    }))
  };
}

/** old GetAutoNo: the party's OPEN follow-ups + 1 */
async function countOf(ctx: Ctx, partyId: number, exceptId?: number) {
  const r = await ctx.db.execute<{ m: number }>(sql`select coalesce(max(count_no), 0) as m from payment_followups
    where company_id = ${ctx.mcId} and party_id = ${partyId} and status = 'OPEN' ${exceptId ? sql`and id <> ${exceptId}` : sql``}`);
  return Number(r.rows[0].m) + 1;
}
async function nextNo(ctx: Ctx) {
  const r = await ctx.db.execute<{ m: number }>(sql`select coalesce(max(no), 0) as m from payment_followups where company_id = ${ctx.mcId}`);
  return Number(r.rows[0].m) + 1;
}

/** the entry's lookups: the next Followup Id, the users (old user_login), and for a party its count and follow-ups */
export async function meta(ctx: Ctx, raw: unknown) {
  const q = z.object({ partyId: z.coerce.number().int().positive().optional() }).parse(raw ?? {});
  const users = await ctx.db.execute<{ id: number; name: string }>(sql`select id, name from users order by name`);
  return { nextNo: await nextNo(ctx), users: users.rows.map((u) => ({ id: Number(u.id), name: String(u.name) })), userId: ctx.userId,
    done: q.partyId ? (await countOf(ctx, q.partyId)) - 1 : 0, history: await history(ctx, q.partyId) };
}

/** old GetFollowpUpShowList: the party's follow-ups (every one when no party) */
export async function history(ctx: Ctx, partyId?: number) {
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select f.id, f.no, f.party_id as "partyId", a.name as party, f.date, f.description, u.name as "user", f.next_days as "nextDays", f.next_date as "nextDate",
      f.count_no as "countNo", f.status, f.close_date as "closeDate", coalesce(cp.name, '') as collector
    from payment_followups f join accounts a on a.id = f.party_id left join users u on u.id = f.user_id left join persons cp on cp.id = a.collection_person_id
    where f.company_id = ${ctx.mcId} ${partyId ? sql`and f.party_id = ${partyId}` : sql``}
    order by f.no`);
  return r.rows.map((x) => ({ id: Number(x.id), no: Number(x.no), partyId: Number(x.partyId), party: String(x.party), date: d10(x.date), description: String(x.description), user: String(x.user ?? ''),
    nextDays: n(x.nextDays), nextDate: d10(x.nextDate), countNo: n(x.countNo), status: String(x.status), closeDate: d10(x.closeDate), collector: String(x.collector) }));
}

/** old FillCcontrol */
export async function open(ctx: Ctx, id: number) {
  const [f] = await ctx.db.select().from(paymentFollowups).where(and(eq(paymentFollowups.id, id), eq(paymentFollowups.companyId, ctx.mcId)));
  if (!f) throw notFound('Follow-up');
  const [p] = await ctx.db.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, f.partyId));
  return { id: f.id, no: f.no, partyId: f.partyId, partyName: p?.name ?? '', date: f.date, description: f.description, userId: f.userId, nextDays: f.nextDays, nextDate: f.nextDate,
    countNo: f.countNo, status: f.status, closeDate: f.closeDate, side: f.side, done: (await countOf(ctx, f.partyId)) - 1, history: await history(ctx, f.partyId) };
}

const schema = z.object({
  partyId: z.coerce.number().int().positive().optional().nullable(), date: iso, description: z.string().max(4000).default(''),
  userId: z.coerce.number().int().positive().optional().nullable(), nextDays: z.coerce.number().int().min(0).max(3650).default(0), nextDate: iso.optional().nullable(),
  status: z.enum(['OPEN', 'CLOSE']).default('OPEN'), closeDate: iso.optional().nullable(), side: z.enum(['Sale', 'Purchase']).default('Sale')
});

/** old SaveFollowUpEntry (its checks in the old order) */
async function write(ctx: Ctx, raw: unknown, id?: number) {
  requireRole(ctx, [...WRITE], 'save a payment follow-up');
  const q = schema.parse(raw);
  if (!q.userId) throw unprocessable('Please Enter User');
  if (!q.partyId) throw unprocessable('Please Enter Party');
  if (!q.description.trim()) throw unprocessable('Please Enter Description');
  if (!q.nextDate) throw unprocessable('Please Enter Next Followup Date');
  const [p] = await ctx.db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.id, q.partyId), eq(accounts.companyId, ctx.mcId)));
  if (!p) throw unprocessable('Please Enter Party');
  const closeDate = q.status === 'CLOSE' ? q.closeDate ?? today() : null;
  const vals = { partyId: q.partyId, date: q.date, description: q.description, userId: q.userId, nextDays: q.nextDays, nextDate: q.nextDate, status: q.status, closeDate, side: q.side, updatedById: ctx.userId, updatedAt: new Date() };
  if (id) {
    const [old] = await ctx.db.select().from(paymentFollowups).where(and(eq(paymentFollowups.id, id), eq(paymentFollowups.companyId, ctx.mcId)));
    if (!old) throw notFound('Follow-up');
    // a follow-up moved to another party counts among that party's
    const countNo = old.partyId === q.partyId ? old.countNo : await countOf(ctx, q.partyId);
    await ctx.db.update(paymentFollowups).set({ ...vals, countNo }).where(eq(paymentFollowups.id, id));
    await audit(ctx, 'payment-followups', id, 'UPDATE', `Payment follow-up ${old.no} updated`);
    return { id, no: old.no, message: 'Record Updated Successfully' };
  }
  const no = await nextNo(ctx);
  const [f] = await ctx.db.insert(paymentFollowups).values({ ...vals, companyId: ctx.mcId, entryCompanyId: ctx.companyId, no, countNo: await countOf(ctx, q.partyId), createdById: ctx.userId }).returning();
  await audit(ctx, 'payment-followups', f.id, 'CREATE', `Payment follow-up ${no} created`);
  return { id: f.id, no, message: 'Record Saved Successfully' };
}
export const save = (ctx: Ctx, raw: unknown) => write(ctx, raw);
export const update = (ctx: Ctx, id: number, raw: unknown) => write(ctx, raw, id);

export async function remove(ctx: Ctx, id: number) {
  requireRole(ctx, [...WRITE], 'delete a payment follow-up');
  const [f] = await ctx.db.select().from(paymentFollowups).where(and(eq(paymentFollowups.id, id), eq(paymentFollowups.companyId, ctx.mcId)));
  if (!f) throw notFound('Follow-up');
  await ctx.db.delete(paymentFollowups).where(eq(paymentFollowups.id, id));
  await audit(ctx, 'payment-followups', id, 'DELETE', `Payment follow-up ${f.no} deleted`, { no: f.no, partyId: f.partyId, date: f.date, description: f.description });
  return { ok: true, message: 'Record Deleted Successfully' };
}

/** old BarBtnOpenFollowUp: Fl_Status OPEN, Close Date taken off */
export async function reopen(ctx: Ctx, id: number) {
  requireRole(ctx, [...WRITE], 'open a payment follow-up');
  const [f] = await ctx.db.select().from(paymentFollowups).where(and(eq(paymentFollowups.id, id), eq(paymentFollowups.companyId, ctx.mcId)));
  if (!f) throw notFound('Follow-up');
  await ctx.db.update(paymentFollowups).set({ status: 'OPEN', closeDate: null, updatedById: ctx.userId, updatedAt: new Date() }).where(eq(paymentFollowups.id, id));
  await audit(ctx, 'payment-followups', id, 'UPDATE', `Payment follow-up ${f.no} opened`);
  return { ok: true, message: 'Follow Up Open Sucessfully...' };
}

