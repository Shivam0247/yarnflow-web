/**
 * Sales app · the morning summary: once a day at 9 AM (IST), each staff user with the Sales app hears, over every
 * company of the group they work in, what waits for them today — orders to approve, payment follow-ups due (and what was promised),
 * what is overdue from their parties, and what they booked yesterday. Users with nothing waiting are not told.
 *
 * The day is claimed before anything is sent, so a restart or a second server never sends it twice.
 */
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/index.js';
import { periodOf, type Ctx } from './context.js';
import { notify } from './push.js';
import { rightsOf } from './rights.js';
import { dueFollowups } from './salesFollow.js';
import * as group from './salesGroup.js';
import { scope } from './salesScreens.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const istNow = () => new Date(Date.now() + 5.5 * 3_600_000);
/** ₹ in lakh / crore as the office says it */
export const short = (n: number) => (n >= 1e7 ? `₹ ${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹ ${(n / 1e5).toFixed(2)} L` : `₹ ${Math.round(n).toLocaleString('en-IN')}`);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** one user's summary over their companies (null when nothing waits) */
export async function summaryOf(db: Tx, userId: number) {
  const u = (await db.execute<Row>(sql`select id, name, role from users where id = ${userId} and is_active`)).rows[0];
  if (!u) return null;
  const t = istNow().toISOString().slice(0, 10);
  const y = new Date(Date.parse(t + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);
  // one pass per group the user works in (the Sales app shows a group's companies together)
  const cos = (await db.execute<Row>(sql`select distinct on (coalesce(c.master_company_id, c.id)) c.id, coalesce(c.master_company_id, c.id) as "mcId", f.id as "fyId", f.start_date::text as start
    from user_companies uc join companies c on c.id = uc.company_id
    join lateral (select id, start_date from financial_years where company_id = c.id order by (start_date <= ${t} and end_date >= ${t}) desc, start_date desc limit 1) f on true
    where uc.user_id = ${userId} order by coalesce(c.master_company_id, c.id), (c.id = coalesce(c.master_company_id, c.id)) desc, c.id`)).rows;
  let approve = 0, due = 0, promised = 0, overdue = 0, booked = 0;
  for (const c of cos) {
    const ctx: Ctx = { db, userId, role: u.role as Ctx['role'], companyId: Number(c.id), fyId: Number(c.fyId), mcId: Number(c.mcId), period: periodOf(S(c.start)) };
    const sc = await scope(ctx);
    const inCos = await group.inCos(ctx, 'v.company_id');
    // approvers see every order waiting (Sales Order Apporval, form 87); a sales person their parties'
    const canApprove = ctx.role === 'ADMIN' || String((await rightsOf(db, userId))?.[87] ?? '').includes('S');
    const o = (await db.execute<Row>(sql`select count(*)::int as n from vouchers v join accounts a on a.id = v.party_id
      where ${inCos} and v.type = 'SALES_ORDER' and v.status = 'PENDING_APPROVAL' and not (coalesce(v.extra, '{}'::jsonb) ? 'counterRate')
        ${canApprove ? sql`` : sc.order('v', 'a')}`)).rows[0];
    const k = (await db.execute<Row>(sql`select coalesce(sum(v.total_qty), 0) as q from vouchers v join accounts a on a.id = v.party_id
      where ${inCos} and v.type = 'SALES_ORDER' and v.date = ${y} and v.status not in ('CANCELLED','REJECTED') ${sc.order('v', 'a')}`)).rows[0];
    approve += N(o.n);
    booked += N(k.q);
    // overdue from this user's parties (all parties for a user who sees everything), over the group's companies
    const mine = sc.everything ? null : (await db.execute<Row>(sql`select id from accounts a where a.company_id = ${ctx.mcId} and a.kind = 'CUSTOMER' ${sc.party('a')}`)).rows.map((r) => Number(r.id));
    if (!mine || mine.length) {
      const os = await group.outstanding(ctx, mine ? { partyIds: mine } : {});
      overdue += (os.bills as Row[]).reduce((t, b) => t + (N(b.pending) > 0.005 && N(b.overdueDays) > 0 ? N(b.pending) : 0), 0);
    }
    // follow-ups are kept for the group (master company)
    const f = await dueFollowups(ctx);
    due += f.count; promised += f.promised;
  }
  if (!approve && !due && overdue < 1 && booked < 1) return null;
  const parts = [
    approve ? `${plural(approve, 'order')} to approve` : '',
    due ? `${plural(due, 'follow-up')} due${promised > 0.5 ? ` (${short(promised)} promised)` : ''}` : '',
    overdue >= 1 ? `${short(overdue)} overdue` : '',
    booked >= 1 ? `yesterday ${Math.round(booked).toLocaleString('en-IN')} kg booked` : ''
  ].filter(Boolean);
  return {
    title: `Good morning${u.name ? ', ' + S(u.name).split(' ')[0] : ''}`,
    body: parts.join(' · ').replace(/^./, (x) => x.toUpperCase()),
    // where the tap leads: what needs doing first
    data: { kind: 'summary', open: approve ? 'approvals' : due ? 'collections' : 'home' },
    counts: { approve, due, promised, overdue, booked }
  };
}

/** run every minute: at 9 AM IST, once a day, to every staff user with the Sales app */
export async function salesMorning(db: Tx, opts: { force?: boolean } = {}) {
  const now = istNow();
  if (!opts.force && now.getUTCHours() < 9) return { sent: 0 };
  const day = now.toISOString().slice(0, 10);
  await db.execute(sql`insert into app_notice_state (id, since) values (1, now()) on conflict (id) do nothing`);
  // claim today first: at most once a day, even across restarts
  const claimed = (await db.execute(sql`update app_notice_state set summary_day = ${day}::date where id = 1 and (summary_day is null or summary_day < ${day}::date)`)).rowCount === 1;
  if (!claimed && !opts.force) return { sent: 0 };
  const users = (await db.execute<Row>(sql`select distinct pt.user_id as id from push_tokens pt join users u on u.id = pt.user_id and u.is_active where pt.app = 'sales'`)).rows;
  let sent = 0;
  for (const r of users) {
    const s = await summaryOf(db, Number(r.id)).catch(() => null);
    if (s) sent += (await notify(db, { userIds: [Number(r.id)] }, { title: s.title, body: s.body, data: s.data })).sent;
  }
  return { sent };
}
