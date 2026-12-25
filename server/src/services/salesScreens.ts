/**
 * Sales app screens built to the designs (Approvals, Review / Approved, My customers, Customer 360, Collections,
 * Stock report). Each answer carries the figures its screen shows, worked out here from the ERP's own books, so the
 * phone only lays them out.
 *
 * Whose figures: the same scope as the rest of the Sales app (salesApp.scopeOf) — a sales person sees their parties,
 * an ADMIN or a user not linked to a sales person sees everything. Always over every company of the group the user
 * works in (salesGroup): the app has no company to choose.
 */
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import * as catalog from './catalog.js';
import type { Ctx } from './context.js';
import * as docs from './documents.js';
import * as portal from './portal.js';
import { customerMobiles, notify, notifyCustomers, type LocalMsg } from './push.js';
import { text } from './pushText.js';
import * as rep from './reports.js';
import * as rates from './dailyRates.js';
import { rightsOf } from './rights.js';
import { noOrderIfBlocked, personOf } from './salesApp.js';
import * as follow from './salesFollow.js';
import * as grp from './salesGroup.js';
import * as share from './share.js';
import { TYPES } from './types.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const kgs = (n: number) => `${Math.round(n).toLocaleString('en-IN')} kg`;
const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;
/** ageing buckets of the designs (Home, Outstanding, Customer 360) */
const BUCKETS = [[0, 30, '0–30 days'], [31, 60, '31–60 days'], [61, 90, '61–90 days'], [91, 1e9, '90+ days']] as const;
const bucketOf = (days: number) => BUCKETS.find(([lo, hi]) => days >= lo && days <= hi)![2];
/** IST "today" for timestamps */
const isToday = (col: string) => sql.raw(`(${col} at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`);

export async function scope(ctx: Ctx, all?: unknown) {
  const person = await personOf(ctx);
  const everything = !person || (ctx.role === 'ADMIN' && (all === '1' || all === true));
  return {
    person, everything,
    party: (a: string): SQL => (everything ? sql`` : sql`and ${sql.raw(a)}.sales_person_id = ${person!.id}`),
    order: (v: string, a: string): SQL => (everything ? sql`` : sql`and coalesce(${sql.raw(v)}.sales_person_id, ${sql.raw(a)}.sales_person_id) = ${person!.id}`)
  };
}

/** more parties than this: the shared whole-company outstanding (kept until the next save) is faster than theirs alone */
export const SHARED_ABOVE = 1500;

/** each party's position over the group's books: balance, overdue, oldest overdue bill, credit limit */
async function positions(ctx: Ctx, partyIds?: number[]) {
  // a few parties: just theirs; everyone: each company's shared outstanding (kept until the next save, as the dashboard's)
  const os = await grp.outstanding(ctx, partyIds?.length ? { partyIds } : {});
  const m = new Map<number, { net: number; overdue: number; overdueDays: number; maxDays: number; creditLimit: number; lastPayment: unknown }>();
  const odDays = new Map<number, number>();
  for (const b of os.bills as Row[]) if (N(b.pending) > 0.005 && N(b.overdueDays) > 0) odDays.set(Number(b.partyId), Math.max(odDays.get(Number(b.partyId)) ?? 0, N(b.ageDays)));
  for (const p of os.parties as Row[])
    m.set(Number(p.partyId), { net: N(p.net), overdue: N(p.overdue), overdueDays: odDays.get(Number(p.partyId)) ?? 0, maxDays: N(p.maxDays), creditLimit: N(p.creditLimit), lastPayment: p.lastPayment ?? null });
  return { m, bills: os.bills as Row[] };
}

/* ------------------------------------------------------------------ approvals */

/** the cards of the Approvals screen for some sales orders (any status) */
async function orderCards(ctx: Ctx, where: SQL, limit = 200) {
  const rows = (await ctx.db.execute<Row>(sql`
    select v.id, v.company_id as "companyId", v.number, v.date::text as date, v.status, v.credit_days as "creditDays", v.net_amount as amount, v.taxable_amount as taxable, v.total_qty as qty, v.party_id as "partyId", a.name as "partyName",
      a.credit_limit as "creditLimit", v.created_at as "createdAt", v.extra->>'counterRate' as "counterRate", (b.name = 'APP ORDER') as "fromApp"
    from vouchers v join accounts a on a.id = v.party_id left join books b on b.id = v.book_id
    where ${await grp.inCos(ctx, 'v.company_id')} and v.type = 'SALES_ORDER' ${where}
    order by v.created_at desc, v.id desc limit ${limit}`)).rows;
  if (!rows.length) return [];
  const ids = rows.map((r) => Number(r.id));
  const lines = (await ctx.db.execute<Row>(sql`
    select l.voucher_id as vid, l.item_id as "itemId", coalesce(i.name, l.description) as "itemName", l.brand, l.grade, l.lot_no as lot, l.qty, l.rate,
      l.extra->>'appListRate' as "listRate", br.id as "brandId"
    from voucher_lines l left join items i on i.id = l.item_id left join brands br on br.company_id = ${ctx.mcId} and br.name = l.brand
    where l.voucher_id in ${sql.raw('(' + ids.join(',') + ')')} order by l.voucher_id, l.line_no`)).rows;
  // the positions of these orders' parties only (the whole company's outstanding takes seconds on real books)
  const pos = (await positions(ctx, [...new Set(rows.map((r) => Number(r.partyId)))])).m;
  // the same yarn's rate is looked up once per request (many cards share a yarn), and the cards are built side by side
  const memo = new Map<string, Promise<{ rate: number }>>();
  const rateOf = (p: Parameters<typeof rates.rateFor>[2]) => {
    const k = JSON.stringify(p);
    if (!memo.has(k)) memo.set(k, rates.rateFor(ctx.db, ctx.mcId, p));
    return memo.get(k)!;
  };
  return Promise.all(rows.map(async (r) => {
    const ls = lines.filter((l) => Number(l.vid) === Number(r.id));
    const first = ls[0];
    let offer: number | null = null, listRate: number | null = null;
    for (const l of ls) {
      const lr = N(l.listRate) || (l.itemId ? (await rateOf({ itemId: Number(l.itemId), brandId: l.brandId ? Number(l.brandId) : null, grade: (l.grade as string) ?? null, on: S(r.date), creditDays: N(r.creditDays) })).rate : 0);
      if (lr && listRate === null) listRate = lr;
      if (lr && N(l.rate) < lr - 0.001 && (offer === null || N(l.rate) < offer)) { offer = N(l.rate); listRate = lr; }
    }
    // a sauda still waiting: today's list rate of its yarn, so sales sees when rates moved after it was sent
    let todayRate: number | null = null;
    if (r.status === 'PENDING_APPROVAL' && first?.itemId) {
      const t = await rateOf({ itemId: Number(first.itemId), brandId: first.brandId ? Number(first.brandId) : null, grade: (first.grade as string) ?? null, current: true, creditDays: N(r.creditDays) });
      todayRate = t.rate || null;
    }
    const p = pos.get(Number(r.partyId));
    const net = p?.net ?? 0, limit = N(r.creditLimit);
    // a waiting order counts against the limit; a decided one already is in the books (or never will be)
    const after = r.status === 'PENDING_APPROVAL' ? net + N(r.amount) : net;
    return {
      id: Number(r.id), companyId: Number(r.companyId), number: S(r.number), date: S(r.date), status: S(r.status), createdAt: r.createdAt, fromApp: !!r.fromApp,
      partyId: Number(r.partyId), partyName: S(r.partyName), amount: N(r.amount), qty: N(r.qty),
      item: first ? [first.brand, S(first.itemName)].filter(Boolean).join(' ') + (ls.length > 1 ? ` +${ls.length - 1}` : '') : '',
      detail: first ? [first.grade, first.lot, kgs(N(r.qty))].filter(Boolean).join(' · ') : kgs(N(r.qty)),
      grade: (first?.grade as string) || null, lot: (first?.lot as string) || null, rate: first ? N(first.rate) : 0,
      offer, listRate, counterRate: r.counterRate ? N(r.counterRate) : null,
      // the list rate the customer booked against, and today's: moved = today − booked list (null when not moved)
      // payment term of the sauda: VND (1 day) or Dhara (15 days, at the rate + the day's difference)
      creditDays: N(r.creditDays), term: rates.isDhara(N(r.creditDays)) ? 'DHARA' : 'VND',
      todayRate, rateMoved: todayRate !== null && listRate !== null && Math.abs(todayRate - listRate) > 0.004 ? r2(todayRate - listRate) : null,
      creditLimit: limit, overLimit: limit > 0 && after > limit + 0.5, overBy: limit > 0 ? r2(Math.max(0, after - limit)) : 0, limitLeft: limit > 0 ? r2(limit - after) : null,
      overdue: p?.overdue ?? 0, overdueDays: p?.overdueDays ?? 0, overdueBucket: p && p.overdue > 0 ? bucketOf(p.overdueDays) : null
    };
  }));
}

