/**
 * Sales app · collection follow-ups and visits.
 *
 * A call, WhatsApp or visit about a payment is a Payment Followup (the ERP's Payment Followup screen, old
 * PaymentFollowUpMst) like one entered in the office: the note, the date of the next follow-up (or the date the party
 * promised to pay by) and, from the app, the amount promised and how the party was reached. Logging a new one closes
 * the party's earlier open follow-ups (the new one takes their place), so a party has one open follow-up at a time.
 * Whether a promise was kept is read from the books: the receipts of the party since the follow-up was logged.
 *
 * A visit (Sales visits) is where a sales person went, for what (order / payment / other), what came of it, and where
 * the phone was. A payment visit with a promise also logs the follow-up.
 *
 * Whose: the Sales app's scope (a sales person: their own parties; an ADMIN or a user not linked to a sales person:
 * the whole company).
 */
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { notFound, unprocessable } from '../lib/errors.js';
import type { Ctx } from './context.js';
import { audit } from './documents.js';
import { scope } from './salesScreens.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
const CHANNELS = ['CALL', 'VISIT', 'WHATSAPP'] as const;

/** the party, if it is one of this user's (or any customer, for a user who sees the whole company) */
async function partyIn(ctx: Ctx, partyId: number, all?: unknown) {
  const sc = await scope(ctx, all ?? '1');
  const a = (await ctx.db.execute<Row>(sql`select a.id, a.name from accounts a where a.id = ${partyId} and a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER' ${sc.party('a')}`)).rows[0];
  if (!a) throw notFound('Party');
  return { id: Number(a.id), name: S(a.name) };
}

/** what a follow-up row looks like on the phone: with what the party paid since it was logged */
function shape(r: Row) {
  const amount = r.promisedAmount === null || r.promisedAmount === undefined ? null : N(r.promisedAmount);
  const paid = r2(N(r.paidSince));
  const t = today();
  const next = r.nextDate ? S(r.nextDate).slice(0, 10) : null;
  // kept: paid what was promised (or anything, when no amount was named) by now
  const kept = amount !== null ? paid + 0.5 >= amount : paid > 0.5;
  return {
    id: Number(r.id), no: Number(r.no), partyId: Number(r.partyId), party: S(r.party), date: S(r.date).slice(0, 10),
    // what was said: the description without how / what was promised, which the app shows on their own
    note: r.channel ? S(r.description).replace(/^(Call|WhatsApp|Visit): /, '').replace(/ · promised ₹ [\d,]+ by \d{2}-\d{2}-\d{4}$/, '') : S(r.description),
    nextDate: next, amount, channel: (r.channel as string) || null, by: (r.by as string) || null, status: S(r.status),
    paidSince: paid, kept, lateDays: next && !kept && next < t ? daysBetween(next, t) : 0
  };
}
export type FollowUp = ReturnType<typeof shape>;

const ROW = sql`f.id, f.no, f.party_id as "partyId", a.name as party, f.date::text as date, f.description, f.next_date::text as "nextDate",
  f.promised_amount as "promisedAmount", f.channel, u.name as by, f.status,
  (select coalesce(sum(v.net_amount), 0) from vouchers v where v.party_id = f.party_id and v.type = 'RECEIPT' and v.status <> 'CANCELLED' and v.date >= f.date) as "paidSince"`;

/** a party's follow-ups, latest first: the open one and the last 20 */
export async function partyFollowups(ctx: Ctx, partyId: number) {
  await partyIn(ctx, partyId);
  const rows = (await ctx.db.execute<Row>(sql`select ${ROW} from payment_followups f join accounts a on a.id = f.party_id left join users u on u.id = f.user_id
    where f.company_id = ${ctx.mcId} and f.party_id = ${partyId} and coalesce(f.side, 'Sale') <> 'Purchase'
    order by f.date desc, f.id desc limit 20`)).rows.map(shape);
  return { open: rows.find((r) => r.status === 'OPEN') ?? null, history: rows };
}

const FollowIn = z.object({
  channel: z.enum(CHANNELS).default('CALL'),
  note: z.string().trim().min(1, 'Write what the party said').max(1000),
  /** the next follow-up: the date the party promised to pay by, or when to call again */
  nextDate: iso,
  /** what the party promised to pay by nextDate; empty = no amount named */
  amount: z.coerce.number().positive().max(1_000_000_000).nullable().optional()
});

