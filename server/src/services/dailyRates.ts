/**
 * Daily Rate List: the day's selling rate per kg of every item (optionally per brand and grade), with a floor
 * ("minimum rate") below which a sauda needs approval. One list per date, kept under the master company (the
 * company whose items and brands the group shares). A list is a draft until it is published; the Customer and
 * Sales apps always read the latest published list on or before today. Editing an already published list changes
 * what the apps show at once (publish again to notify the customers).
 */
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { badRequest, unprocessable } from '../lib/errors.js';
import { requireRole, MASTER_WRITE, type Ctx } from './context.js';
import { ratesPublished } from './push.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? '').slice(0, 10));
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10); // India date
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date as YYYY-MM-DD');
/**
 * Payment terms (as on the old saudas): VND, pay within 1 day, at the list rate; Dhara, 15 days, at the list rate plus
 * the list's Dhara difference per kg (usually ₹1, sometimes ₹1.50 — set with each day's list). More days than Dhara take
 * the Dhara rate and wait for approval. The rates kept on a list are always the VND rates.
 */
export const VND_DAYS = 1;
export const DHARA_DAYS = 15;
export const DEFAULT_DHARA_EXTRA = 1;
export const isDhara = (creditDays: number | null | undefined) => Number(creditDays ?? 0) > VND_DAYS;
export const TERMS = { vndDays: VND_DAYS, dharaDays: DHARA_DAYS };
const EXTRA = z.coerce.number().min(0, 'The Dhara difference cannot be negative').max(20, 'At most ₹ 20 a kg').multipleOf(0.01);

/** the Dhara difference of a date's list: its own, else the last list's before it, else ₹1 */
export async function dharaExtraOf(db: Tx, mcId: number, date: string) {
  const r = (await db.execute<{ x: string | null }>(sql`select dhara_extra as x from daily_rate_lists where company_id = ${mcId} and date <= ${date} order by date desc limit 1`)).rows[0];
  return r?.x == null ? DEFAULT_DHARA_EXTRA : Number(r.x);
}

const keyOf = (r: Record<string, unknown>) => `${Number(r.itemId)}|${Number(r.brandId) || 0}|${String(r.grade ?? '').trim().toUpperCase()}`;

/** the latest list date before `date` (any status), to show yesterday's rate and the change */
export async function prevDate(db: Tx, mcId: number, date: string) {
  const r = await db.execute<{ d: string | null }>(sql`select max(date)::text as d from daily_rates where company_id = ${mcId} and date < ${date}`);
  return r.rows[0]?.d ?? null;
}

async function ratesOn(db: Tx, mcId: number, date: string | null) {
  if (!date) return [] as Row[];
  return (await db.execute<Row>(sql`
    select r.item_id as "itemId", r.brand_id as "brandId", r.grade, r.rate, r.min_rate as "minRate", r.remark, r.updated_at as "updatedAt", u.name as "updatedBy"
    from daily_rates r left join users u on u.id = r.updated_by_id
    where r.company_id = ${mcId} and r.date = ${date}`)).rows;
}