export async function approvals(ctx: Ctx, q: { tab?: string; all?: string }) {
  const sc = await scope(ctx, q.all);
  const inScope = sc.everything ? sql`` : sql`and coalesce(v.sales_person_id, (select sales_person_id from accounts where id = v.party_id)) = ${sc.person!.id}`;
  const waiting = sql`and v.status = 'PENDING_APPROVAL' and coalesce(v.extra->>'counterRate', '') = '' ${inScope}`;
  const decided = sql`and exists (select 1 from approval_logs l where l.voucher_id = v.id and l.action in ('APPROVED','REJECTED','COUNTERED') and ${isToday('l.at')}) ${inScope}`;
  const pending = await orderCards(ctx, waiting);
  const done = await orderCards(ctx, decided);
  // what happened to each decided one today (the latest decision)
  const dec = done.length ? (await ctx.db.execute<Row>(sql`select distinct on (l.voucher_id) l.voucher_id as id, l.action, l.reason, l.at, u.name as "by"
    from approval_logs l left join users u on u.id = l.user_id where l.voucher_id in ${sql.raw('(' + done.map((d) => d.id).join(',') + ')')}
      and l.action in ('APPROVED','REJECTED','COUNTERED') order by l.voucher_id, l.id desc`)).rows : [];
  const decOf = new Map(dec.map((d) => [Number(d.id), { action: S(d.action), reason: (d.reason as string) || null, at: d.at, by: (d.by as string) || null }]));
  const tab = q.tab === 'offers' ? 'offers' : q.tab === 'done' ? 'done' : 'pending';
  const rows = tab === 'pending' ? pending : tab === 'offers' ? pending.filter((o) => o.offer !== null) : done.map((d) => ({ ...d, decision: decOf.get(d.id) ?? null }));
  return { counts: { pending: pending.length, offers: pending.filter((o) => o.offer !== null).length, done: done.length }, rows };
}

/** one waiting order in full, for the Review screen */
export async function review(ctx: Ctx, id: number) {
  const [card] = await orderCards(ctx, sql`and v.id = ${id}`, 1);
  if (!card) throw notFound('Order');
  const v = (await ctx.db.execute<Row>(sql`select v.remark, v.delivery_party_id as "shipId", d.name as "shipName", d.city as "shipCity", d.area as "shipArea",
      a.contact_person as "contactPerson", a.mobile, a.area, a.city, a.code, v.credit_days as "creditDays", v.extra
    from vouchers v join accounts a on a.id = v.party_id left join accounts d on d.id = v.delivery_party_id where v.id = ${id}`)).rows[0];
  const line = (await ctx.db.execute<Row>(sql`select l.item_id as "itemId", l.grade, l.lot_no as lot, l.gst_rate as "gstRate", i.lustre, i.name as "itemName", l.brand
    from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = ${id} order by l.line_no limit 1`)).rows[0];
  const pos = (await positions(ctx, [card.partyId])).m.get(card.partyId);
  const pays = await paysIn(ctx, card.partyId);
  const lastPay = await lastPayment(ctx, card.partyId);
  // stock of the lot (or of the grade when no lot is named) in the whole group, as the Stock screen counts it
  let stock: { free: number; enough: boolean; of: 'lot' | 'grade' } | null = null;
  if (line?.itemId) {
    const { lotsOf, lotless } = await catalog.stockByLot(ctx.db, ctx.mcId);
    const k = `${line.itemId}|${S(line.grade).toUpperCase()}`;
    const ls = lotsOf.get(k) ?? [];
    // this order's own pending kg is counted as held in the figures; add it back to say whether it fits
    const mine = card.status === 'PENDING_APPROVAL' ? card.qty : 0;
    if (line.lot) {
      const l = ls.find((x) => x.no === S(line.lot));
      const free = l ? r2(l.free + mine) : 0;
      stock = { free, enough: free >= card.qty - 0.5, of: 'lot' };
    } else {
      const nl = lotless.get(k) ?? { reserved: 0, pending: 0 };
      const free = r2(Math.max(0, ls.reduce((s, x) => s + x.free, 0) - nl.reserved - nl.pending) + mine);
      stock = { free, enough: free >= card.qty - 0.5, of: 'grade' };
    }
  }
  const gst = N(line?.gstRate);
  const note = S(v?.remark).replace(/^(Customer app|Sales app):?\s*/, '').trim() || null;
  const label = card.offer !== null ? 'Rate offered' : card.overLimit ? 'Over limit' : card.overdue > 0 ? 'Overdue' : 'Waiting approval';
  return {
    ...card, label, gstRate: gst, lustre: line?.lustre ? catalog.lustreWords(line.lustre) : null, note,
    shipTo: v?.shipId ? [S(v.shipName), v.shipArea || v.shipCity].filter(Boolean).join(' · ') : 'Own address',
    party: {
      id: card.partyId, name: card.partyName, code: (v?.code as string) || null, contactPerson: (v?.contactPerson as string) || null, mobile: (v?.mobile as string) || null,
      place: [v?.area, v?.city].map(S).filter(Boolean).join(', ') || null,
      balance: pos?.net ?? 0, overdue: pos?.overdue ?? 0, lastPayment: lastPay, paysInDays: pays, creditDays: N(v?.creditDays),
      group: await groupOf(ctx, card.partyId)
    },
    stock
  };
}

