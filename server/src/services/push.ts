/**
 * Phone notifications for the Customer and Sales apps, sent through Expo's push service (free, no keys needed for
 * apps built with Expo; set EXPO_ACCESS_TOKEN on the server if "enhanced push security" is turned on in Expo).
 *
 * Who hears of what:
 *  - staff (Sales app): a new order waiting for approval goes to the party's sales person and to the approvers of the
 *    company (ADMIN users and users with the Sales Order approval right); a new-customer request to the approvers
 *  - customers (Customer app): their order approved / rejected, today's rates published
 * Every send is logged in push_log; tokens Expo says are dead are removed.
 */
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { langOfPref, text, word, type Lang } from './pushText.js';

type Row = Record<string, unknown>;
const S = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export type PushMsg = {
  title: string; body: string; data?: Record<string, unknown>;
  /** the phone's action buttons for it (a category the app registers): 'order_quick' = Approve / Open */
  categoryId?: string;
};
export type PushTarget = {
  /** staff of this company (approvers) */
  staffOfCompany?: number;
  /** with staffOfCompany: also the sales person of this party */
  partyId?: number;
  /** these staff users */
  userIds?: number[];
  /** Customer app users signed in with these mobiles (last 10 digits) */
  mobiles?: string[];
};

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';

/** save the phone's push token for a signed-in user (staff) or mobile (customer) */
export async function register(db: Tx, who: { app: 'sales' | 'customer'; userId?: number; mobile?: string }, raw: unknown) {
  const b = z.object({ token: z.string().trim().min(10).max(200), platform: z.enum(['ios', 'android', 'web']).optional() }).parse(raw);
  await db.execute(sql`insert into push_tokens (token, app, user_id, mobile, platform) values (${b.token}, ${who.app}, ${who.userId ?? null}, ${who.mobile ?? null}, ${b.platform ?? null})
    on conflict (token) do update set app = excluded.app, user_id = excluded.user_id, mobile = excluded.mobile, platform = excluded.platform, updated_at = now()`);
  return { ok: true };
}
/** sign-out: the phone stops getting notifications */
export async function unregister(db: Tx, raw: unknown) {
  const b = z.object({ token: z.string().trim().min(10).max(200) }).parse(raw);
  await db.execute(sql`delete from push_tokens where token = ${b.token}`);
  return { ok: true };
}

async function tokensFor(db: Tx, t: PushTarget) {
  const parts = [];
  if (t.staffOfCompany) {
    parts.push(sql`select pt.token from push_tokens pt join users u on u.id = pt.user_id and u.is_active
      join user_companies uc on uc.user_id = u.id and uc.company_id = ${t.staffOfCompany}
      where pt.app = 'sales' and (u.role = 'ADMIN' or exists (select 1 from user_permissions r where r.user_id = u.id and r.form_code = 87 and r.can_show))`);
    if (t.partyId) parts.push(sql`select pt.token from push_tokens pt join persons pe on pe.user_id = pt.user_id
      join accounts a on a.sales_person_id = pe.id where a.id = ${t.partyId} and pt.app = 'sales'`);
  }
  if (t.userIds?.length) parts.push(sql`select token from push_tokens where app = 'sales' and user_id in ${sql.raw('(' + t.userIds.map(Number).join(',') + ')')}`);
  if (t.mobiles?.length) parts.push(sql`select token from push_tokens where app = 'customer' and mobile in ${sql.raw('(' + t.mobiles.map((m) => `'${String(m).replace(/\D/g, '').slice(-10)}'`).join(',') + ')')}`);
  if (!parts.length) return [];
  const rows = (await db.execute<{ token: string }>(sql`select distinct token from (${sql.join(parts, sql` union `)}) x`)).rows;
  return rows.map((r) => r.token);
}

/**
 * Customer app notices in each phone's language: the mobiles are grouped by the language their user chose in the app
 * (their latest saved preference), and each group gets the notice built for its language.
 */