/** log a call / WhatsApp / visit about a payment, from the Sales app */
export async function logFollowup(ctx: Ctx, partyId: number, raw: unknown) {
  const b = FollowIn.parse(raw);
  const party = await partyIn(ctx, partyId);
  const t = today();
  if (b.nextDate < t) throw unprocessable('The next follow-up date cannot be before today');
  if (b.nextDate > addDays(t, 180)) throw unprocessable('Choose a date within six months');
  const id = await ctx.db.transaction(async (tx) => {
    // the new follow-up takes the place of the party's open ones
    await tx.execute(sql`update payment_followups set status = 'CLOSE', close_date = ${t}, updated_by_id = ${ctx.userId}, updated_at = now()
      where company_id = ${ctx.mcId} and party_id = ${partyId} and status = 'OPEN' and coalesce(side, 'Sale') <> 'Purchase'`);
    // the Followup Id is one series for the group (as the ERP's entry); the lock keeps two saves from taking one number
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payment_followups'), ${ctx.mcId})`);
    const how = b.channel === 'VISIT' ? 'Visit' : b.channel === 'WHATSAPP' ? 'WhatsApp' : 'Call';
    const desc = `${how}: ${b.note}${b.amount ? ` · promised ₹ ${Math.round(b.amount).toLocaleString('en-IN')} by ${b.nextDate.split('-').reverse().join('-')}` : ''}`;
    const r = (await tx.execute<Row>(sql`insert into payment_followups (company_id, entry_company_id, no, party_id, date, description, user_id, next_days, next_date,
        count_no, status, side, promised_amount, channel, created_by_id, updated_by_id)
      values (${ctx.mcId}, ${ctx.companyId}, (select coalesce(max(no), 0) + 1 from payment_followups where company_id = ${ctx.mcId}), ${partyId}, ${t}, ${desc}, ${ctx.userId},
        ${daysBetween(t, b.nextDate)}, ${b.nextDate}, (select count(*)::int + 1 from payment_followups where party_id = ${partyId} and status = 'OPEN'), 'OPEN', 'Sale',
        ${b.amount ?? null}, ${b.channel}, ${ctx.userId}, ${ctx.userId})
      returning id`)).rows[0];
    return Number(r.id);
  });
  await audit(ctx, 'payment-followups', id, 'CREATE', `Payment follow-up for ${party.name} from the Sales app`);
  const row = (await ctx.db.execute<Row>(sql`select ${ROW} from payment_followups f join accounts a on a.id = f.party_id left join users u on u.id = f.user_id where f.id = ${id}`)).rows[0];
  return shape(row);
}

/** how far back a missed follow-up still counts as due: older open ones (often left open in the old software) are stale */
export const DUE_DAYS = 30;

/**
 * follow-ups due by today (and those whose promised date passed unpaid, up to DUE_DAYS back), one per party (its
 * latest), for the Collections screen, the Sales home and the morning summary. Open ones older than that are counted
 * as stale: they stay open in Payment Followup for the office to close.
 */
export async function dueFollowups(ctx: Ctx, q: { all?: string } = {}) {
  const sc = await scope(ctx, q.all);
  const t = today(), from = addDays(t, -DUE_DAYS);
  const rows = (await ctx.db.execute<Row>(sql`select * from (
      select distinct on (f.party_id) ${ROW} from payment_followups f join accounts a on a.id = f.party_id left join users u on u.id = f.user_id
      where f.company_id = ${ctx.mcId} and f.status = 'OPEN' and f.next_date between ${from} and ${t} and coalesce(f.side, 'Sale') <> 'Purchase' ${sc.party('a')}
      order by f.party_id, f.next_date desc, f.id desc) x
    order by x."nextDate", x.id`)).rows.map(shape);
  const stale = N((await ctx.db.execute<Row>(sql`select count(distinct f.party_id)::int as n from payment_followups f join accounts a on a.id = f.party_id
    where f.company_id = ${ctx.mcId} and f.status = 'OPEN' and f.next_date < ${from} and coalesce(f.side, 'Sale') <> 'Purchase' ${sc.party('a')}
      and not exists (select 1 from payment_followups g where g.party_id = f.party_id and g.status = 'OPEN' and g.next_date >= ${from})`)).rows[0]?.n);
  const open = rows.filter((r) => !r.kept);
  return { date: t, count: open.length, promised: r2(open.reduce((s, r) => s + (r.amount ?? 0), 0)), rows: open, kept: rows.filter((r) => r.kept), stale };
}