/** average days from bill to receipt over the last year (bill-wise allocations), null when there is nothing to go by */
async function paysIn(ctx: Ctx, partyId: number) {
  return (await paysInOf(ctx, [partyId])).get(partyId) ?? null;
}
/** the same for many parties in one query */
async function paysInOf(ctx: Ctx, partyIds: number[]) {
  const out = new Map<number, number>();
  if (!partyIds.length) return out;
  const r = (await ctx.db.execute<Row>(sql`select b.party_id as p, avg(rv.date::date - b.date::date) as d from bill_allocations a join vouchers b on b.id = a.bill_id
    join vouchers rv on rv.id = a.voucher_id where b.party_id in ${sql.raw('(' + partyIds.map(Number).join(',') + ')')} and a.kind = 'RECEIPT' and rv.type = 'RECEIPT' and rv.status <> 'CANCELLED'
      and rv.date > (current_date - 365) group by b.party_id`)).rows;
  for (const x of r) out.set(Number(x.p), Math.max(0, Math.round(N(x.d))));
  return out;
}
async function lastPayment(ctx: Ctx, partyId: number) {
  const r = (await ctx.db.execute<Row>(sql`select date::text as date, net_amount as amount from vouchers where party_id = ${partyId} and type = 'RECEIPT' and status <> 'CANCELLED'
    order by date desc, id desc limit 1`)).rows[0];
  return r ? { date: S(r.date), amount: N(r.amount) } : null;
}

/**
 * Approve at the customer's rate, reject (with a reason), or send the customer a counter rate (the order keeps
 * waiting — for the customer now — and the customer accepts or declines it in the app).
 */
export async function decide(ctx: Ctx, id: number, raw: unknown) {
  const b = z.object({ action: z.enum(['approve', 'reject', 'counter']), reason: z.string().trim().max(240).optional(), rate: z.coerce.number().positive().max(100000).optional(),
    /** approved from the notification, without the review screen: only while nothing changed since the order came in */
    quick: z.boolean().optional() }).parse(raw);
  const [card] = await orderCards(ctx, sql`and v.id = ${id}`, 1);
  if (!card) throw notFound('Order');
  if (b.quick && b.action === 'approve' && card.rateMoved) throw conflict(`Today's rate changed since ${card.number} came in: open it to review`);
  if (card.status !== 'PENDING_APPROVAL') throw conflict(`${card.number} is not waiting for approval`);
  if (card.counterRate) throw conflict(`${card.number} has your rate of ₹ ${card.counterRate.toFixed(2)} with the customer`);
  if (b.action !== 'reject') await noOrderIfBlocked(ctx, id);
  // the order is approved in the books of the company it was booked in
  const oc = await grp.ctxOn(ctx, card.companyId);
  const me = S((await ctx.db.execute<Row>(sql`select name from users where id = ${ctx.userId}`)).rows[0]?.name);
  if (b.action === 'counter') {
    if (!b.rate) throw unprocessable('Enter your rate');
    const n = (await ctx.db.execute<Row>(sql`select count(*)::int as n from voucher_lines where voucher_id = ${id}`)).rows[0];
    if (N(n.n) !== 1) throw unprocessable('A rate is sent back only on a one-yarn sauda; open it in the ERP to change several lines');
    if (Math.abs(b.rate - card.rate) < 0.001) throw unprocessable('That is the customer’s own rate: approve it instead');
    // same rights as approving it
    await assertCanApprove(ctx);
    await ctx.db.execute(sql`update vouchers set extra = coalesce(extra, '{}'::jsonb) || ${JSON.stringify({ counterRate: b.rate.toFixed(2), counterBy: String(ctx.userId), counterAt: new Date().toISOString() })}::jsonb,
      updated_by_id = ${ctx.userId}, updated_at = now() where id = ${id}`);
    await ctx.db.execute(sql`insert into approval_logs (voucher_id, action, reason, user_id) values (${id}, 'COUNTERED', ${`₹ ${b.rate.toFixed(2)}/kg`}, ${ctx.userId})`);
    const told = await tellCustomer(ctx, card.partyId, (l) => ({ ...text('counterRate', l, { no: card.number, rate: b.rate!.toFixed(2) }), data: { kind: 'order', id } }));
    return { id, status: 'PENDING_APPROVAL', action: 'counter', number: card.number, rate: b.rate, by: me, at: new Date().toISOString(), notified: told, ...(await nextOf(ctx, id)) };
  }
  await docs.docAction(oc, TYPES.SALES_ORDER, id, b.action, b.reason);
  const told = { app: await hasApp(ctx, card.partyId), whatsapp: false };
  return {
    id, status: b.action === 'approve' ? 'OPEN' : 'REJECTED', action: b.action, number: card.number, partyName: card.partyName, item: card.item, grade: card.grade, lot: card.lot,
    qty: card.qty, rate: card.rate, amount: card.amount, by: me, at: new Date().toISOString(), notified: told, ...(await nextOf(ctx, id))
  };
}

async function assertCanApprove(ctx: Ctx) {
  // the same rule as approving (documents.docAction): an ADMIN, or a user given the Sales Order Apporval menu (form 87)
  if (ctx.role === 'ADMIN') return;
  const r = await rightsOf(ctx.db, ctx.userId);
  if (!r || !String(r[87] ?? '').includes('S')) throw forbidden('You do not have the Sales Order Apporval right');
}
async function hasApp(ctx: Ctx, partyId: number) {
  const mobiles = await customerMobiles(ctx.db, partyId);
  if (!mobiles.length) return false;
  const r = (await ctx.db.execute<Row>(sql`select 1 from push_tokens where app = 'customer' and mobile in (${sql.join(mobiles.map((m) => sql`${m}`), sql`, `)}) limit 1`)).rows;
  return r.length > 0;
}
async function tellCustomer(ctx: Ctx, partyId: number, build: LocalMsg) {
  const mobiles = await customerMobiles(ctx.db, partyId);
  const app = await hasApp(ctx, partyId);
  if (mobiles.length) await notifyCustomers(ctx.db, mobiles, build).catch(() => null);
  return { app, whatsapp: false };
}
/** the next order waiting for this user, for "Next approval · n left" */
async function nextOf(ctx: Ctx, exceptId: number) {
  const a = await approvals(ctx, { tab: 'pending' });
  const left = a.rows.filter((r) => r.id !== exceptId);
  return { nextId: left[0]?.id ?? null, left: left.length };
}