export type LocalMsg = (lang: Lang) => PushMsg;
export async function notifyCustomers(db: Tx, mobiles: string[], build: LocalMsg) {
  const ms = [...new Set(mobiles.map((m) => String(m).replace(/\D/g, '').slice(-10)).filter((m) => m.length === 10))];
  if (!ms.length) return { sent: 0 };
  const rows = (await db.execute<Row>(sql`select distinct on (mobile) mobile, prefs->>'language' as lang from portal_prefs
    where mobile in ${sql.raw('(' + ms.map((m) => `'${m}'`).join(',') + ')')} order by mobile, updated_at desc`).catch(() => ({ rows: [] as Row[] }))).rows;
  const langOf = new Map(rows.map((r) => [S(r.mobile), langOfPref(r.lang)]));
  const groups = new Map<Lang, string[]>();
  for (const m of ms) { const l = langOf.get(m) ?? 'en'; groups.set(l, [...(groups.get(l) ?? []), m]); }
  let sent = 0;
  for (const [l, g] of groups) sent += (await notify(db, { mobiles: g }, build(l))).sent;
  return { sent };
}

/** send now (in the background: a slow push service never holds up a save) */
export async function notify(db: Tx, target: PushTarget, msg: PushMsg) {
  const tokens = await tokensFor(db, target).catch(() => [] as string[]);
  if (!tokens.length || process.env.PUSH_SENDER === 'off') return { sent: 0 };
  // PUSH_SENDER=log (test servers): written to push_log as it would be sent, nothing leaves the server
  if (process.env.PUSH_SENDER === 'log') {
    for (const t of tokens) await db.execute(sql`insert into push_log (token, title, body, data, status) values (${t}, ${msg.title.slice(0, 200)}, ${msg.body}, ${JSON.stringify(msg.data ?? {})}::jsonb, 'LOGGED')`).catch(() => null);
    return { sent: tokens.length };
  }
  void deliver(db, tokens, msg);
  return { sent: tokens.length };
}

async function deliver(db: Tx, tokens: string[], msg: PushMsg) {
  for (let i = 0; i < tokens.length; i += 100) {
    const batch = tokens.slice(i, i + 100);
    let tickets: Row[] = [];
    let error: string | null = null;
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
        body: JSON.stringify(batch.map((to) => ({ to, title: msg.title, body: msg.body, data: msg.data ?? {}, sound: 'default', priority: 'high', channelId: 'default', ...(msg.categoryId ? { categoryId: msg.categoryId } : {}) }))),
        signal: AbortSignal.timeout(15_000)
      });
      const j = (await res.json().catch(() => ({}))) as { data?: Row[]; errors?: Row[] };
      tickets = j.data ?? [];
      if (!res.ok) error = JSON.stringify(j.errors ?? j).slice(0, 500);
    } catch (e) { error = (e as Error).message; }
    for (let k = 0; k < batch.length; k++) {
      const t = tickets[k];
      const st = error ? 'FAILED' : t?.status === 'ok' ? 'SENT' : 'FAILED';
      const err = error ?? (t?.status === 'ok' ? null : JSON.stringify(t?.details ?? t?.message ?? t ?? 'no ticket').slice(0, 500));
      await db.execute(sql`insert into push_log (token, title, body, data, status, error) values (${batch[k]}, ${msg.title.slice(0, 200)}, ${msg.body}, ${JSON.stringify(msg.data ?? {})}::jsonb, ${st}, ${err})`).catch(() => null);
      // the app was uninstalled or signed out: stop sending to it
      if ((t?.details as Row | undefined)?.error === 'DeviceNotRegistered') await db.execute(sql`delete from push_tokens where token = ${batch[k]}`).catch(() => null);
    }
  }
}

/** the numbers a firm's people sign in to the Customer app with: the firm's own (mobile, office mobile) and its party group's */
export async function customerMobiles(db: Tx, partyId: number): Promise<string[]> {
  // a firm of a party group (one owner): every number of the group signs in to it, so every number hears of it
  const r = (await db.execute<{ m: string[] }>(sql`select case when is_app_group(g)
      then mobiles_of(g.phone) || coalesce((select array_agg(x) from accounts s, unnest(party_mobiles(s)) x where s.party_group_id = g.id and s.kind = 'CUSTOMER' and s.status <> 'INACTIVE'), '{}')
      else party_mobiles(a) end as m
    from accounts a left join persons g on g.id = a.party_group_id where a.id = ${partyId}`)).rows[0];
  return [...new Set(r?.m ?? [])];
}