/** the list of one date for the ERP screen: every rate of that date, plus each item that has none yet */
export async function getList(ctx: Ctx, q: { date?: string }) {
  const date = q.date ? DATE.parse(q.date) : today();
  const prev = await prevDate(ctx.db, ctx.mcId, date);
  const [cur, old, head, items, brands, grades] = await Promise.all([
    ratesOn(ctx.db, ctx.mcId, date),
    ratesOn(ctx.db, ctx.mcId, prev),
    ctx.db.execute<Row>(sql`select l.note, l.published_at as "publishedAt", l.valid_till as "validTill", l.dhara_extra as "dharaExtra", u.name as "publishedBy" from daily_rate_lists l left join users u on u.id = l.published_by_id
      where l.company_id = ${ctx.mcId} and l.date = ${date}`),
    ctx.db.execute<Row>(sql`select i.id, i.name, i.code, i.type, i.brand_id as "brandId", i.rate, g.name as "groupName"
      from items i left join item_groups g on g.id = i.group_id
      where i.company_id = ${ctx.mcId} and i.is_active and not i.is_general order by g.name nulls last, i.name`),
    ctx.db.execute<Row>(sql`select id, name from brands where company_id = ${ctx.mcId} order by name`),
    ctx.db.execute<Row>(sql`select trim(name) as name from master_values where company_id = ${ctx.mcId} and kind = 'GRADE' order by name`)
  ]);
  const itemBy = new Map(items.rows.map((i) => [Number(i.id), i]));
  const brandBy = new Map(brands.rows.map((b) => [Number(b.id), String(b.name)]));
  const oldBy = new Map(old.map((r) => [keyOf(r), r]));
  const row = (r: Row, has: boolean) => {
    const it = itemBy.get(Number(r.itemId));
    const p = oldBy.get(keyOf(r));
    const rate = has ? N(r.rate) : null;
    const prevRate = p ? N(p.rate) : null;
    return {
      key: keyOf(r), itemId: Number(r.itemId), itemName: String(it?.name ?? '?'), itemCode: it?.code ?? null, itemType: it?.type ?? null, groupName: it?.groupName ?? null,
      brandId: N(r.brandId), brandName: r.brandId ? brandBy.get(Number(r.brandId)) ?? null : null, grade: (r.grade as string) || null,
      rate, minRate: has ? N(r.minRate) : null, remark: has ? (r.remark as string) ?? null : null,
      prevRate, change: rate !== null && prevRate !== null ? r2(rate - prevRate) : null,
      updatedBy: has ? (r.updatedBy as string) ?? null : null, updatedAt: has ? r.updatedAt ?? null : null
    };
  };
  const seen = new Set(cur.map(keyOf));
  const rows = cur.filter((r) => itemBy.has(Number(r.itemId))).map((r) => row(r, true));
  // what yesterday had and today has not yet (shown empty, so nothing is forgotten)
  for (const p of old) if (!seen.has(keyOf(p)) && itemBy.has(Number(p.itemId))) { rows.push(row(p, false)); seen.add(keyOf(p)); }
  // items never rated yet: one plain row each
  for (const it of items.rows) { if (![...seen].some((s) => s.startsWith(Number(it.id) + '|'))) rows.push(row({ itemId: it.id, brandId: null, grade: null }, false)); }
  rows.sort((a, b) => String(a.groupName ?? '~').localeCompare(String(b.groupName ?? '~')) || a.itemName.localeCompare(b.itemName) || String(a.brandName ?? '').localeCompare(String(b.brandName ?? '')) || String(a.grade ?? '').localeCompare(String(b.grade ?? '')));
  const h = head.rows[0];
  return {
    date, prevDate: prev, today: today(),
    status: h?.publishedAt ? 'PUBLISHED' : cur.length ? 'DRAFT' : 'EMPTY',
    publishedAt: h?.publishedAt ?? null, publishedBy: h?.publishedBy ?? null, note: (h?.note as string) ?? null, validTill: h?.validTill ?? null,
    // Dhara (15 days) = each rate + this; the list's own, else carried from the last list
    dharaExtra: h?.dharaExtra != null ? Number(h.dharaExtra) : await dharaExtraOf(ctx.db, ctx.mcId, date), terms: TERMS,
    rated: rows.filter((r) => r.rate !== null).length, rows,
    items: items.rows.map((i) => ({ id: Number(i.id), name: i.name, groupName: i.groupName, brandId: N(i.brandId) })),
    brands: brands.rows.map((b) => ({ id: Number(b.id), name: b.name })),
    grades: grades.rows.map((g) => String(g.name))
  };
}

const SaveRow = z.object({
  itemId: z.coerce.number().int().positive(),
  brandId: z.coerce.number().int().positive().nullable().optional(),
  grade: z.string().trim().max(40).nullable().optional(),
  rate: z.coerce.number().min(0).max(100000).nullable(),
  minRate: z.coerce.number().min(0).max(100000).nullable().optional(),
  remark: z.string().trim().max(200).nullable().optional()
});
const Save = z.object({ date: DATE, rows: z.array(SaveRow).max(5000), note: z.string().trim().max(500).nullable().optional(), dharaExtra: EXTRA.optional() });