/* ------------------------------------------------------------------ customers */

type Tag = { label: string; tone: 'red' | 'orange' | 'green' | 'gray' };
function partyTag(p: { net: number; overdue: number; overdueDays: number; creditLimit: number }): { tag: Tag; kind: 'over' | 'limit' | '' ; sev: number } {
  const over = p.creditLimit > 0 && p.net > p.creditLimit + 0.5;
  const near = p.creditLimit > 0 && !over && p.net >= p.creditLimit * 0.9;
  if (over) return { tag: { label: 'Over limit', tone: 'red' }, kind: 'limit', sev: 4 };
  if (p.overdue > 0.5 && p.overdueDays > 90) return { tag: { label: '90+ days', tone: 'red' }, kind: 'over', sev: 3 };
  if (p.overdue > 0.5) return { tag: { label: `Overdue ${inr(p.overdue)}`, tone: 'red' }, kind: 'over', sev: 3 };
  if (near) return { tag: { label: 'Near limit', tone: 'orange' }, kind: 'limit', sev: 2 };
  return { tag: { label: 'On time', tone: 'green' }, kind: '', sev: 1 };
}

/** My customers: the user's parties with balance, last sauda and how they stand (All / Overdue / Credit limit) */
export async function customers(ctx: Ctx, q: { filter?: string; q?: string; all?: string }) {
  const sc = await scope(ctx, q.all);
  const needle = `%${S(q.q).trim()}%`;
  const list = (await ctx.db.execute<Row>(sql`
    select a.id, a.name, a.city, a.area, a.mobile, a.credit_limit as "creditLimit", g.id as "groupId", g.name as "groupName",
      (select max(v.date)::text from vouchers v where v.party_id = a.id and ${await grp.inCos(ctx, 'v.company_id')} and v.type = 'SALES_ORDER' and v.status not in ('CANCELLED','REJECTED')) as "lastSauda"
    from accounts a left join persons g on g.id = a.party_group_id and is_app_group(g)
    where a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE' ${sc.party('a')}
      ${S(q.q).trim() ? sql`and (a.name ilike ${needle} or a.city ilike ${needle} or a.area ilike ${needle} or a.mobile ilike ${needle} or g.name ilike ${needle})` : sql``}
    order by a.name limit 1000`)).rows;
  // a sales person's parties (or a search) only; the whole company when the list is most of it
  const pos = (await positions(ctx, list.length && list.length <= 500 ? list.map((a) => Number(a.id)) : undefined)).m;
  const rows = list.map((a) => {
    const p = pos.get(Number(a.id));
    const x = { net: p?.net ?? 0, overdue: p?.overdue ?? 0, overdueDays: p?.overdueDays ?? 0, creditLimit: N(a.creditLimit) };
    const t = partyTag(x);
    return { id: Number(a.id), name: S(a.name), place: S(a.area || a.city) || null, mobile: (a.mobile as string) || null, lastSauda: (a.lastSauda as string) || null,
      groupId: a.groupId ? Number(a.groupId) : null, groupName: (a.groupName as string) || null,
      balance: x.net, overdue: x.overdue, creditLimit: x.creditLimit, tag: t.tag, kind: t.kind, sev: t.sev };
  });
  // parties with nothing outstanding and no sauda this year are not "my customers" today unless searched for
  const active = S(q.q).trim() ? rows : rows.filter((r) => Math.abs(r.balance) > 0.5 || (r.lastSauda && r.lastSauda >= String(Number(today().slice(0, 4)) - 1) + today().slice(4)));
  const counts = { all: active.length, overdue: active.filter((r) => r.kind === 'over' || r.overdue > 0.5).length, limit: active.filter((r) => r.kind === 'limit').length };
  const f = q.filter === 'overdue' ? active.filter((r) => r.overdue > 0.5) : q.filter === 'limit' ? active.filter((r) => r.kind === 'limit') : active;
  f.sort((a, b) => b.sev - a.sev || b.overdue - a.overdue || b.balance - a.balance);
  // party groups (one owner, several firms): their firms together, with the group's total and its worst tag
  const gm = new Map<number, { id: number; name: string; firms: number; balance: number; overdue: number; sev: number; tag: Tag; lastSauda: string | null }>();
  for (const r of f) if (r.groupId) {
    const g = gm.get(r.groupId) ?? { id: r.groupId, name: S(r.groupName), firms: 0, balance: 0, overdue: 0, sev: 0, tag: r.tag, lastSauda: null };
    g.firms += 1; g.balance = r2(g.balance + r.balance); g.overdue = r2(g.overdue + r.overdue);
    if (r.sev > g.sev) { g.sev = r.sev; g.tag = r.tag; }
    if (r.lastSauda && (!g.lastSauda || r.lastSauda > g.lastSauda)) g.lastSauda = r.lastSauda;
    gm.set(r.groupId, g);
  }
  for (const g of gm.values()) if (g.tag.label.startsWith('Overdue')) g.tag = { label: `Overdue ${inr(g.overdue)}`, tone: 'red' };
  return { counts, outstanding: r2(active.reduce((s, r) => s + Math.max(0, r.balance), 0)), groups: [...gm.values()].map(({ sev: _s, ...g }) => g), rows: f.map(({ sev: _s, kind: _k, ...r }) => r) };
}