/** the customer hears that an order of theirs was approved or rejected (from the ERP or the Sales app) */
export async function orderDecided(db: Tx, voucherId: number, decision: 'APPROVED' | 'REJECTED', reason?: string | null) {
  const v = (await db.execute<Row>(sql`select v.number, v.total_qty as qty, v.party_id as "partyId" from vouchers v where v.id = ${voucherId} and v.type = 'SALES_ORDER'`)).rows[0];
  if (!v) return;
  const mobiles = await customerMobiles(db, Number(v.partyId));
  if (!mobiles.length) return;
  const qty = Number(v.qty ?? 0).toLocaleString('en-IN');
  const data = { kind: 'order', id: voucherId, partyId: Number(v.partyId) };
  await notifyCustomers(db, mobiles, (l) => ({ ...(decision === 'APPROVED' ? text('orderApproved', l, { no: S(v.number), qty }) : text('orderRejected', l, { no: S(v.number), reason: reason ? ': ' + reason : '' })), data }));
}

/** today's Daily Rate List was published: every customer of the group with the app hears of it */
export async function ratesPublished(db: Tx, mcId: number, count: number) {
  const rows = (await db.execute<{ mobile: string }>(sql`select distinct pt.mobile from push_tokens pt where pt.app = 'customer' and pt.mobile is not null and exists (
    select 1 from accounts a where a.company_id = ${mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE'
      and (firm_mobiles(a.mobile, a.phone, a.extra) @> array[pt.mobile]::text[] or a.party_group_id in (select g.id from persons g where g.role = 'PARTY_GROUP' and mobiles_of(g.phone) @> array[pt.mobile]::text[] and is_app_group(g))))`)).rows;
  if (!rows.length) return { sent: 0 };
  return notifyCustomers(db, rows.map((r) => r.mobile), (l) => ({ ...text('ratesOut', l, { n: count }), data: { kind: 'rates' } }));
}

const inr = (n: unknown) => Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const kgs = (n: unknown) => Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' kg';
const dm = (d: unknown) => { const x = String(d ?? '').slice(0, 10); return x ? x.slice(8, 10) + '-' + x.slice(5, 7) : ''; };
/** the customers with the app: only firms one of whose numbers has the app hear anything (no query for the rest) */
const HAS_APP = sql`exists (select 1 from push_tokens pt where pt.app = 'customer' and pt.mobile is not null and (firm_mobiles(a.mobile, a.phone, a.extra) @> array[pt.mobile]::text[]
  or a.party_group_id in (select g.id from persons g where g.role = 'PARTY_GROUP' and mobiles_of(g.phone) @> array[pt.mobile]::text[] and is_app_group(g))))`;

/**
 * What customers with the app hear of, found by looking (every minute) rather than at each save, so a save that is
 * rolled back is never told: a sale bill (with its dispatch when the e-way bill is already on it), the dispatch when
 * the e-way bill comes later, a payment received; and once a day at 10 AM, bills that fell due yesterday. Each is
 * told once (app_notices); nothing saved before the notices began is told.
 */