/** save the rows of one date: a row with a rate is written, a row without one is taken off the list */
export async function save(ctx: Ctx, raw: unknown) {
  requireRole(ctx, MASTER_WRITE, 'change the daily rates');
  const b = Save.parse(raw);
  const own = new Set((await ctx.db.execute<{ id: number }>(sql`select id from items where company_id = ${ctx.mcId}`)).rows.map((r) => Number(r.id)));
  let saved = 0, removed = 0;
  for (const r of b.rows) {
    if (!own.has(r.itemId)) throw badRequest('Item ' + r.itemId + ' is not one of this company’s items');
    const grade = r.grade?.trim().toUpperCase() || null;
    const brandId = r.brandId || null;
    if (r.rate === null || r.rate === undefined) {
      const d = await ctx.db.execute(sql`delete from daily_rates where company_id = ${ctx.mcId} and date = ${b.date} and item_id = ${r.itemId}
        and coalesce(brand_id, 0) = ${brandId ?? 0} and coalesce(grade, '') = ${grade ?? ''}`);
      removed += d.rowCount ?? 0;
      continue;
    }
    if (r.minRate !== null && r.minRate !== undefined && r.minRate > r.rate) throw unprocessable('Minimum rate is above the rate (' + r.minRate + ' > ' + r.rate + ')');
    await ctx.db.execute(sql`
      insert into daily_rates (company_id, date, item_id, brand_id, grade, rate, min_rate, remark, updated_by_id, updated_at)
      values (${ctx.mcId}, ${b.date}, ${r.itemId}, ${brandId}, ${grade}, ${r.rate}, ${r.minRate ?? null}, ${r.remark || null}, ${ctx.userId}, now())
      on conflict (company_id, date, item_id, coalesce(brand_id, 0), coalesce(grade, ''))
      do update set rate = excluded.rate, min_rate = excluded.min_rate, remark = excluded.remark, updated_by_id = excluded.updated_by_id, updated_at = now()`);
    saved++;
  }
  if (b.note !== undefined) await setNote(ctx, b.date, b.note ?? null);
  if (b.dharaExtra !== undefined) await setDharaExtra(ctx, b.date, b.dharaExtra);
  return { date: b.date, saved, removed };
}

async function setNote(ctx: Ctx, date: string, note: string | null) {
  await ctx.db.execute(sql`insert into daily_rate_lists (company_id, date, note, dhara_extra) values (${ctx.mcId}, ${date}, ${note}, ${await dharaExtraOf(ctx.db, ctx.mcId, date)})
    on conflict (company_id, date) do update set note = excluded.note`);
}

/** the Dhara difference of a date's list (each rate + this for 15 days' credit) */
export async function setDharaExtra(ctx: Ctx, date: string, extra: number) {
  requireRole(ctx, MASTER_WRITE, 'change the daily rates');
  await ctx.db.execute(sql`insert into daily_rate_lists (company_id, date, dhara_extra) values (${ctx.mcId}, ${date}, ${EXTRA.parse(extra)})
    on conflict (company_id, date) do update set dhara_extra = excluded.dhara_extra`);
}

/** copy another day's list (usually yesterday's) into a date; rates already on that date are kept */
export async function copy(ctx: Ctx, raw: unknown) {
  requireRole(ctx, MASTER_WRITE, 'change the daily rates');
  const b = z.object({ from: DATE.optional(), to: DATE }).parse(raw);
  const from = b.from ?? (await prevDate(ctx.db, ctx.mcId, b.to));
  if (!from) throw unprocessable('There is no earlier rate list to copy');
  if (from === b.to) throw badRequest('Choose another date to copy from');
  const r = await ctx.db.execute(sql`
    insert into daily_rates (company_id, date, item_id, brand_id, grade, rate, min_rate, remark, updated_by_id, updated_at)
    select company_id, ${b.to}::date, item_id, brand_id, grade, rate, min_rate, remark, ${ctx.userId}, now() from daily_rates
    where company_id = ${ctx.mcId} and date = ${from}
    on conflict do nothing`);
  return { from, to: b.to, copied: r.rowCount ?? 0 };
}