/** Customer 360: Overview (outstanding, ageing, credit, this year, party details) */
export async function customer(ctx: Ctx, id: number) {
  const a = (await ctx.db.execute<Row>(sql`select a.id, a.name, a.code, a.city, a.area, a.mobile, a.contact_person as "contactPerson", a.gstin, a.credit_limit as "creditLimit",
      a.credit_days as "creditDays", a.extra->>'P_Village' as village, a.extra->>'P_Samaj' as samaj, br.name as broker
    from accounts a left join persons br on br.id = a.broker_id where a.id = ${id} and a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER'`)).rows[0];
  if (!a) throw notFound('Party');
  const { m, bills } = await positions(ctx, [id]);
  const p = m.get(id);
  const aging = BUCKETS.map(([lo, hi]) => r2(bills.filter((b) => Number(b.partyId) === id && N(b.pending) > 0.005 && N(b.ageDays) >= lo && N(b.ageDays) <= hi).reduce((s, b) => s + N(b.pending), 0)));
  const fy = await docs.loadFy(ctx);
  const cos = await grp.inCos(ctx, 'company_id');
  const year = (await ctx.db.execute<Row>(sql`select
      (select count(*)::int from vouchers where party_id = ${id} and ${cos} and type = 'SALES_ORDER' and status not in ('CANCELLED','REJECTED') and date between ${fy.startDate} and ${fy.endDate}) as saudas,
      (select coalesce(sum(total_qty), 0) from vouchers where party_id = ${id} and ${cos} and type = 'SALE_BILL' and status <> 'CANCELLED' and date between ${fy.startDate} and ${fy.endDate}) as lifted,
      (select coalesce(sum(net_amount), 0) from vouchers where party_id = ${id} and ${cos} and type = 'SALE_BILL' and status <> 'CANCELLED' and date between ${fy.startDate} and ${fy.endDate}) as billed`)).rows[0];
  const most = (await ctx.db.execute<Row>(sql`select trim(coalesce(coalesce(nullif(l.brand, ''), b.name) || ' ', '') || coalesce(i.name, l.description, '')) as yarn, l.grade, sum(l.qty) as q
    from voucher_lines l join vouchers v on v.id = l.voucher_id left join items i on i.id = l.item_id left join brands b on b.id = i.brand_id
    where v.party_id = ${id} and ${await grp.inCos(ctx, 'v.company_id')} and v.type in ('SALE_BILL','SALES_ORDER') and v.status not in ('CANCELLED','REJECTED') and v.date between ${fy.startDate} and ${fy.endDate}
    group by 1, 2 order by 3 desc limit 1`)).rows[0];
  const last = (await ctx.db.execute<Row>(sql`select id, number, date::text as date from vouchers where party_id = ${id} and ${cos} and type = 'SALES_ORDER'
    and status not in ('CANCELLED','REJECTED') order by date desc, id desc limit 1`)).rows[0];
  const kyc = (await ctx.db.execute<Row>(sql`select k.status, k.details, (select count(*)::int from portal_files f where f.account_id = ${id} or f.kyc_id = k.id) as files
    from portal_kyc k where k.account_id = ${id} order by k.id desc limit 1`)).rows[0];
  const files = kyc ? N(kyc.files) : N((await ctx.db.execute<Row>(sql`select count(*)::int as n from portal_files where account_id = ${id}`)).rows[0]?.n);
  const kd = (kyc?.details ?? {}) as Row;
  const net = p?.net ?? 0, limit = N(a.creditLimit);
  return {
    group: await groupOf(ctx, id),
    id, name: S(a.name), code: (a.code as string) || null, place: [a.area, a.city].map(S).filter(Boolean).join(', ') || null, mobile: (a.mobile as string) || null,
    contactPerson: (a.contactPerson as string) || null,
    balance: net, overdue: p?.overdue ?? 0, aging, creditLimit: limit, creditDays: N(a.creditDays), limitLeft: limit > 0 ? r2(limit - net) : null,
    lastPayment: await lastPayment(ctx, id), paysInDays: await paysIn(ctx, id),
    year: { label: fy.label ?? null, saudas: N(year.saudas), liftedKg: r2(N(year.lifted)), billed: r2(N(year.billed)) },
    buysMost: most ? [S(most.yarn), most.grade].filter(Boolean).join(' · ') : null,
    lastSauda: last ? { id: Number(last.id), number: S(last.number), date: S(last.date) } : null,
    details: {
      gstin: (a.gstin as string) || null, broker: (a.broker as string) || null,
      looms: kd.looms ? [S(kd.looms), kd.loomType ? S(kd.loomType).toLowerCase() : null].filter(Boolean).join(' · ') : null,
      gaam: S(a.village || kd.gaam) || null, samaj: S(a.samaj || kd.samaj) || null,
      kyc: kyc ? { status: S(kyc.status), files } : files ? { status: 'ON_FILE', files } : null
    }
  };
}

/** Customer 360 › Saudas: the party's sales orders with the Customer app's status words */
export async function customerSaudas(ctx: Ctx, id: number) {
  const rows = await orderCards(ctx, sql`and v.party_id = ${id} and v.status <> 'CANCELLED'`, 50);
  if (!rows.length) return [];
  const sent = (await ctx.db.execute<Row>(sql`select ol.voucher_id as id, sum(sl.qty) as qty from voucher_lines ol
    join voucher_lines sl on sl.order_line_id = ol.id join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED'
    where ol.voucher_id in ${sql.raw('(' + rows.map((r) => r.id).join(',') + ')')} group by 1`)).rows;
  const sentOf = new Map(sent.map((s) => [Number(s.id), N(s.qty)]));
  return rows.map((r) => {
    const s = sentOf.get(r.id) ?? 0;
    const [label, tone] = r.status === 'PENDING_APPROVAL' ? (r.counterRate ? ['Counter sent', 'orange'] : r.offer !== null ? ['Rate offered', 'orange'] : ['Waiting approval', 'orange'])
      : r.status === 'REJECTED' ? ['Not approved', 'red'] : s >= r.qty - 0.5 && s > 0 ? ['Delivered', 'green'] : s > 0 ? ['Part dispatched', 'blue'] : ['Confirmed', 'green'];
    // the quantity (and what was sent) always with the rate per kg
    const qtyLine = s > 0 && s < r.qty - 0.5 ? `${Math.round(s).toLocaleString('en-IN')} of ${kgs(r.qty)} sent @ ₹ ${r.rate.toFixed(2)}`
      : `${kgs(r.qty)} @ ₹ ${r.rate.toFixed(2)}${r.offer !== null && r.status === 'PENDING_APPROVAL' ? ' offered' : ''}`;
    return { id: r.id, number: r.number, date: r.date, status: r.status, label, tone, yarn: [r.item, r.grade, r.lot].filter(Boolean).join(' · '), qtyLine, rate: r.rate, amount: r.amount, canReview: r.status === 'PENDING_APPROVAL' && !r.counterRate };
  });
}

/** Customer 360 › Ledger (this year, newest first, with particulars) */
export async function customerLedger(ctx: Ctx, id: number) {
  const ok = (await ctx.db.execute<Row>(sql`select 1 from accounts where id = ${id} and company_id = ${ctx.mcId} and kind = 'CUSTOMER'`)).rows.length;
  if (!ok) throw notFound('Party');
  const l = await grp.ledger(ctx, id);
  const part = await portal.particulars(ctx.db, (l.entries as Row[]).map((e) => Number(e.voucherId)));
  const month = today().slice(0, 7);
  const thisMonth = (l.entries as Row[]).filter((e) => S(e.date).slice(0, 7) === month);
  return {
    closing: N(l.closing), closingType: l.closingType, monthDebit: r2(thisMonth.reduce((s, e) => s + N(e.debit), 0)), monthCredit: r2(thisMonth.reduce((s, e) => s + N(e.credit), 0)),
    entries: (l.entries as Row[]).slice().reverse().slice(0, 100).map((e) => ({ id: Number(e.id), date: S(e.date), type: S(e.type), number: S(e.number), debit: N(e.debit), credit: N(e.credit),
      balance: N(e.balance), balanceType: e.balanceType, particulars: part.get(Number(e.voucherId)) ?? S(e.narration) }))
  };
}

