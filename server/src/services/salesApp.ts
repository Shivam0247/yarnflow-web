/**
 * Sales app (staff): the sales person's day — orders waiting for approval (with why: rate offer, over credit limit,
 * overdue), what was booked today, overdue to collect, the month's kg target; approve / reject, collections,
 * parties, booking an order for a party.
 *
 * Whose figures: a user linked to a sales person (Persons › Sales Person › App login user, or the same mobile) sees
 * their own parties; an ADMIN, or a user not linked to one, sees everything. `all=1` lets an ADMIN who is also
 * a sales person see everything. Always over every company of the group the user works in (salesGroup).
 */
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { badRequest, notFound, unprocessable } from '../lib/errors.js';
import { requireRole, type Ctx } from './context.js';
import * as docs from './documents.js';
import * as rep from './reports.js';
import * as rates from './dailyRates.js';
import { orderBlock, orderCompany } from './portal.js';
import * as group from './salesGroup.js';
import { SHARED_ABOVE } from './salesScreens.js';
import { TYPES } from './types.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
const S = (v: unknown) => String(v ?? '');
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** the sales person (Persons) the signed-in user is: linked explicitly, else the same mobile */
export async function personOf(ctx: Ctx) {
  const r = (await ctx.db.execute<Row>(sql`
    select p.id, p.name from persons p, users u where u.id = ${ctx.userId} and p.company_id = ${ctx.mcId} and p.role = 'SALES_PERSON'
      and (p.user_id = u.id or (p.user_id is null and length(regexp_replace(coalesce(u.mobile, ''), '\\D', '', 'g')) >= 10
        and mobiles_of(p.phone) && mobiles_of(u.mobile)))
    order by (p.user_id = u.id) desc nulls last limit 1`).catch(() => ({ rows: [] as Row[] }))).rows[0];
  return r ? { id: Number(r.id), name: S(r.name) } : null;
}

/** the parties / orders the user looks after */
async function scopeOf(ctx: Ctx, all?: unknown) {
  const person = await personOf(ctx);
  const everything = !person || (ctx.role === 'ADMIN' && (all === '1' || all === true));
  return {
    person, everything,
    party: (a: string): SQL => everything ? sql`` : sql`and ${sql.raw(a)}.sales_person_id = ${person!.id}`,
    order: (v: string, a: string): SQL => everything ? sql`` : sql`and coalesce(${sql.raw(v)}.sales_person_id, ${sql.raw(a)}.sales_person_id) = ${person!.id}`
  };
}

/** balance of each party over the group's books */
const balances = group.balances;