/**
 * Fill a date's list from the saudas: every yarn / grade (/ brand) booked in the last `days` days before that date gets
 * the rate of its latest booked sauda (approved: open, part delivered or completed — not one waiting, whose rate may
 * be an offer), so the office only changes what moved and publishes.
 * Rates already on the date are kept unless `overwrite`; the minimum rate is kept, or the floor of the day before.
 */
export async function fromOrders(ctx: Ctx, raw: unknown) {
  requireRole(ctx, MASTER_WRITE, 'change the daily rates');
  const b = z.object({ date: DATE, days: z.coerce.number().int().min(1).max(365).default(30), overwrite: z.boolean().default(false) }).parse(raw);
  const prev = await prevDate(ctx.db, ctx.mcId, b.date);
  // the list keeps VND rates: a sauda on Dhara (more than 1 day's credit) gives its rate less the Dhara difference
  const extra = await dharaExtraOf(ctx.db, ctx.mcId, b.date);
  const r = await ctx.db.execute<Row>(sql`
    with latest as (
      select distinct on (l.item_id, coalesce(br.id, 0), upper(regexp_replace(btrim(coalesce(l.grade, '')), '\s+', ' ', 'g')))
        l.item_id, br.id as brand_id, nullif(upper(regexp_replace(btrim(coalesce(l.grade, '')), '\s+', ' ', 'g')), '') as grade,
        case when coalesce(v.credit_days, 0) > ${VND_DAYS} then greatest(l.rate - ${extra}, 0.01) else l.rate end as rate,
        coalesce(v.credit_days, 0) > ${VND_DAYS} as dhara, v.number, v.date
      from voucher_lines l join vouchers v on v.id = l.voucher_id
        join items i on i.id = l.item_id and i.company_id = ${ctx.mcId} and i.is_active
        left join brands br on br.company_id = ${ctx.mcId} and upper(btrim(br.name)) = upper(btrim(l.brand))
      where v.type = 'SALES_ORDER' and v.status in ('OPEN', 'PARTIAL', 'COMPLETED') and l.rate > 0
        and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})
        and v.date <= ${b.date} and v.date > ${b.date}::date - ${b.days}::int
      order by l.item_id, coalesce(br.id, 0), upper(regexp_replace(btrim(coalesce(l.grade, '')), '\s+', ' ', 'g')), v.date desc, v.id desc)
    insert into daily_rates (company_id, date, item_id, brand_id, grade, rate, min_rate, remark, updated_by_id, updated_at)
    select ${ctx.mcId}, ${b.date}::date, x.item_id, x.brand_id, x.grade, x.rate,
      (select p.min_rate from daily_rates p where p.company_id = ${ctx.mcId} and p.date = ${prev} and p.item_id = x.item_id
         and coalesce(p.brand_id, 0) = coalesce(x.brand_id, 0) and coalesce(p.grade, '') = coalesce(x.grade, '') and p.min_rate <= x.rate),
      'Sauda ' || x.number || ' of ' || to_char(x.date, 'DD-MM') || case when x.dhara then ' (Dhara, less ₹ ' || ${extra.toFixed(2)} || ')' else '' end, ${ctx.userId}, now()
    from latest x
    on conflict (company_id, date, item_id, coalesce(brand_id, 0), coalesce(grade, ''))
    do ${b.overwrite ? sql`update set rate = excluded.rate, remark = excluded.remark, updated_by_id = excluded.updated_by_id, updated_at = now()` : sql`nothing`}`);
  return { date: b.date, days: b.days, filled: r.rowCount ?? 0 };
}