/** Customer 360 › Bills: pending bills, oldest first */
export async function customerBills(ctx: Ctx, id: number) {
  const os = await grp.outstanding(ctx, { partyIds: [id] });
  const bills = (os.bills as Row[]).filter((b) => N(b.pending) > 0.005).sort((a, b) => S(a.date).localeCompare(S(b.date)))
    .map((b) => ({ id: Number(b.id), number: S(b.number), date: S(b.date), dueDate: (b.dueDate as string) || null, amount: N(b.net), pending: N(b.pending), ageDays: N(b.ageDays), overdueDays: N(b.overdueDays) }));
  return { total: r2(bills.reduce((s, b) => s + b.pending, 0)), bills };
}

/** Send statement / Payment reminder: the party's outstanding on WhatsApp, through the ERP's message queue */
export async function remind(ctx: Ctx, id: number, raw: unknown) {
  const b = z.object({ kind: z.enum(['statement', 'reminder']) }).parse(raw);
  const ok = (await ctx.db.execute<Row>(sql`select 1 from accounts where id = ${id} and company_id = ${ctx.mcId} and kind = 'CUSTOMER'`)).rows.length;
  if (!ok) throw notFound('Party');
  const r = await share.shareOutstanding(ctx, { qs: `parties=${id}&companies=${await coList(ctx)}`, channel: 'whatsapp', title: b.kind === 'reminder' ? 'Payment reminder' : 'Statement' });
  if (b.kind === 'reminder') {
    // a reminder is also a follow-up in Payment Followup (old PaymentFollowUpMst), so the office sees who was reminded
    await ctx.db.execute(sql`insert into payment_followups (company_id, entry_company_id, no, party_id, date, description, user_id, next_days, count_no, status, side, created_by_id)
      values (${ctx.mcId}, ${ctx.companyId}, (select coalesce(max(no), 0) + 1 from payment_followups where company_id = ${ctx.mcId}), ${id}, ${today()},
        'Payment reminder sent on WhatsApp from the Sales app', ${ctx.userId}, 0,
        (select count(*)::int + 1 from payment_followups where party_id = ${id} and status = 'OPEN'), 'CLOSE', 'Sale', ${ctx.userId})`);
  }
  return { ok: true, to: r.sent };
}

/** the statement on WhatsApp covers every company of the group (the outstanding print takes a company list) */
const coList = async (ctx: Ctx) => (await grp.cosOf(ctx)).map((c) => c.id).join(',');

/* ------------------------------------------------------------------ party groups */

/** the party group (Master › Persons › Party Group) a firm belongs to, with its firms' totals */
async function groupOf(ctx: Ctx, partyId: number) {
  const g = (await ctx.db.execute<Row>(sql`select g.id, g.name from accounts a join persons g on g.id = a.party_group_id and is_app_group(g) where a.id = ${partyId}`)).rows[0];
  if (!g) return null;
  const ids = (await ctx.db.execute<Row>(sql`select id from accounts where party_group_id = ${Number(g.id)} and kind = 'CUSTOMER' and status <> 'INACTIVE'`)).rows.map((r) => Number(r.id));
  if (!ids.length) return null;
  const pos = (await positions(ctx, ids)).m;
  return { id: Number(g.id), name: S(g.name), firms: ids.length, balance: r2(ids.reduce((s, i) => s + (pos.get(i)?.net ?? 0), 0)), overdue: r2(ids.reduce((s, i) => s + (pos.get(i)?.overdue ?? 0), 0)) };
}

/** Group screen: one owner, several firms — together and firm by firm */
export async function group(ctx: Ctx, id: number, q: { all?: string } = {}) {
  const g = (await ctx.db.execute<Row>(sql`select id, name, phone, email, address1, city from persons p where id = ${id} and company_id = ${ctx.mcId} and is_app_group(p)`)).rows[0];
  if (!g) throw notFound('Party group');
  const sc = await scope(ctx, q.all);
  const list = (await ctx.db.execute<Row>(sql`select a.id, a.name, a.city, a.area, a.mobile, a.gstin, a.credit_limit as "creditLimit",
      (select max(v.date)::text from vouchers v where v.party_id = a.id and v.type = 'SALES_ORDER' and v.status not in ('CANCELLED','REJECTED')) as "lastSauda"
    from accounts a where a.party_group_id = ${id} and a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE' ${sc.party('a')} order by a.name`)).rows;
  if (!list.length) throw notFound('Party group');
  const { m, bills } = await positions(ctx, list.map((a) => Number(a.id)));
  const ids = new Set(list.map((a) => Number(a.id)));
  const firms = list.map((a) => {
    const p = m.get(Number(a.id));
    const x = { net: p?.net ?? 0, overdue: p?.overdue ?? 0, overdueDays: p?.overdueDays ?? 0, creditLimit: N(a.creditLimit) };
    return { id: Number(a.id), name: S(a.name), place: S(a.area || a.city) || null, mobile: (a.mobile as string) || null, gstin: (a.gstin as string) || null,
      lastSauda: (a.lastSauda as string) || null, balance: x.net, overdue: x.overdue, creditLimit: x.creditLimit, tag: partyTag(x).tag };
  });
  const mine = bills.filter((b) => ids.has(Number(b.partyId)) && N(b.pending) > 0.005);
  const aging = BUCKETS.map(([lo, hi]) => r2(mine.filter((b) => N(b.ageDays) >= lo && N(b.ageDays) <= hi).reduce((s, b) => s + N(b.pending), 0)));
  const limit = r2(firms.reduce((s, f) => s + f.creditLimit, 0));
  const balance = r2(firms.reduce((s, f) => s + f.balance, 0));
  const fy = await docs.loadFy(ctx);
  const cos = await grp.inCos(ctx, 'company_id');
  const year = (await ctx.db.execute<Row>(sql`select
      (select count(*)::int from vouchers where party_id in ${sql.raw('(' + [...ids].join(',') + ')')} and ${cos} and type = 'SALES_ORDER' and status not in ('CANCELLED','REJECTED') and date between ${fy.startDate} and ${fy.endDate}) as saudas,
      (select coalesce(sum(total_qty), 0) from vouchers where party_id in ${sql.raw('(' + [...ids].join(',') + ')')} and ${cos} and type = 'SALE_BILL' and status <> 'CANCELLED' and date between ${fy.startDate} and ${fy.endDate}) as lifted,
      (select coalesce(sum(net_amount), 0) from vouchers where party_id in ${sql.raw('(' + [...ids].join(',') + ')')} and ${cos} and type = 'SALE_BILL' and status <> 'CANCELLED' and date between ${fy.startDate} and ${fy.endDate}) as billed`)).rows[0];
  return {
    id, name: S(g.name), phone: (g.phone as string) || null, place: S(g.city) || null,
    balance, overdue: r2(firms.reduce((s, f) => s + f.overdue, 0)), aging, creditLimit: limit, limitLeft: limit > 0 ? r2(limit - balance) : null,
    year: { saudas: N(year.saudas), liftedKg: r2(N(year.lifted)), billed: r2(N(year.billed)) },
    firms
  };
}

