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

type Row = Record<string, unknown>;
export type PushMsg = { title: string; body: string; data?: Record<string, unknown> };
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

/** send now (in the background: a slow push service never holds up a save) */
export async function notify(db: Tx, target: PushTarget, msg: PushMsg) {
  const tokens = await tokensFor(db, target).catch(() => [] as string[]);
  if (!tokens.length || process.env.PUSH_SENDER === 'off') return { sent: 0 };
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
        body: JSON.stringify(batch.map((to) => ({ to, title: msg.title, body: msg.body, data: msg.data ?? {}, sound: 'default', priority: 'high', channelId: 'default' }))),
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
  await notify(db, { mobiles }, decision === 'APPROVED'
    ? { title: 'Order approved', body: `Your order ${String(v.number)} (${qty} kg) is approved. We will tell you when it is dispatched.`, data: { kind: 'order', id: voucherId } }
    : { title: 'Order not approved', body: `Your order ${String(v.number)} was not approved${reason ? ': ' + reason : ''}. Please call us for help.`, data: { kind: 'order', id: voucherId } });
}

/** today's Daily Rate List was published: every customer of the group with the app hears of it */
export async function ratesPublished(db: Tx, mcId: number, count: number) {
  const rows = (await db.execute<{ mobile: string }>(sql`select distinct pt.mobile from push_tokens pt where pt.app = 'customer' and pt.mobile is not null and exists (
    select 1 from accounts a where a.company_id = ${mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE'
      and (firm_mobiles(a.mobile, a.phone, a.extra) @> array[pt.mobile]::text[] or a.party_group_id in (select g.id from persons g where g.role = 'PARTY_GROUP' and mobiles_of(g.phone) @> array[pt.mobile]::text[] and is_app_group(g))))`)).rows;
  if (!rows.length) return { sent: 0 };
  return notify(db, { mobiles: rows.map((r) => r.mobile) }, { title: 'Today’s rates are out', body: `${count} rates updated. Tap to see today’s rates and book your order.`, data: { kind: 'rates' } });
}