/**
 * Every yarn sold in the last year gets a rate: yarns sold in the last 30 days take their latest sauda's rate, then
 * the ones last sold in 90 days, then in 365 — each pass only adds the yarns still missing, so the newest rate wins and
 * a rate already on the list is kept. (A list started from one recent sauda would otherwise hold that one rate.)
 */
export async function fillFromSaudas(ctx: Ctx, date: string) {
  let filled = 0;
  for (const days of [30, 90, 365]) filled += (await fromOrders(ctx, { date, days })).filled;
  return { date, filled };
}

/** publish a date's list: the apps show it from now on; returns how many rates went live */
export async function publish(ctx: Ctx, raw: unknown) {
  requireRole(ctx, MASTER_WRITE, 'publish the daily rates');
  const b = z.object({ date: DATE, note: z.string().trim().max(500).nullable().optional(), notify: z.boolean().optional(),
    /** until when the list holds, on its own date: "18:00" (India time); null = until the next list */
    validTill: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time as HH:MM').nullable().optional(),
    /** Dhara (15 days) = each rate + this per kg; omitted = the list's own, else the last list's */
    dharaExtra: EXTRA.optional() }).parse(raw);
  const till = b.validTill ? `${b.date}T${b.validTill}:00+05:30` : null;
  const n = Number((await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from daily_rates where company_id = ${ctx.mcId} and date = ${b.date}`)).rows[0].n);
  if (!n) throw unprocessable('There are no rates on ' + b.date + ' to publish');
  const extra = b.dharaExtra ?? (await dharaExtraOf(ctx.db, ctx.mcId, b.date));
  await ctx.db.execute(sql`insert into daily_rate_lists (company_id, date, note, published_at, published_by_id, valid_till, dhara_extra) values (${ctx.mcId}, ${b.date}, ${b.note ?? null}, now(), ${ctx.userId}, ${till}::timestamptz, ${extra})
    on conflict (company_id, date) do update set published_at = now(), published_by_id = excluded.published_by_id, note = coalesce(excluded.note, daily_rate_lists.note),
      valid_till = ${b.validTill === undefined ? sql`daily_rate_lists.valid_till` : sql`excluded.valid_till`},
      dhara_extra = ${b.dharaExtra === undefined ? sql`daily_rate_lists.dhara_extra` : sql`excluded.dhara_extra`}`);
  // customers with the app hear that today's rates are out (only for today's list, and only if asked to)
  const sent = b.notify !== false && b.date === today() ? (await ratesPublished(ctx.db, ctx.mcId, n).catch(() => ({ sent: 0 }))).sent : 0;
  return { date: b.date, rates: n, notified: sent, validTill: till, dharaExtra: b.dharaExtra ?? Number((await ctx.db.execute<{ x: string }>(sql`select dhara_extra as x from daily_rate_lists where company_id = ${ctx.mcId} and date = ${b.date}`)).rows[0].x) };
}

/** take a published list back to draft (the apps go back to the list published before it) */
export async function unpublish(ctx: Ctx, raw: unknown) {
  requireRole(ctx, MASTER_WRITE, 'change the daily rates');
  const b = z.object({ date: DATE }).parse(raw);
  await ctx.db.execute(sql`update daily_rate_lists set published_at = null, published_by_id = null where company_id = ${ctx.mcId} and date = ${b.date}`);
  return { date: b.date };
}

/** one item's rate over the last days (every brand / grade line of it), newest first */
export async function history(ctx: Ctx, q: { itemId?: string; brandId?: string; grade?: string; days?: string }) {
  const itemId = Number(q.itemId);
  if (!itemId) throw badRequest('Pass itemId');
  const days = Math.min(Math.max(Number(q.days) || 30, 1), 730);
  const rows = (await ctx.db.execute<Row>(sql`
    select r.date::text as date, r.brand_id as "brandId", b.name as "brandName", r.grade, r.rate, r.min_rate as "minRate", r.remark, u.name as "updatedBy", r.updated_at as "updatedAt",
      (l.published_at is not null) as published
    from daily_rates r left join brands b on b.id = r.brand_id left join users u on u.id = r.updated_by_id
    left join daily_rate_lists l on l.company_id = r.company_id and l.date = r.date
    where r.company_id = ${ctx.mcId} and r.item_id = ${itemId} and r.date > (current_date - ${days}::int)
      ${q.brandId ? sql`and r.brand_id = ${Number(q.brandId)}` : sql``}
      ${q.grade ? sql`and coalesce(r.grade, '') = ${q.grade.toUpperCase()}` : sql``}
    order by r.date desc, b.name nulls first, r.grade nulls first`)).rows;
  return rows.map((r) => ({ ...r, rate: N(r.rate), minRate: N(r.minRate), brandId: N(r.brandId) }));
}

/** the dates that have a list, newest first (for the date picker: draft / published) */
export async function dates(ctx: Ctx) {
  return (await ctx.db.execute<Row>(sql`
    select r.date::text as date, count(*)::int as rates, (l.published_at is not null) as published
    from daily_rates r left join daily_rate_lists l on l.company_id = r.company_id and l.date = r.date
    where r.company_id = ${ctx.mcId} group by r.date, l.published_at order by r.date desc limit 120`)).rows;
}

/* ------------------------------------------------------------------ for the apps and the approval checks */

/** the latest published list on or before `on`, with each rate's change against the list before it */
export async function published(db: Tx, mcId: number, on = today()) {
  const d = (await db.execute<{ d: string | null; note: string | null; at: unknown; till: unknown; open: boolean; x: string }>(sql`
    select l.date::text as d, l.note, l.published_at as at, l.valid_till as till, (l.valid_till is null or l.valid_till > now()) as open, l.dhara_extra as x from daily_rate_lists l
    where l.company_id = ${mcId} and l.published_at is not null and l.date <= ${on} order by l.date desc limit 1`)).rows[0];
  if (!d?.d) return { date: null, note: null, publishedAt: null, validTill: null, open: false, dharaExtra: DEFAULT_DHARA_EXTRA, terms: TERMS, rows: [] as PublishedRate[] };
  const prevPub = (await db.execute<{ d: string | null }>(sql`select max(date)::text as d from daily_rate_lists where company_id = ${mcId} and published_at is not null and date < ${d.d}`)).rows[0]?.d ?? null;
  const rows = (await db.execute<Row>(sql`
    select r.item_id as "itemId", i.name as "itemName", i.type as "itemType", g.name as "groupName", i.gst_rate as "gstRate",
      r.brand_id as "brandId", b.name as "brandName", r.grade, r.rate, r.min_rate as "minRate", r.remark,
      p.rate as "prevRate"
    from daily_rates r join items i on i.id = r.item_id left join item_groups g on g.id = i.group_id left join brands b on b.id = r.brand_id
    left join daily_rates p on p.company_id = r.company_id and p.date = ${prevPub} and p.item_id = r.item_id
      and coalesce(p.brand_id, 0) = coalesce(r.brand_id, 0) and coalesce(p.grade, '') = coalesce(r.grade, '')
    where r.company_id = ${mcId} and r.date = ${d.d} and i.is_active
    order by g.name nulls last, i.name, b.name nulls first, r.grade nulls first`)).rows;
  return {
    date: d.d, note: d.note, publishedAt: d.at, validTill: d.till ?? null, open: !!d.open,
    // each rate is the VND (1 day) rate; Dhara (15 days) is the rate + dharaExtra
    dharaExtra: Number(d.x), terms: TERMS,
    rows: rows.map((r) => {
      const rate = Number(r.rate), prev = N(r.prevRate);
      return { itemId: Number(r.itemId), itemName: String(r.itemName), itemType: (r.itemType as string) ?? null, groupName: (r.groupName as string) ?? null, gstRate: Number(r.gstRate),
        brandId: N(r.brandId), brandName: (r.brandName as string) ?? null, grade: (r.grade as string) ?? null, rate, minRate: N(r.minRate), remark: (r.remark as string) ?? null,
        change: prev === null ? null : r2(rate - prev) };
    })
  };
}
export type PublishedRate = { itemId: number; itemName: string; itemType: string | null; groupName: string | null; gstRate: number; brandId: number | null; brandName: string | null; grade: string | null; rate: number; minRate: number | null; remark: string | null; change: number | null };

/**
 * The rate of one item / brand / grade on a date, for a sauda: from the latest published list (the most exact line:
 * brand + grade, then brand, then grade, then the item alone), else the old Item+Brand+Grade Wise Rate master, else
 * the item's own rate. `minRate` is the floor below which the sauda waits for approval (the rate itself when no floor).
 */
export async function rateFor(db: Tx, mcId: number, p: { itemId: number; brandId?: number | null; grade?: string | null; on?: string; current?: boolean; creditDays?: number | null }) {
  const r = await vndRateFor(db, mcId, p);
  // Dhara (more than VND's 1 day of credit): the list's rate + its Dhara difference (a list's rate only)
  if (!isDhara(p.creditDays) || r.source !== 'daily') return { ...r, vndRate: r.rate, dharaExtra: 0 };
  return { ...r, rate: r2(r.rate + r.extra), minRate: r2(r.minRate + r.extra), vndRate: r.rate, dharaExtra: r.extra };
}

async function vndRateFor(db: Tx, mcId: number, p: { itemId: number; brandId?: number | null; grade?: string | null; on?: string; current?: boolean }) {
  const on = p.on ?? today();
  const grade = String(p.grade ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  // current: only the list the apps show now (the latest published) — what a customer sees is what a sauda takes
  const cur = p.current ? (await published(db, mcId, on)).date : null;
  const r = (await db.execute<Row>(sql`
    select r.rate, r.min_rate as "minRate", r.date::text as date, l.dhara_extra as extra from daily_rates r
    join daily_rate_lists l on l.company_id = r.company_id and l.date = r.date and l.published_at is not null
    where r.company_id = ${mcId} and r.item_id = ${p.itemId} and r.date <= ${on} ${p.current ? sql`and r.date = ${cur ?? '1900-01-01'}` : sql``}
      and (r.brand_id is null or r.brand_id = ${p.brandId ?? 0})
      and (r.grade is null or upper(regexp_replace(btrim(r.grade), '\s+', ' ', 'g')) = ${grade})
    order by r.date desc, (r.brand_id is not null) desc, (r.grade is not null) desc limit 1`)).rows[0];
  if (r) return { rate: Number(r.rate), minRate: N(r.minRate) ?? Number(r.rate), source: 'daily' as const, date: String(r.date), extra: Number(r.extra ?? DEFAULT_DHARA_EXTRA) };
  if (p.current) return { rate: 0, minRate: 0, source: 'none' as const, date: null, extra: 0 };
  const m = (await db.execute<Row>(sql`
    select (extra->>'rate')::numeric as rate from master_values where company_id = ${mcId} and kind = 'ITEM_RATE'
      and (extra->>'itemId')::int = ${p.itemId} and coalesce((extra->>'brandId')::int, 0) in (0, ${p.brandId ?? 0})
      and coalesce(upper(extra->>'grade'), '') in ('', ${grade}) and coalesce(extra->>'date', '') <= ${on}
    order by coalesce(extra->>'date', '') desc, (extra->>'brandId') is not null desc, (extra->>'grade') is not null desc limit 1`).catch(() => ({ rows: [] as Row[] }))).rows[0];
  if (m?.rate) return { rate: Number(m.rate), minRate: Number(m.rate), source: 'master' as const, date: null, extra: 0 };
  const it = (await db.execute<Row>(sql`select rate from items where id = ${p.itemId}`)).rows[0];
  const ir = Number(it?.rate ?? 0);
  return { rate: ir, minRate: ir, source: ir ? ('item' as const) : ('none' as const), date: null, extra: 0 };
}