/** the group's outstanding (all its firms, one statement) on WhatsApp to the group's number */
export async function groupRemind(ctx: Ctx, id: number, raw: unknown) {
  const b = z.object({ kind: z.enum(['statement', 'reminder']) }).parse(raw);
  const g = (await ctx.db.execute<Row>(sql`select id from persons where id = ${id} and company_id = ${ctx.mcId} and role = 'PARTY_GROUP'`)).rows[0];
  if (!g) throw notFound('Party group');
  const r = await share.shareOutstanding(ctx, { qs: `partyGroups=${id}&companies=${await coList(ctx)}`, channel: 'whatsapp', title: b.kind === 'reminder' ? 'Payment reminder' : 'Statement' });
  return { ok: true, to: r.sent };
}

/* ------------------------------------------------------------------ collections */

/** Collections: Overdue / This week / Promised, and the three tiles */
export async function collections(ctx: Ctx, q: { tab?: string; all?: string }) {
  const sc = await scope(ctx, q.all);
  const mine = sc.everything ? null : new Set((await ctx.db.execute<Row>(sql`select id from accounts a where a.company_id = ${ctx.mcId} ${sc.party('a')}`)).rows.map((r) => Number(r.id)));
  // a sales person's parties: theirs alone; many (or the whole company): the shared outstanding, filtered below
  const os = mine && !mine.size ? { bills: [] as Row[] } : await grp.outstanding(ctx, mine && mine.size <= SHARED_ABOVE ? { partyIds: [...mine] } : {});
  const bills = (os.bills as Row[]).filter((b) => N(b.pending) > 0.005 && (!mine || mine.has(Number(b.partyId))));
  const t = today(), week = new Date(Date.parse(t) + 7 * 86_400_000).toISOString().slice(0, 10);
  const due = (b: Row) => S(b.dueDate).slice(0, 10);
  const overdueBills = bills.filter((b) => N(b.overdueDays) > 0);
  const weekBills = bills.filter((b) => N(b.overdueDays) === 0 && due(b) && due(b) >= t && due(b) <= week);
  const got = (await ctx.db.execute<Row>(sql`select coalesce(sum(v.net_amount), 0) as s from vouchers v join accounts a on a.id = v.party_id
    where ${await grp.inCos(ctx, 'v.company_id')} and v.type = 'RECEIPT' and v.status <> 'CANCELLED' and to_char(v.date, 'YYYY-MM') = ${t.slice(0, 7)} and a.kind = 'CUSTOMER' ${sc.party('a')}`)).rows[0];
  const promises = (await ctx.db.execute<Row>(sql`select f.party_id as "partyId", f.date::text as date, f.next_date::text as "nextDate", f.description, a.name, a.mobile,
      f.promised_amount as "promisedAmount",
      (select coalesce(sum(v.net_amount), 0) from vouchers v where v.party_id = f.party_id and v.type = 'RECEIPT' and v.status <> 'CANCELLED' and v.date >= f.date) as "paidSince"
    from payment_followups f join accounts a on a.id = f.party_id
    where f.company_id = ${ctx.mcId} and f.status = 'OPEN' and f.next_date is not null and coalesce(f.side, 'Sale') <> 'Purchase' ${sc.party('a')}
    order by f.next_date desc, f.id desc`)).rows; // a party's latest promise first (it is the one shown)

  const byParty = (list: Row[]) => {
    const m = new Map<number, Row[]>();
    for (const b of list) m.set(Number(b.partyId), [...(m.get(Number(b.partyId)) ?? []), b]);
    return m;
  };
  const meta = async (ids: number[]) => {
    if (!ids.length) return new Map<number, Row>();
    const r = (await ctx.db.execute<Row>(sql`select a.id, a.name, a.mobile,
        (select max(v.date)::text from vouchers v where v.party_id = a.id and v.type = 'SALES_ORDER' and v.status not in ('CANCELLED','REJECTED')) as "lastSauda",
        (select row_to_json(x) from (select date::text as date, net_amount as amount from vouchers where party_id = a.id and type = 'RECEIPT' and status <> 'CANCELLED' order by date desc, id desc limit 1) x) as "lastPay",
        (select row_to_json(x) from (select date::text as date, next_date::text as "nextDate" from payment_followups where party_id = a.id and status = 'OPEN' and next_date is not null order by next_date desc limit 1) x) as promise
      from accounts a where a.id in ${sql.raw('(' + ids.join(',') + ')')}`)).rows;
    return new Map(r.map((x) => [Number(x.id), x]));
  };
  const dm = (d: unknown) => (d ? S(d).slice(0, 10).split('-').reverse().slice(0, 2).join('-') : '');
  const tab = q.tab === 'week' ? 'week' : q.tab === 'promised' ? 'promised' : 'overdue';
  const od = byParty(overdueBills), wk = byParty(weekBills);
  let rows: Row[] = [];
  if (tab === 'overdue') {
    const info = await meta([...od.keys()]);
    const paysOf = await paysInOf(ctx, [...od.keys()]);
    rows = await Promise.all([...od.entries()].map(async ([pid, bs]) => {
      const x = info.get(pid) ?? {};
      const amount = r2(bs.reduce((s, b) => s + N(b.pending), 0));
      const oldest = Math.max(...bs.map((b) => N(b.ageDays)));
      // the bill numbers when they fit on the line (as the design), else the oldest bill's age
      const nums = bs.map((b) => S(b.number)).join(', ');
      const youngest = Math.min(...bs.map((b) => N(b.ageDays)));
      const sub = bs.length <= 2 && nums.length <= 18 ? `${nums} · ${youngest === oldest ? oldest : `${youngest}–${oldest}`} days` : `Oldest bill ${oldest} days`;
      const lastPay = x.lastPay as Row | null, prom = x.promise as Row | null;
      const pays = paysOf.get(pid) ?? null;
      const note = prom && S(prom.nextDate) < t ? `Promised ${dm(prom.nextDate)} · not paid`
        : prom ? `Promised for ${dm(prom.nextDate)}`
        : x.lastSauda && S(x.lastSauda) < new Date(Date.parse(t) - 60 * 86_400_000).toISOString().slice(0, 10) ? `No sauda since ${dm(x.lastSauda)}`
        : pays !== null ? `Usually pays in ${pays} days`
        : lastPay ? `Last paid ${dm(lastPay.date)} · ${inr(N(lastPay.amount))}` : 'No payment yet';
      return { partyId: pid, name: S(x.name), mobile: (x.mobile as string) || null, amount, sub, hot: true, note, oldest };
    }));
    rows.sort((a, b) => N(b.oldest) - N(a.oldest) || N(b.amount) - N(a.amount));
  } else if (tab === 'week') {
    const info = await meta([...wk.keys()]);
    rows = [...wk.entries()].map(([pid, bs]) => {
      const x = info.get(pid) ?? {};
      const first = bs.map(due).sort()[0];
      const late = od.has(pid);
      return { partyId: pid, name: S(x.name), mobile: (x.mobile as string) || null, amount: r2(bs.reduce((s, b) => s + N(b.pending), 0)),
        sub: `Due ${dm(first)} · ${bs.length} ${bs.length === 1 ? 'bill' : 'bills'}`, hot: false, note: late ? 'Also has overdue bills' : 'Pays on time', first };
    }).sort((a, b) => S(a.first).localeCompare(S(b.first)));
  } else {
    const seen = new Set<number>();
    for (const p of promises) {
      const pid = Number(p.partyId);
      if (seen.has(pid) || (mine && !mine.has(pid))) continue;
      seen.add(pid);
      const pend = bills.filter((b) => Number(b.partyId) === pid);
      const amount = r2((od.get(pid) ?? pend).reduce((s, b) => s + N(b.pending), 0));
      // kept: the party paid what it promised (or anything, when no amount was named) since the promise
      const promised = p.promisedAmount === null || p.promisedAmount === undefined ? null : N(p.promisedAmount);
      const paid = N(p.paidSince);
      const kept = promised !== null ? paid + 0.5 >= promised : paid > 0.5;
      const late = !kept && S(p.nextDate) < t;
      // a promise long past (often left open in the old software): shown last, for the office to close
      const stale = late && S(p.nextDate) < new Date(Date.parse(t) - follow.DUE_DAYS * 86_400_000).toISOString().slice(0, 10);
      const what = promised !== null ? `${inr(promised)} promised for ${dm(p.nextDate)}` : `Promised for ${dm(p.nextDate)}`;
      const when = (d: unknown) => S(d).slice(0, 10).split('-').reverse().join('-');
      rows.push({ partyId: pid, name: S(p.name), mobile: (p.mobile as string) || null, amount,
        sub: stale ? `Old follow-up of ${when(p.nextDate)} · still open` : `${what}${kept ? ` · paid ${inr(paid)}` : late ? ' · not paid' : paid > 0.5 ? ` · ${inr(paid)} paid so far` : ''}`,
        hot: late && !stale, kept, stale, note: `${S(p.description).slice(0, 60)}${p.date ? ` · ${dm(p.date)}` : ''}`, first: S(p.nextDate), promised });
    }
    // still to come and late first (by date), then kept, then old ones still open
    const rank = (r: Row) => (r.stale ? 2 : r.kept ? 1 : 0);
    rows.sort((a, b) => rank(a) - rank(b) || (a.stale ? S(b.first).localeCompare(S(a.first)) : S(a.first).localeCompare(S(b.first))));
  }
  return {
    date: t, month: new Date(t + 'T00:00:00Z').toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }),
    tiles: { overdue: r2(overdueBills.reduce((s, b) => s + N(b.pending), 0)), week: r2(weekBills.reduce((s, b) => s + N(b.pending), 0)), got: r2(N(got?.s)) },
    counts: { overdue: od.size, week: wk.size, promised: new Set(promises.filter((p) => !mine || mine.has(Number(p.partyId))).map((p) => Number(p.partyId))).size },
    rows: rows.map(({ oldest: _o, first: _f, ...r }) => r)
  };
}