/** orders waiting for approval, each with its tags (Offer ₹ x / Over limit / Overdue) */
export async function queue(ctx: Ctx, q: { all?: string; limit?: string } = {}) {
  const sc = await scopeOf(ctx, q.all);
  const rows = (await ctx.db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.net_amount as amount, v.total_qty as qty, v.party_id as "partyId", a.name as "partyName", a.city, v.credit_days as "creditDays",
      a.mobile, a.credit_limit as "creditLimit", (b.name = 'APP ORDER') as "fromApp", v.created_at as "createdAt",
      (select reason from approval_logs l where l.voucher_id = v.id and l.action = 'SUBMITTED' order by l.id desc limit 1) as reasons
    from vouchers v join accounts a on a.id = v.party_id left join books b on b.id = v.book_id
    where ${await group.inCos(ctx, 'v.company_id')} and v.type = 'SALES_ORDER' and v.status = 'PENDING_APPROVAL' and coalesce(v.extra->>'counterRate', '') = '' ${sc.order('v', 'a')}
    order by v.date desc, v.id desc limit ${Math.min(Number(q.limit) || 200, 500)}`)).rows;
  if (!rows.length) return [];
  const ids = rows.map((r) => Number(r.id));
  const lines = (await ctx.db.execute<Row>(sql`
    select l.voucher_id as vid, l.item_id as "itemId", coalesce(i.name, l.description) as "itemName", l.brand, l.grade, l.qty, l.rate, l.extra->>'appListRate' as "listRate", br.id as "brandId"
    from voucher_lines l left join items i on i.id = l.item_id left join brands br on br.company_id = ${ctx.mcId} and br.name = l.brand
    where l.voucher_id in ${sql.raw('(' + ids.join(',') + ')')} order by l.voucher_id, l.line_no`)).rows;
  const bal = await balances(ctx, rows.map((r) => Number(r.partyId)));
  // the overdue of these orders' parties only
  const od = await group.outstanding(ctx, { overdueOnly: true, partyIds: [...new Set(rows.map((r) => Number(r.partyId)))] });
  const overdueOf = new Map((od.parties as Row[]).map((p) => [Number(p.partyId), { amount: N(p.overdue), days: N(p.maxDays) }]));
  const out = [];
  for (const r of rows) {
    const ls = lines.filter((l) => Number(l.vid) === Number(r.id));
    // a rate offer: a line below today's rate for that item / brand / grade
    let offer: number | null = null, listRate: number | null = null;
    for (const l of ls) {
      const lr = N(l.listRate) || (l.itemId ? (await rates.rateFor(ctx.db, ctx.mcId, { itemId: Number(l.itemId), brandId: l.brandId ? Number(l.brandId) : null, grade: (l.grade as string) ?? null, on: S(r.date), creditDays: N(r.creditDays) })).rate : 0);
      if (lr && N(l.rate) < lr - 0.001 && (offer === null || N(l.rate) < offer)) { offer = N(l.rate); listRate = lr; }
    }
    const balance = bal.get(Number(r.partyId)) ?? 0;
    const overLimit = N(r.creditLimit) > 0 && balance + N(r.amount) > N(r.creditLimit);
    const odue = overdueOf.get(Number(r.partyId));
    const first = ls[0];
    out.push({
      id: Number(r.id), number: r.number, date: r.date, partyId: Number(r.partyId), partyName: r.partyName, city: r.city ?? null, mobile: r.mobile ?? null,
      qty: N(r.qty), amount: N(r.amount), fromApp: !!r.fromApp, createdAt: r.createdAt,
      // as the design: "Reliance 80/72 DTY · A+" (brand, item, grade)
      summary: first ? [[first.brand, S(first.itemName)].filter(Boolean).join(' '), first.grade].filter(Boolean).join(' · ') + (ls.length > 1 ? ` +${ls.length - 1} more` : '') : '',
      // the rate of the sauda (its first line): what the customer will pay per kg
      rate: first ? N(first.rate) : null,
      offer, listRate, overLimit, creditLimit: N(r.creditLimit), balance, overdue: odue?.amount ?? 0, overdueDays: odue?.days ?? 0,
      tags: [
        ...(offer !== null ? [{ kind: 'offer', label: `Offer ₹ ${offer.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` }] : []),
        ...(overLimit ? [{ kind: 'limit', label: 'Over limit' }] : []),
        ...(odue && odue.amount > 0 ? [{ kind: 'overdue', label: 'Overdue' }] : [])
      ],
      reasons: r.reasons ?? null
    });
  }
  return out;
}

/** the home screen of the Sales app (as the design: approvals, booked today, overdue to collect, target, follow-ups) */
export async function home(ctx: Ctx, q: { all?: string } = {}) {
  const sc = await scopeOf(ctx, q.all);
  const t = today(), month = t.slice(0, 7);
  const cos = await group.inCos(ctx, 'v.company_id');
  const [user, waiting, booked, mon, os] = await Promise.all([
    ctx.db.execute<Row>(sql`select name from users where id = ${ctx.userId}`),
    queue(ctx, q),
    ctx.db.execute<Row>(sql`select count(*)::int as n, coalesce(sum(v.total_qty), 0) as qty, coalesce(sum(v.net_amount), 0) as amount
      from vouchers v join accounts a on a.id = v.party_id where ${cos} and v.type = 'SALES_ORDER' and v.date = ${t}
      and v.status not in ('CANCELLED','REJECTED') ${sc.order('v', 'a')}`),
    ctx.db.execute<Row>(sql`select coalesce(sum(v.total_qty), 0) as qty from vouchers v join accounts a on a.id = v.party_id
      where ${cos} and v.type = 'SALES_ORDER' and to_char(v.date, 'YYYY-MM') = ${month}
      and v.status not in ('CANCELLED','REJECTED','PENDING_APPROVAL') ${sc.order('v', 'a')}`),
    collections(ctx, { all: q.all, limit: '200' })
  ]);
  const tgt = await target(ctx, { month, all: q.all });
  const b = booked.rows[0];
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const daysLeft = last - Number(t.slice(8, 10)) + 1;
  const achieved = N(mon.rows[0].qty);
  return {
    userName: S(user.rows[0]?.name), personName: sc.person?.name ?? null, mine: !sc.everything, date: t,
    // can customers book now: today's rates published and still holding (an admin is reminded to publish them)
    ratesLive: !!(await ctx.db.execute<Row>(sql`select 1 from daily_rate_lists where company_id = ${ctx.mcId} and published_at is not null and date = ${t}
      and (valid_till is null or valid_till > now())`)).rows.length,
    approvals: {
      count: waiting.length, qty: r2(waiting.reduce((s, w) => s + w.qty, 0)), amount: r2(waiting.reduce((s, w) => s + w.amount, 0)),
      offers: waiting.filter((w) => w.offer !== null).length, overLimit: waiting.filter((w) => w.overLimit).length, overdue: waiting.filter((w) => w.overdue > 0).length,
      top: waiting.slice(0, 4)
    },
    bookedToday: { count: N(b.n), qty: N(b.qty), amount: N(b.amount) },
    overdue: { amount: r2(os.reduce((s, p) => s + p.overdue, 0)), parties: os.length, top: os.slice(0, 3) },
    target: { month, monthLabel: new Date(month + '-01T00:00:00Z').toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' }), targetKg: tgt.targetKg, achievedKg: achieved,
      pct: tgt.targetKg > 0 ? Math.round((achieved / tgt.targetKg) * 100) : null, toGoKg: Math.max(0, r2(tgt.targetKg - achieved)), daysLeft }
  };
}

/** one waiting order in full, with the party's position (the Review screen) */
export async function review(ctx0: Ctx, id: number) {
  const ctx = await orderCtx(ctx0, id);
  const d = (await docs.getDoc(ctx, TYPES.SALES_ORDER, id)) as Row & { lines: Row[] };
  const acc = (await ctx.db.execute<Row>(sql`select id, name, city, mobile, gstin, credit_limit as "creditLimit", credit_days as "creditDays", status from accounts where id = ${Number(d.partyId)}`)).rows[0];
  if (!acc) throw notFound('Party');
  const os = await group.outstanding(ctx, { partyIds: [Number(d.partyId)] });
  const p = (os.parties as Row[])[0];
  const lines = [];
  for (const l of d.lines) {
    const brand = l.brand ? (await ctx.db.execute<Row>(sql`select id from brands where company_id = ${ctx.mcId} and name = ${S(l.brand)} limit 1`)).rows[0] : null;
    const lr = l.itemId ? await rates.rateFor(ctx.db, ctx.mcId, { itemId: Number(l.itemId), brandId: brand ? Number(brand.id) : null, grade: (l.grade as string) ?? null, on: S(d.date), creditDays: N(d.creditDays) }) : null;
    const listRate = N((l.extra as Row | null)?.appListRate) || lr?.rate || null;
    lines.push({ itemId: l.itemId, itemName: l.itemName ?? l.description, brand: l.brand ?? null, grade: l.grade ?? null, qty: N(l.qty), rate: N(l.rate), amount: r2(N(l.taxableAmount ?? N(l.qty) * N(l.rate))),
      listRate, minRate: lr?.minRate ?? null, offer: listRate ? N(l.rate) < listRate - 0.001 : false, belowFloor: lr?.minRate ? N(l.rate) < lr.minRate - 0.001 : false });
  }
  const last = (await ctx.db.execute<Row>(sql`select v.date::text as date, v.number, v.total_qty as qty, (select l.rate from voucher_lines l where l.voucher_id = v.id order by l.line_no limit 1) as rate
    from vouchers v where v.party_id = ${Number(d.partyId)} and v.type = 'SALE_BILL' and v.status <> 'CANCELLED' order by v.date desc, v.id desc limit 5`)).rows;
  const hist = (await ctx.db.execute<Row>(sql`select l.action, l.reason, l.at, u.name as "userName" from approval_logs l left join users u on u.id = l.user_id where l.voucher_id = ${id} order by l.id`)).rows;
  const balance = N(p?.net);
  return {
    id, number: d.number, date: d.date, status: d.status, remark: d.remark ?? null, qty: N(d.totalQty), amount: N(d.netAmount), lines,
    party: { ...acc, id: Number(acc.id), creditLimit: N(acc.creditLimit), creditDays: N(acc.creditDays), balance, overdue: N(p?.overdue), oldestDays: N(p?.maxDays),
      afterOrder: r2(balance + N(d.netAmount)), overLimit: N(acc.creditLimit) > 0 && balance + N(d.netAmount) > N(acc.creditLimit) },
    lastBills: last.map((b) => ({ ...b, qty: N(b.qty), rate: N(b.rate) })),
    history: hist
  };
}

/** the request's context in the company a sales order was booked in (one of the user's companies, else not found) */
async function orderCtx(ctx: Ctx, orderId: number) {
  const v = (await ctx.db.execute<Row>(sql`select company_id from vouchers where id = ${orderId} and type = 'SALES_ORDER' and ${await group.inCos(ctx, 'company_id')}`)).rows[0];
  if (!v) throw notFound('Order');
  return group.ctxOn(ctx, Number(v.company_id));
}

/** a blocked firm's (or blocked party group's) order is not approved from the apps; it can still be rejected */
export async function noOrderIfBlocked(ctx: Ctx, orderId: number) {
  const v = (await ctx.db.execute<Row>(sql`select party_id from vouchers where id = ${orderId}`)).rows[0];
  const stop = v ? await orderBlock(ctx.db as never, Number(v.party_id)) : null;
  if (stop) throw unprocessable(stop);
}

/** approve or reject from the app (the same rules as Sales Order Apporval in the ERP; a reject needs a reason) */
export async function decide(ctx: Ctx, id: number, raw: unknown) {
  const b = z.object({ action: z.enum(['approve', 'reject']), reason: z.string().trim().max(240).optional() }).parse(raw);
  if (b.action === 'reject' && !b.reason) throw unprocessable('Give a reason for rejecting');
  if (b.action === 'approve') await noOrderIfBlocked(ctx, id);
  await docs.docAction(await orderCtx(ctx, id), TYPES.SALES_ORDER, id, b.action, b.reason);
  return { id, status: b.action === 'approve' ? 'OPEN' : 'REJECTED' };
}

/** parties with overdue bills, most overdue first (Follow up today / Collections) */
export async function collections(ctx: Ctx, q: { all?: string; limit?: string; q?: string } = {}) {
  const sc = await scopeOf(ctx, q.all);
  let mine: Set<number> | null = null;
  if (!sc.everything) mine = new Set((await ctx.db.execute<Row>(sql`select id from accounts a where a.company_id = ${ctx.mcId} ${sc.party('a')}`)).rows.map((r) => Number(r.id)));
  // a sales person's parties only (none: nothing to work out)
  // (the whole company: the shared outstanding, kept until the next save; only parties with overdue are used below)
  const os = mine && !mine.size ? { parties: [] as Row[], bills: [] as Row[] }
    : await group.outstanding(ctx, mine && mine.size <= SHARED_ABOVE ? { overdueOnly: true, partyIds: [...mine] } : {});
  const needle = S(q.q).toLowerCase();
  const odBills = new Map<number, Row[]>();
  for (const b of os.bills as Row[]) if (N(b.pending) > 0.005 && N(b.overdueDays) > 0) odBills.set(Number(b.partyId), [...(odBills.get(Number(b.partyId)) ?? []), b]);
  const list = (os.parties as Row[])
    .filter((p) => N(p.overdue) > 0 && (!mine || mine.has(Number(p.partyId))) && (!needle || S(p.partyName).toLowerCase().includes(needle)))
    .map((p) => {
      // over the party's overdue bills only (the shared outstanding has all its bills)
      const od = odBills.get(Number(p.partyId)) ?? [];
      return { partyId: Number(p.partyId), partyName: S(p.partyName), city: p.city ?? null, mobile: p.mobile ?? null, overdue: N(p.overdue),
        total: r2(od.reduce((t, b) => t + N(b.pending), 0)), net: N(p.net), oldestDays: od.length ? Math.max(...od.map((b) => N(b.ageDays))) : N(p.maxDays),
        bills: od.length, lastPayment: p.lastPayment ?? null };
    })
    .sort((a, b) => b.oldestDays - a.oldestDays || b.overdue - a.overdue);
  return list.slice(0, Math.min(Number(q.limit) || 100, 500));
}

/** the overdue bills of one party (to read out on the call) */
export async function partyBills(ctx: Ctx, partyId: number) {
  const os = await group.outstanding(ctx, { partyIds: [partyId] });
  return (os.bills as Row[]).filter((b) => N(b.pending) > 0.005).map((b) => ({ id: b.id, number: b.number, date: b.date, dueDate: b.dueDate ?? null, amount: N(b.net), pending: N(b.pending), overdueDays: N(b.overdueDays), ageDays: N(b.ageDays) }));
}

/** the user's parties, searched by name / city / mobile, with balance */
export async function parties(ctx: Ctx, q: { q?: string; all?: string; limit?: string }) {
  const sc = await scopeOf(ctx, q.all);
  const needle = `%${S(q.q).trim()}%`;
  const rows = (await ctx.db.execute<Row>(sql`
    select a.id, a.name, a.city, a.mobile, a.gstin, a.credit_limit as "creditLimit", a.credit_days as "creditDays", a.status
    from accounts a where a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE' ${sc.party('a')}
      ${q.q ? sql`and (a.name ilike ${needle} or a.city ilike ${needle} or a.mobile ilike ${needle})` : sql``}
    order by a.name limit ${Math.min(Number(q.limit) || 100, 500)}`)).rows;
  const bal = await balances(ctx, rows.map((r) => Number(r.id)));
  return rows.map((r) => ({ ...r, id: Number(r.id), creditLimit: N(r.creditLimit), creditDays: N(r.creditDays), balance: bal.get(Number(r.id)) ?? 0 }));
}

/** book an order for a party (the sales person's sauda): a Sales Order waiting for approval like any other */
export async function book(ctx: Ctx, raw: unknown) {
  const b = z.object({
    partyId: z.coerce.number().int().positive(),
    lines: z.array(z.object({ itemId: z.coerce.number().int().positive(), brandId: z.coerce.number().int().positive().nullable().optional(), grade: z.string().trim().max(40).nullable().optional(),
      qty: z.coerce.number().positive().max(1_000_000), rate: z.coerce.number().positive().max(100000).nullable().optional() })).min(1).max(20),
    remark: z.string().trim().max(200).nullable().optional(),
    /** VND (1 day) or Dhara (15 days; more waits for approval); empty = the party's usual days when Dhara, else VND */
    creditDays: z.coerce.number().int().min(0).max(180).nullable().optional()
  }).parse(raw);
  const acc = (await ctx.db.execute<Row>(sql`select id, credit_days, kind from accounts where id = ${b.partyId} and company_id = ${ctx.mcId}`)).rows[0];
  if (!acc) throw notFound('Party');
  if (acc.kind !== 'CUSTOMER') throw badRequest('Choose a customer');
  const stop = await orderBlock(ctx.db as never, b.partyId);
  if (stop) throw unprocessable(stop);
  const person = await personOf(ctx);
  const usual = N(acc.credit_days);
  const days = b.creditDays ?? (rates.isDhara(usual) ? usual : rates.VND_DAYS);
  const lines = [];
  let belowFloor = false;
  for (const l of b.lines) {
    const brand = l.brandId ? (await ctx.db.execute<Row>(sql`select name from brands where id = ${l.brandId} and company_id = ${ctx.mcId}`)).rows[0] : null;
    const lr = await rates.rateFor(ctx.db, ctx.mcId, { itemId: l.itemId, brandId: l.brandId ?? null, grade: l.grade ?? null, creditDays: days });
    const rate = l.rate ?? lr.rate;
    if (!rate) throw unprocessable('Enter the rate: this item has no rate today');
    if (lr.minRate && rate < lr.minRate - 0.001) belowFloor = true;
    lines.push({ itemId: l.itemId, brand: brand ? S(brand.name) : null, grade: l.grade?.toUpperCase() || null, qty: l.qty, rate, extra: { appListRate: String(lr.rate || ''), appOffer: lr.rate && rate < lr.rate ? '1' : '0', appTerm: rates.isDhara(days) ? 'DHARA' : 'VND' } });
  }
  // booked in the company the firm last dealt with, as the Customer app does (the main company when that one is not the user's)
  const co = await orderCompany(ctx.db, { id: b.partyId, mcId: ctx.mcId });
  const mineCos = await group.cosOf(ctx);
  const bc = await group.ctxOn(ctx, (mineCos.find((c) => c.id === co?.id) ?? mineCos[0] ?? { id: ctx.companyId }).id);
  const v = (await docs.createDoc(bc, TYPES.SALES_ORDER, {
    date: today(), partyId: b.partyId, creditDays: days, salesPersonId: person?.id ?? undefined,
    remark: ('Sales app' + (b.remark ? ': ' + b.remark : '')).slice(0, 240), lines
  }, (() => {
    const why = [belowFloor ? 'Rate below the minimum rate' : '', days > Math.max(rates.DHARA_DAYS, usual) ? `Asked for ${days} days credit (Dhara is ${rates.DHARA_DAYS})` : ''].filter(Boolean);
    return why.length ? { pendingApproval: why.join('; ') } : {};
  })())) as Row;
  return { id: Number(v.id), number: v.number, status: v.status };
}

/* ------------------------------------------------------------------ targets */

/** the month's kg target of the user (or of every sales user, for the ERP screen) */
export async function target(ctx: Ctx, q: { month?: string; all?: string }) {
  const month = /^\d{4}-\d{2}$/.test(S(q.month)) ? S(q.month) : today().slice(0, 7);
  // targets are kept for the group (its main company), as the app shows the group's booking
  const r = (await ctx.db.execute<Row>(sql`select target_kg from sales_targets where company_id = ${ctx.mcId} and month = ${month} and user_id = ${ctx.userId}`)).rows[0];
  // an ADMIN's view of everything: the sum of everyone's targets
  if (!r && ctx.role === 'ADMIN') {
    const t = (await ctx.db.execute<Row>(sql`select coalesce(sum(target_kg), 0) as t from sales_targets where company_id = ${ctx.mcId} and month = ${month}`)).rows[0];
    return { month, targetKg: N(t.t) };
  }
  return { month, targetKg: N(r?.target_kg) };
}

/** Sales Targets screen: every user of the group with a target and what they booked that month (in any company of the group) */
export async function targets(ctx: Ctx, q: { month?: string }) {
  requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'see sales targets');
  const month = /^\d{4}-\d{2}$/.test(S(q.month)) ? S(q.month) : today().slice(0, 7);
  const cos = sql.raw(`(select id from companies where coalesce(master_company_id, id) = ${Number(ctx.mcId)})`);
  const rows = (await ctx.db.execute<Row>(sql`
    select u.id as "userId", u.name, u.role, p.id as "personId", p.name as "personName", coalesce(t.target_kg, 0) as "targetKg",
      (select coalesce(sum(v.total_qty), 0) from vouchers v join accounts a on a.id = v.party_id where v.company_id in ${cos} and v.type = 'SALES_ORDER'
        and to_char(v.date, 'YYYY-MM') = ${month} and v.status not in ('CANCELLED','REJECTED','PENDING_APPROVAL')
        and p.id is not null and coalesce(v.sales_person_id, a.sales_person_id) = p.id) as "achievedKg",
      (select coalesce(sum(v.net_amount), 0) from vouchers v join accounts a on a.id = v.party_id where v.company_id in ${cos} and v.type = 'SALES_ORDER'
        and to_char(v.date, 'YYYY-MM') = ${month} and v.status not in ('CANCELLED','REJECTED','PENDING_APPROVAL')
        and p.id is not null and coalesce(v.sales_person_id, a.sales_person_id) = p.id) as "achievedValue",
      -- money received this month from the parties of this sales person
      (select coalesce(sum(v.net_amount), 0) from vouchers v join accounts a on a.id = v.party_id where v.company_id in ${cos} and v.type = 'RECEIPT'
        and to_char(v.date, 'YYYY-MM') = ${month} and v.status <> 'CANCELLED' and p.id is not null and a.sales_person_id = p.id) as "collected",
      (select count(*)::int from sales_visits s where s.company_id = ${ctx.mcId} and s.user_id = u.id and to_char(s.at at time zone 'Asia/Kolkata', 'YYYY-MM') = ${month}) as visits,
      (select count(*)::int from payment_followups f where f.company_id = ${ctx.mcId} and f.user_id = u.id and to_char(f.date, 'YYYY-MM') = ${month}) as followups
    from users u
      left join persons p on p.company_id = ${ctx.mcId} and p.role = 'SALES_PERSON' and p.user_id = u.id
      left join sales_targets t on t.company_id = ${ctx.mcId} and t.user_id = u.id and t.month = ${month}
    where u.is_active and exists (select 1 from user_companies uc where uc.user_id = u.id and uc.company_id in ${cos}) order by u.name`)).rows.map((r) => ({ ...r, targetKg: N(r.targetKg), achievedKg: N(r.achievedKg), achievedValue: N(r.achievedValue), collected: N(r.collected), visits: N(r.visits), followups: N(r.followups) }));
  // the sales persons (Master › Persons) a user can be linked to
  const persons = (await ctx.db.execute<Row>(sql`select id, name, user_id as "userId" from persons where company_id = ${ctx.mcId} and role = 'SALES_PERSON' order by name`)).rows
    .map((r) => ({ id: Number(r.id), name: S(r.name), userId: r.userId === null ? null : Number(r.userId) }));
  return { month, rows, persons };
}

/** set targets for a month (and, optionally, which sales person each user is) */
export async function saveTargets(ctx: Ctx, raw: unknown) {
  requireRole(ctx, ['ADMIN'], 'set sales targets');
  const b = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), rows: z.array(z.object({ userId: z.coerce.number().int().positive(), targetKg: z.coerce.number().min(0).max(100_000_000),
    personId: z.coerce.number().int().positive().nullable().optional() })).max(500) }).parse(raw);
  for (const r of b.rows) {
    await ctx.db.execute(sql`insert into sales_targets (company_id, user_id, month, target_kg) values (${ctx.mcId}, ${r.userId}, ${b.month}, ${r.targetKg})
      on conflict (company_id, user_id, month) do update set target_kg = excluded.target_kg, updated_at = now()`);
    if (r.personId !== undefined) {
      await ctx.db.execute(sql`update persons set user_id = null where company_id = ${ctx.mcId} and user_id = ${r.userId} and role = 'SALES_PERSON'`);
      if (r.personId) await ctx.db.execute(sql`update persons set user_id = ${r.userId} where id = ${r.personId} and company_id = ${ctx.mcId} and role = 'SALES_PERSON'`);
    }
  }
  return targets(ctx, { month: b.month });
}

/* ------------------------------------------------------------------ stock and party detail */

/** stock to sell: kg by item / brand / grade, what is held for pending dispatches, and what is free.
 *  Cost (purchase rate, value) is shown to ADMIN users only. */
export async function stock(ctx: Ctx, q: { q?: string }) {
  // every company's godowns of the group, together
  const each = await Promise.all((await group.cosOf(ctx)).map(async (c) => rep.stockSummary(await group.ctxOn(ctx, c.id), { q: q.q || undefined })));
  const s = { asOn: each[0]?.asOn ?? today(), rows: each.flatMap((e) => e.rows as Row[]) };
  const admin = ctx.role === 'ADMIN';
  const m = new Map<string, Row & { qty: number; reserved: number; free: number; pcs: number; value: number; lots: number }>();
  for (const r of s.rows) {
    const k = `${r.itemId}|${S(r.brand)}|${S(r.grade)}`;
    const e = m.get(k) ?? { itemId: Number(r.itemId), itemName: S(r.itemName), brand: (r.brand as string) || null, grade: (r.grade as string) || null, qty: 0, reserved: 0, free: 0, pcs: 0, value: 0, lots: 0, oldestDays: 0 };
    e.qty += N(r.qty); e.reserved += N(r.reserved); e.free += N(r.free); e.pcs += N(r.pcs); e.value += N(r.value); e.lots += 1;
    e.oldestDays = Math.max(N(e.oldestDays), N(r.ageDays));
    m.set(k, e);
  }
  const rows = [...m.values()].filter((r) => r.qty > 0.0005).map((r) => ({
    itemId: r.itemId, itemName: r.itemName, brand: r.brand, grade: r.grade, qty: r2(r.qty), reserved: r2(r.reserved), free: r2(r.free), pcs: r2(r.pcs), lots: r.lots, oldestDays: N(r.oldestDays),
    ...(admin ? { value: r2(r.value), rate: r.qty ? r2(r.value / r.qty) : 0 } : {})
  })).sort((a, b) => S(a.itemName).localeCompare(S(b.itemName)) || S(a.brand).localeCompare(S(b.brand)) || S(a.grade).localeCompare(S(b.grade)));
  return { asOn: s.asOn, rows, totals: { qty: r2(rows.reduce((t, r) => t + r.qty, 0)), free: r2(rows.reduce((t, r) => t + r.free, 0)), reserved: r2(rows.reduce((t, r) => t + r.reserved, 0)) }, showCost: admin };
}

/** one party for the Customers tab: contact, credit, balance, pending bills, recent orders */
export async function party(ctx: Ctx, id: number) {
  const a = (await ctx.db.execute<Row>(sql`select a.id, a.name, a.city, a.mobile, a.email, a.gstin, a.address1, a.credit_limit as "creditLimit", a.credit_days as "creditDays", a.status,
      p.name as "salesPerson" from accounts a left join persons p on p.id = a.sales_person_id where a.id = ${id} and a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER'`)).rows[0];
  if (!a) throw notFound('Party');
  const os = await group.outstanding(ctx, { partyIds: [id] });
  const p = (os.parties as Row[])[0];
  const orders = (await ctx.db.execute<Row>(sql`select v.id, v.number, v.date::text as date, v.status, v.total_qty as qty, v.net_amount as amount,
      (select string_agg(distinct coalesce(i.name, l.description), ', ') from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id) as items
    from vouchers v where v.party_id = ${id} and ${await group.inCos(ctx, 'v.company_id')} and v.type = 'SALES_ORDER' order by v.date desc, v.id desc limit 10`)).rows;
  const lastPay = (await ctx.db.execute<Row>(sql`select date::text as date, net_amount as amount from vouchers where party_id = ${id} and ${await group.inCos(ctx, 'company_id')} and type = 'RECEIPT' and status <> 'CANCELLED' order by date desc, id desc limit 1`)).rows[0];
  return {
    ...a, id: Number(a.id), creditLimit: N(a.creditLimit), creditDays: N(a.creditDays),
    balance: N(p?.net), overdue: N(p?.overdue), oldestDays: N(p?.maxDays),
    bills: (os.bills as Row[]).filter((b) => N(b.pending) > 0.005).map((b) => ({ id: b.id, number: b.number, date: b.date, dueDate: b.dueDate ?? null, pending: N(b.pending), overdueDays: N(b.overdueDays) })),
    orders: orders.map((o) => ({ ...o, id: Number(o.id), qty: N(o.qty), amount: N(o.amount) })),
    lastPayment: lastPay ? { date: lastPay.date, amount: N(lastPay.amount) } : null
  };
}