export async function customerNotices(db: Tx) {
  await db.execute(sql`insert into app_notice_state (id, since) values (1, now()) on conflict (id) do nothing`);
  const st = (await db.execute<Row>(sql`select since, overdue_day::text as "overdueDay" from app_notice_state where id = 1`)).rows[0];
  let told = 0;
  const once = async (id: number, kind: string) => (await db.execute(sql`insert into app_notices (voucher_id, kind) values (${id}, ${kind}) on conflict do nothing`)).rowCount === 1;
  const tell = async (partyId: number, build: LocalMsg) => { const m = await customerMobiles(db, partyId); if (m.length) told += (await notifyCustomers(db, m, build)).sent; };

  // sale bills, and e-way bills added later (the dispatch)
  const bills = (await db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.due_date::text as "dueDate", v.net_amount as amount, v.total_qty as qty, v.party_id as "partyId",
      v.ewb_no as "ewbNo", v.vehicle_no as "vehicleNo", t.name as transporter, (select string_agg(distinct coalesce(i.name, l.description), ', ') from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id) as yarn,
      exists (select 1 from app_notices n where n.voucher_id = v.id and n.kind = 'bill') as "billTold"
    from vouchers v join accounts a on a.id = v.party_id left join transporters t on t.id = v.transporter_id
    where v.type = 'SALE_BILL' and v.status <> 'CANCELLED' and a.kind = 'CUSTOMER' and v.created_at > ${st.since}::timestamptz and v.created_at > now() - interval '3 days'
      and not exists (select 1 from app_notices n where n.voucher_id = v.id and n.kind = 'dispatch')
      and (not exists (select 1 from app_notices n where n.voucher_id = v.id and n.kind = 'bill') or v.ewb_no is not null)
      and ${HAS_APP}
    order by v.id limit 200`)).rows;
  for (const b of bills) {
    const id = Number(b.id), data = { kind: 'bill', id, partyId: Number(b.partyId) };
    const what = `${S(b.yarn)} · ${kgs(b.qty)}`;
    const via = (l: Lang) => { const v = [b.vehicleNo ? word('vehicle', l, { no: S(b.vehicleNo) }) : '', b.transporter ? S(b.transporter) : ''].filter(Boolean).join(' · '); return v ? ' · ' + v : ''; };
    if (b.ewbNo) {
      if (!(await once(id, 'dispatch'))) continue;
      await once(id, 'bill');
      await tell(Number(b.partyId), (l) => ({ ...(b.billTold ? text('dispatched', l, { no: S(b.number), what, ewb: S(b.ewbNo), via: via(l) })
        : text('billDispatched', l, { no: S(b.number), what, amount: inr(b.amount), ewb: S(b.ewbNo), via: via(l) })), data }));
    } else if (!b.billTold && (await once(id, 'bill'))) {
      await tell(Number(b.partyId), (l) => ({ ...text('bill', l, { no: S(b.number), amount: inr(b.amount), what, due: b.dueDate ? word('due', l, { date: dm(b.dueDate) }) : '' }), data }));
    }
  }

  // payments received
  const pays = (await db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.amount, v.net_amount as net, v.party_id as "partyId"
    from vouchers v join accounts a on a.id = v.party_id
    where v.type = 'RECEIPT' and v.status <> 'CANCELLED' and a.kind = 'CUSTOMER' and v.created_at > ${st.since}::timestamptz and v.created_at > now() - interval '3 days'
      and not exists (select 1 from app_notices n where n.voucher_id = v.id and n.kind = 'payment') and ${HAS_APP}
    order by v.id limit 200`)).rows;
  for (const p of pays) {
    if (!(await once(Number(p.id), 'payment'))) continue;
    await tell(Number(p.partyId), (l) => ({ ...text('payment', l, { amount: inr(Number(p.amount) || Number(p.net)), no: S(p.number), date: dm(p.date) }), data: { kind: 'ledger', partyId: Number(p.partyId) } }));
  }

  // once a day after 10 AM (India): bills that fell due yesterday, one message per firm
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  const day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() >= 10 && st.overdueDay !== day) {
    await db.execute(sql`update app_notice_state set overdue_day = ${day}::date where id = 1`);
    const due = (await db.execute<Row>(sql`
      select v.party_id as "partyId", count(*) as n, sum(v.net_amount) as amount, string_agg(v.number, ', ' order by v.date) as nos, min(v.id) as "firstId"
      from vouchers v join accounts a on a.id = v.party_id
      where v.type = 'SALE_BILL' and v.status <> 'CANCELLED' and a.kind = 'CUSTOMER' and v.due_date = ${day}::date - 1
        and v.net_amount - coalesce((select sum(x.amount) from bill_allocations x where x.bill_id = v.id), 0) > 1
        and ${HAS_APP}
      group by v.party_id`)).rows;
    for (const d of due) {
      if (!(await once(Number(d.firstId), 'due:' + day))) continue;
      const n = Number(d.n);
      const was = dm(new Date(Date.parse(day) - 864e5).toISOString());
      await tell(Number(d.partyId), (l) => ({ ...(n === 1 ? text('billDue', l, { nos: S(d.nos), amount: inr(d.amount), date: was }) : text('billsDue', l, { n, nos: S(d.nos), amount: inr(d.amount), date: was })),
        data: { kind: 'outstanding', partyId: Number(d.partyId) } }));
    }
  }
  return { told };
}