/* ------------------------------------------------------------------ customer side of a counter rate */

/** the customer accepts the rate sales sent back (the order is booked at it) or declines it (the order is cancelled) */
export async function answerCounter(ctxOfOrder: Ctx, id: number, accept: boolean) {
  const v = (await ctxOfOrder.db.execute<Row>(sql`select id, number, status, extra from vouchers where id = ${id} and type = 'SALES_ORDER'`)).rows[0];
  if (!v) throw notFound('Order');
  const x = (v.extra ?? {}) as Record<string, string>;
  if (v.status !== 'PENDING_APPROVAL' || !x.counterRate) throw conflict('There is no new rate waiting on this sauda');
  if (accept) await noOrderIfBlocked(ctxOfOrder, id);
  const rate = N(x.counterRate);
  const by = N(x.counterBy);
  const clear = sql`update vouchers set extra = (coalesce(extra, '{}'::jsonb) - 'counterRate' - 'counterBy' - 'counterAt') || ${JSON.stringify({ counterAnswer: accept ? 'ACCEPTED' : 'DECLINED', counterAnsweredRate: x.counterRate })}::jsonb where id = ${id}`;
  // the decision is the sales person's who sent the rate
  const ctx: Ctx = { ...ctxOfOrder, userId: by || ctxOfOrder.userId, role: 'ADMIN' };
  if (!accept) {
    await ctx.db.execute(clear);
    await docs.docAction(ctx, TYPES.SALES_ORDER, id, 'cancel', `Customer declined ₹ ${rate.toFixed(2)}/kg`);
    return { id, status: 'CANCELLED' };
  }
  const d = (await docs.getDoc(ctx, TYPES.SALES_ORDER, id)) as Row & { lines: Row[] };
  await docs.updateDoc(ctx, TYPES.SALES_ORDER, id, { ...d, lines: d.lines.map((l) => ({ ...l, rate })) });
  await ctx.db.execute(clear);
  await ctx.db.execute(sql`update vouchers set status = 'PENDING_APPROVAL' where id = ${id} and status <> 'PENDING_APPROVAL'`);
  await docs.docAction(ctx, TYPES.SALES_ORDER, id, 'approve', `Customer accepted ₹ ${rate.toFixed(2)}/kg`);
  return { id, status: 'OPEN', rate };
}

/* ------------------------------------------------------------------ stock */

export const stockReport = (ctx: Ctx) => catalog.stockReport(ctx.db, ctx.mcId);