/* ------------------------------------------------------------------ visits */

const VisitIn = z.object({
  partyId: z.coerce.number().int().positive(),
  purpose: z.enum(['ORDER', 'PAYMENT', 'OTHER']),
  note: z.string().trim().max(1000).default(''),
  lat: z.coerce.number().min(-90).max(90).nullable().optional(),
  lng: z.coerce.number().min(-180).max(180).nullable().optional(),
  /** a payment visit: when the party will pay (logged as its follow-up) */
  nextDate: iso.nullable().optional(),
  amount: z.coerce.number().positive().max(1_000_000_000).nullable().optional()
}).refine((v) => v.purpose !== 'OTHER' || v.note.length > 0, { message: 'Write what the visit was about', path: ['note'] });

export async function logVisit(ctx: Ctx, raw: unknown) {
  const b = VisitIn.parse(raw);
  await partyIn(ctx, b.partyId);
  // a payment visit with a date is also the party's follow-up (seen in Payment Followup in the ERP)
  const f = b.purpose === 'PAYMENT' && b.nextDate
    ? await logFollowup(ctx, b.partyId, { channel: 'VISIT', note: b.note || 'Visited for payment', nextDate: b.nextDate, amount: b.amount ?? null })
    : null;
  const r = (await ctx.db.execute<Row>(sql`insert into sales_visits (company_id, entry_company_id, user_id, party_id, purpose, note, lat, lng, followup_id)
    values (${ctx.mcId}, ${ctx.companyId}, ${ctx.userId}, ${b.partyId}, ${b.purpose}, ${b.note}, ${b.lat ?? null}, ${b.lng ?? null}, ${f?.id ?? null}) returning id`)).rows[0];
  return { id: Number(r.id), followup: f };
}

/** visits: the user's own of a day (default today), or a party's; an ADMIN with all=1 sees everyone's */
export async function visits(ctx: Ctx, q: { date?: string; partyId?: string; all?: string; userId?: string; from?: string; to?: string }) {
  const sc = await scope(ctx, q.all);
  const pid = Number(q.partyId) || null;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(S(q.from)) ? S(q.from) : /^\d{4}-\d{2}-\d{2}$/.test(S(q.date)) ? S(q.date) : pid ? '2000-01-01' : today();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(S(q.to)) ? S(q.to) : /^\d{4}-\d{2}-\d{2}$/.test(S(q.date)) ? S(q.date) : today();
  const who = sc.everything ? (Number(q.userId) ? sql`and s.user_id = ${Number(q.userId)}` : sql``) : sql`and s.user_id = ${ctx.userId}`;
  const rows = (await ctx.db.execute<Row>(sql`select s.id, s.party_id as "partyId", a.name as party, a.city, s.at, s.purpose, s.note, s.lat, s.lng, u.name as by,
      f.next_date::text as "nextDate", f.promised_amount as amount
    from sales_visits s join accounts a on a.id = s.party_id left join users u on u.id = s.user_id left join payment_followups f on f.id = s.followup_id
    where s.company_id = ${ctx.mcId} and (s.at at time zone 'Asia/Kolkata')::date between ${from} and ${to} ${pid ? sql`and s.party_id = ${pid}` : sql``} ${who}
    order by s.at desc limit 500`)).rows;
  return {
    from, to,
    rows: rows.map((r) => ({ id: Number(r.id), partyId: Number(r.partyId), party: S(r.party), city: (r.city as string) || null, at: new Date(S(r.at)).toISOString(),
      purpose: S(r.purpose), note: S(r.note), by: (r.by as string) || null, lat: r.lat === null ? null : N(r.lat), lng: r.lng === null ? null : N(r.lng),
      nextDate: (r.nextDate as string) || null, amount: r.amount === null || r.amount === undefined ? null : N(r.amount) }))
  };
}
