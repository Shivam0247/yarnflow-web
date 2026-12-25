/**
 * Customer app: a party signs in with the mobile number kept on its account (Party Master mobile, or the old office
 * mobile) and a 6-digit code sent on WhatsApp, and then sees only its own business with the group: outstanding,
 * ledger, orders, bills (PDF), today's published rates; and places orders.
 *
 * - One mobile can belong to several firms (a family's firms): the customer picks one, every request names it
 *   (accountId) and the server checks the firm is one of that mobile's.
 * - Figures come from the same services as the ERP (outstanding, ledger), per company of the group.
 * - An order from the app is a real Sales Order in the APP ORDER book (its own series APP00001/26-27), waiting for
 *   approval like every new sales order; the customer may cancel it while it waits.
 */
import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { badRequest, conflict, forbidden, notFound, unauthorized, unprocessable, AppError } from '../lib/errors.js';
import { periodOf, type Ctx } from './context.js';
import * as custApp from './custApp.js';
import * as docs from './documents.js';
import * as rep from './reports.js';
import * as rates from './dailyRates.js';
import { TYPES } from './types.js';
import { demoCodeFor } from './demoLogin.js';
import { notify } from './push.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
const S = (v: unknown) => String(v ?? '');
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** the last 10 digits of a phone number (how Indian mobiles are matched) */
export const mob10 = (s: unknown) => S(s).replace(/\D/g, '').slice(-10);
const MOBILE = z.string().transform(mob10).refine((m) => /^[6-9]\d{9}$/.test(m), 'Enter a 10-digit mobile number');

/* ------------------------------------------------------------------ who is signing in */

/** the active customer accounts that carry this mobile (Party Master mobile or the old office mobile) */
export async function accountsOf(db: Tx, mobile: string) {
  const m = mob10(mobile);
  if (m.length !== 10) return [];
  // Group-wise sign-in: a party group (old Mistry) is one owner — the group's phone, or a number on any of its firms,
  // opens all the group's firms. Firms with no group (or in a bucket "group" marked Not one owner) sign in firm by firm.
  const list = (await db.execute<Row>(sql`
    with grp as (
      -- party groups whose own phone is this number
      select g.id from persons g where g.role = 'PARTY_GROUP' and mobiles_of(g.phone) @> array[${m}]::text[] and is_app_group(g)
    ), hit as (
      -- firms with this number (each index-read), and the groups of those firms
      select a.id, case when is_app_group(g) then g.id end as gid
      from accounts a left join persons g on g.id = a.party_group_id
      where a.kind = 'CUSTOMER' and a.status <> 'INACTIVE' and firm_mobiles(a.mobile, a.phone, a.extra) @> array[${m}]::text[]
    ), ids as (
      select id from hit where gid is null
      union select a.id from accounts a where a.kind = 'CUSTOMER' and a.status <> 'INACTIVE'
        and a.party_group_id in (select gid from hit where gid is not null union select id from grp)
    )
    select a.id, a.name, a.company_id as "mcId", a.city, a.gstin, a.credit_limit as "creditLimit", a.credit_days as "creditDays", a.status,
      c.name as "companyName", case when is_app_group(g) then g.id end as "groupId", case when is_app_group(g) then g.name end as "groupName",
      coalesce(g.is_blocked, false) as "groupBlocked"
    from accounts a join companies c on c.id = a.company_id left join persons g on g.id = a.party_group_id
    where a.id in (select id from ids)
    order by g.name nulls last, a.name`)).rows.map((r) => ({ id: Number(r.id), name: S(r.name), mcId: Number(r.mcId), city: r.city ?? null, gstin: r.gstin ?? null,
      creditLimit: N(r.creditLimit), creditDays: N(r.creditDays), status: S(r.status), companyName: S(r.companyName),
      groupId: r.groupId ? Number(r.groupId) : null, groupName: (r.groupName as string) || null, groupBlocked: !!r.groupBlocked }));
  // one number, one owner: a number typed on firms of different owners (a broker's, an accountant's, our own office's)
  // would show one customer's accounts to another, so it does not sign in until the party master is corrected
  // (ERP list: /api/portal-access/shared-numbers)
  const owners = new Set(list.map((a) => (a.groupId ? `g${a.groupId}` : `p${a.id}`)));
  // every party group that has this number counts, even one with no firms yet: the number must be in no other group
  for (const g of (await db.execute<Row>(sql`select g.id from persons g where g.role = 'PARTY_GROUP' and mobiles_of(g.phone) @> array[${m}]::text[] and is_app_group(g)`)).rows) owners.add(`g${g.id}`);
  if (owners.size > 1 && list.length) throw new AppError(403, 'SHARED_NUMBER', SHARED_NUMBER);
  // a blocked firm (Party Master status Blocked), or every firm of a blocked party group, is not in the app at all:
  // no sign-in, no screens, no orders; a number whose firms are all blocked is told so
  const open = list.filter((a) => a.status !== 'BLOCKED' && !a.groupBlocked).map(({ groupBlocked: _b, ...a }) => a);
  if (list.length && !open.length) throw new AppError(403, 'APP_ACCESS_OFF', BLOCKED);
  return open;
}
export const BLOCKED = 'App access is not active for this number. Please contact our office';
/**
 * Why a firm may not book or have an order approved from the apps: the firm is blocked, or its party group is
 * (a firm on hold may sign in and see its accounts, but not order)
 */
export async function orderBlock(db: Tx, partyId: number) {
  const r = (await db.execute<Row>(sql`select a.name, a.status, g.name as grp, coalesce(g.is_blocked, false) as gb
    from accounts a left join persons g on g.id = a.party_group_id where a.id = ${partyId}`)).rows[0];
  if (!r) return null;
  if (r.gb) return `Party group ${S(r.grp)} is blocked: no orders for ${S(r.name)}`;
  if (r.status === 'BLOCKED') return `${S(r.name)} is blocked: no orders`;
  if (r.status === 'ON_HOLD') return `${S(r.name)} is on hold: no orders`;
  return null;
}
export const SHARED_NUMBER = 'This number is saved on more than one party group or firm in our records, so it cannot be used to log in. Please call our office to correct it.';
export type PortalAccount = Awaited<ReturnType<typeof accountsOf>>[number];

/** the firm a request is about: one of the signed-in mobile's, else refused */
export async function accountFor(db: Tx, mobile: string, accountId: unknown) {
  const list = await accountsOf(db, mobile);
  if (!list.length) throw unauthorized('This mobile number is no longer registered with us');
  const id = Number(accountId) || list[0].id;
  const a = list.find((x) => x.id === id);
  if (!a) throw forbidden('This firm is not registered with your mobile number');
  return a;
}

/* ------------------------------------------------------------------ login code */
const hash = (mobile: string, code: string) => crypto.createHash('sha256').update(`${mobile}:${code}:${process.env.JWT_SECRET ?? ''}`).digest('hex');
/** sends the code; returns the channel it actually went by ('sms' asked for but no SMS provider set up → WhatsApp) */
type Sender = (mcId: number, mobile: string, code: string, channel: 'sms' | 'whatsapp') => Promise<'sms' | 'whatsapp'>;

/** Login screen (as the design): the firm a mobile belongs to, shown under the number before the code is sent.
 *  At most 30 lookups per device (IP) in 10 minutes, so numbers cannot be scanned. */
const lookups = new Map<string, number[]>();
export async function lookupFirm(db: Tx, raw: unknown, ip: string) {
  const { mobile } = z.object({ mobile: MOBILE }).parse(raw);
  const now = Date.now();
  const recent = (lookups.get(ip) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 30) throw conflict('Too many tries. Please wait a few minutes');
  recent.push(now);
  lookups.set(ip, recent);
  if (lookups.size > 5000) for (const [k, v] of lookups) if (!v.some((t) => now - t < 600_000)) lookups.delete(k);
  const list = await accountsOf(db, mobile);
  if (!list.length) throw notFound('This number is not registered with us');
  // a party group's number: the group's name and how many firms (the login screen shows "Kanvi Corporation · 2 firms")
  const groups = new Set(list.map((a) => a.groupId));
  if (list.length > 1 && groups.size === 1 && list[0].groupId) return { name: S(list[0].groupName), gstin: null, more: 0, firms: list.length, group: true };
  return { name: list[0].name, gstin: list[0].gstin, more: list.length - 1, firms: list.length, group: false };
}

/** KYC form: verify a GSTIN with the GST portal and fill the firm name and address (rate-limited like the lookup) */
export async function gstinForKyc(db: Tx, raw: unknown, ip: string) {
  const b = z.object({ gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid GSTIN'), companyId: z.coerce.number().int().positive().optional() }).parse(raw);
  const now = Date.now();
  const recent = (lookups.get(`g|${ip}`) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 15) throw conflict('Too many tries. Please wait a few minutes');
  recent.push(now);
  lookups.set(`g|${ip}`, recent);
  const want = b.companyId || Number(process.env.PORTAL_COMPANY_ID) || 0;
  const co = (await db.execute<{ id: number }>(sql`select c.id from companies c where ${want ? sql`c.id = ${want}` : sql`c.master_company_id is null`} order by c.id limit 1`)).rows[0];
  if (!co) throw notFound('Company');
  const { gstinDetails } = await import('./ewaymulti.js');
  const d = await gstinDetails(db as never, Number(co.id), b.gstin);
  if (d.blocked || (d.status && !/^act/i.test(d.status))) throw unprocessable('This GSTIN is not active on the GST portal');
  return { ...d, pan: b.gstin.slice(2, 12) };
}

/** KYC form: the brokers a new customer can name (names only) */
export async function kycBrokers(db: Tx, raw: unknown) {
  const want = Number((raw as Row | null)?.companyId) || Number(process.env.PORTAL_COMPANY_ID) || 0;
  const co = (await db.execute<{ id: number }>(sql`select coalesce(c.master_company_id, c.id) as id from companies c where ${want ? sql`c.id = ${want}` : sql`c.master_company_id is null`} order by c.id limit 1`)).rows[0];
  if (!co) return [];
  return (await db.execute<{ id: number; name: string }>(sql`select id, name from persons where company_id = ${Number(co.id)} and role = 'BROKER' and not is_blocked order by name limit 300`)).rows
    .map((r) => ({ id: Number(r.id), name: S(r.name) }));
}

/** send a 6-digit code to a registered mobile (at most 5 an hour, one every 30 seconds) */
export async function requestOtp(db: Tx, raw: unknown, ip: string, send: Sender) {
  const { mobile, channel } = z.object({ mobile: MOBILE, channel: z.enum(['sms', 'whatsapp']).default('whatsapp') }).parse(raw);
  const list = await accountsOf(db, mobile);
  if (!list.length) throw notFound('This mobile number is not registered with us. Use "Open an account", or ask your sales person to add it to your firm');
  const recent = (await db.execute<{ n: number; last: string | null }>(sql`
    select count(*)::int as n, max(created_at)::text as last from portal_otps where app = 'customer' and mobile = ${mobile} and created_at > now() - interval '1 hour'`)).rows[0];
  if (N(recent.n) >= 5) throw conflict('Too many codes asked for. Please try again after an hour');
  if (recent.last && Date.now() - new Date(recent.last).getTime() < 30_000) throw conflict('Please wait 30 seconds before asking for another code');
  // a demo number (APP_DEMO_LOGINS, for testing): its fixed code, nothing sent
  const demo = demoCodeFor(mobile);
  const code = demo ?? String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await db.execute(sql`insert into portal_otps (mobile, code_hash, expires_at, ip) values (${mobile}, ${hash(mobile, code)}, now() + interval '10 minutes', ${ip.slice(0, 60)})`);
  const went = demo ? channel : await send(list[0].mcId, mobile, code, channel);
  // only on a test server (PORTAL_OTP_DEV=1) the code comes back in the answer, never in production
  return { sent: true, mobile, channel: went, maskedTo: '+91 ••••• ' + mobile.slice(-5), expiresInSec: 600, ...(process.env.PORTAL_OTP_DEV === '1' && process.env.NODE_ENV !== 'production' ? { devCode: code } : {}) };
}

/** check the code: 5 tries per code, valid 10 minutes, used once */
export async function verifyOtp(db: Tx, raw: unknown) {
  const b = z.object({ mobile: MOBILE, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }).parse(raw);
  const o = (await db.execute<Row>(sql`select id, code_hash, attempts, expires_at > now() as live from portal_otps
    where app = 'customer' and mobile = ${b.mobile} and used_at is null order by id desc limit 1`)).rows[0];
  if (!o || !o.live) throw unprocessable('The code has expired. Ask for a new one');
  if (N(o.attempts) >= 5) throw unprocessable('Too many wrong tries. Ask for a new code');
  if (o.code_hash !== hash(b.mobile, b.code)) {
    await db.execute(sql`update portal_otps set attempts = attempts + 1 where id = ${Number(o.id)}`);
    throw unprocessable(`Wrong code. ${4 - N(o.attempts)} tries left`);
  }
  await db.execute(sql`update portal_otps set used_at = now() where id = ${Number(o.id)}`);
  const accounts = await accountsOf(db, b.mobile);
  if (!accounts.length) throw unauthorized('This mobile number is no longer registered with us');
  return { mobile: b.mobile, accounts };
}

/* ------------------------------------------------------------------ reading as the ERP does */

/** the companies of the group (sharing the party's masters), each in its current financial year */
/** the ids of the companies of a group (for prints across all of them) */
export const companiesOfGroup = async (db: Tx, mcId: number) => (await companiesOf(db, mcId)).map((c) => c.id);

async function companiesOf(db: Tx, mcId: number) {
  const t = today();
  return (await db.execute<Row>(sql`
    select c.id, c.name, f.id as "fyId", f.start_date::text as start from companies c
    join lateral (select id, start_date from financial_years where company_id = c.id
      order by (start_date <= ${t} and end_date >= ${t}) desc, start_date desc limit 1) f on true
    where c.id = ${mcId} or c.master_company_id = ${mcId} order by c.id`)).rows
    .map((r) => ({ id: Number(r.id), name: S(r.name), fyId: Number(r.fyId), start: S(r.start) }));
}
let systemUserId = 0;
/** the user the apps act as when the ERP needs one (orders placed by customers): inactive, cannot sign in */
export async function appUser(db: Tx) {
  if (systemUserId) return systemUserId;
  const r = (await db.execute<{ id: number }>(sql`
    insert into users (name, email, password_hash, role, is_active) values ('Customer App', 'customer-app@yarnflow.local', ${'!' + crypto.randomBytes(24).toString('hex')}, 'ADMIN', false)
    on conflict (email) do update set name = excluded.name returning id`)).rows[0];
  systemUserId = Number(r.id);
  return systemUserId;
}
async function ctxOf(db: Tx, mcId: number, co: { id: number; fyId: number; start: string }): Promise<Ctx> {
  return { db, userId: await appUser(db), role: 'VIEWER', companyId: co.id, fyId: co.fyId, mcId, period: periodOf(co.start) };
}

/**
 * The companies of the group each firm has dealt with (a ledger entry with an amount), latest first. The old software
 * kept a zero opening row for every party in every company, so those do not count; a firm with none gets the main company.
 */
async function firmCompaniesOf(db: Tx, accs: PortalAccount[]) {
  const out = new Map<number, Company[]>();
  if (!accs.length) return out;
  const used = (await db.execute<Row>(sql`select account_id as a, company_id as id, max(date)::text as last from ledger_entries
    where account_id in ${sql.raw('(' + accs.map((a) => a.id).join(',') + ')')} and (debit <> 0 or credit <> 0) group by account_id, company_id`)).rows;
  const cosOf = new Map<number, Company[]>();
  for (const acc of accs) {
    if (!cosOf.has(acc.mcId)) cosOf.set(acc.mcId, await companiesOf(db, acc.mcId));
    const cos = cosOf.get(acc.mcId)!;
    const last = new Map(used.filter((u) => Number(u.a) === acc.id).map((u) => [Number(u.id), S(u.last)]));
    const mine = cos.filter((c) => last.has(c.id)).sort((x, y) => (last.get(y.id) ?? '').localeCompare(last.get(x.id) ?? '') || x.id - y.id);
    out.set(acc.id, mine.length ? mine : cos.slice(0, 1));
  }
  return out;
}
export async function firmCompanies(db: Tx, acc: PortalAccount) {
  return (await firmCompaniesOf(db, [acc])).get(acc.id)!;
}
type Company = Awaited<ReturnType<typeof companiesOf>>[number];

/**
 * The outstanding (receivable) of several firms in every company of the group they deal with, bill by bill: each
 * company's report once for all the firms (side by side), so a group of many firms costs no more than one firm.
 */
export async function outstandingOf(db: Tx, accs: PortalAccount[]) {
  const cosOf = await firmCompaniesOf(db, accs);
  const byCo = new Map<number, { co: Company; mcId: number; ids: number[] }>();
  for (const acc of accs) for (const co of cosOf.get(acc.id) ?? []) {
    const e = byCo.get(co.id) ?? { co, mcId: acc.mcId, ids: [] };
    e.ids.push(acc.id);
    byCo.set(co.id, e);
  }
  const each = await Promise.all([...byCo.values()].map(async (e) => [e.co, await rep.outstanding(await ctxOf(db, e.mcId, e.co), 'receivable', { partyIds: e.ids })] as const));
  const t = today(), week = new Date(Date.parse(t) + 7 * 86_400_000).toISOString().slice(0, 10);
  const out = new Map<number, ReturnType<typeof summary>>();
  function summary(acc: PortalAccount) {
    const bills: Row[] = [];
    let onAccount = 0, interestRate = 0;
    for (const [co, o] of each) {
      for (const b of o.bills as Row[]) {
        if (Number(b.partyId) !== acc.id) continue;
        if (N(b.interestRate) > 0) interestRate = N(b.interestRate);
        if (N(b.pending) > 0.005)
          bills.push({ companyId: co.id, companyName: co.name, id: b.id, number: b.number, date: b.date, dueDate: b.dueDate ?? null, amount: N(b.net), pending: N(b.pending),
            ageDays: N(b.ageDays), overdueDays: N(b.overdueDays), type: b.type,
            // the party's Interest % (Party Master) a year, on what is pending, for the days past the due date
            interest: N(b.interestRate) > 0 && N(b.overdueDays) > 0 ? r2((N(b.pending) * N(b.interestRate) / 100) * (N(b.overdueDays) / 365)) : 0 });
      }
      const p = (o.parties as Row[]).find((x) => Number(x.partyId) === acc.id);
      if (p) onAccount += N(p.onAccount);
    }
    bills.sort((a, b) => N(b.overdueDays) - N(a.overdueDays) || S(a.date).localeCompare(S(b.date)));
    const total = r2(bills.reduce((s2, b) => s2 + N(b.pending), 0));
    const overdue = r2(bills.filter((b) => N(b.overdueDays) > 0).reduce((s2, b) => s2 + N(b.pending), 0));
    const dueSoon = r2(bills.filter((b) => N(b.overdueDays) === 0 && b.dueDate && S(b.dueDate).slice(0, 10) >= t && S(b.dueDate).slice(0, 10) <= week).reduce((s2, b) => s2 + N(b.pending), 0));
    // aging, as the designs: 0–30 / 31–60 / 61–90 / 90+ days from the bill date
    const aging = [[0, 30], [31, 60], [61, 90], [91, 1e9]].map(([lo, hi]) => r2(bills.filter((b) => N(b.ageDays) >= lo && N(b.ageDays) <= hi).reduce((s2, b) => s2 + N(b.pending), 0)));
    const interest = r2(bills.reduce((s2, b) => s2 + N(b.interest), 0));
    return { total, overdue, dueSoon, aging, interestRate, interest, onAccount: r2(onAccount), net: r2(total + onAccount), oldestDays: bills.length ? Math.max(...bills.map((b) => N(b.ageDays))) : 0,
      creditLimit: acc.creditLimit, creditDays: acc.creditDays, bills };
  }
  for (const acc of accs) out.set(acc.id, summary(acc));
  return out;
}

/** the party's outstanding (receivable) in every company of the group it deals with, bill by bill */
export async function outstanding(db: Tx, acc: PortalAccount) {
  return (await outstandingOf(db, [acc])).get(acc.id)!;
}

/** what each ledger entry is, in the customer's words: the yarn and boxes on a bill, the bank and UTR on a receipt, the reason on a note */
export async function particulars(db: Tx, voucherIds: number[]) {
  const ids = [...new Set(voucherIds.filter(Boolean))];
  const part = new Map<number, string>();
  if (ids.length) {
    const rows = (await db.execute<Row>(sql`
      select v.id, v.type, v.total_pcs as boxes, v.instrument_no as instr, coalesce(nullif(v.reason, ''), nullif(v.remark, '')) as reason, v.ref_no as "refNo",
        ba.name as bank, v.extra->>'payMode' as mode,
        (select string_agg(distinct trim(coalesce(nullif(l.brand, '') || ' ', '') || coalesce(i.name, l.description, '')), ', ') from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id and (l.item_id is not null or l.qty > 0)) as items
      from vouchers v left join accounts ba on ba.id = v.bank_account_id
      where v.id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)).rows;
    for (const r of rows) {
      const t = S(r.type);
      const s = t === 'SALE_BILL' || t === 'GENERAL_SALE' ? [r.items, N(r.boxes) ? `${N(r.boxes)} boxes` : null]
        : t === 'RECEIPT' ? [r.bank, [r.mode, r.instr ? `UTR ••${S(r.instr).slice(-4)}` : null].filter(Boolean).join(' ') || null]
        : t === 'CREDIT_NOTE' || t === 'DEBIT_NOTE' || t.endsWith('RETURN') ? [r.reason, r.refNo ? `on ${r.refNo}` : null]
        : [r.reason];
      const txt = s.filter(Boolean).join(' · ');
      if (txt) part.set(Number(r.id), txt);
    }
  }
  return part;
}

/**
 * the party's ledger in one company for a period (default: this year). The companies offered are those the firm deals
 * with; without a choice, the one with its latest entry.
 */
export async function ledger(db: Tx, acc: PortalAccount, q: { companyId?: string; from?: string; to?: string }) {
  const cos = await firmCompanies(db, acc);
  const co = cos.find((c) => c.id === Number(q.companyId)) ?? cos[0];
  if (!co) throw notFound('Company');
  const l = await rep.ledger(await ctxOf(db, acc.mcId, co), acc.id, q.from || undefined, q.to || undefined);
  const part = await particulars(db, (l.entries as Row[]).map((e) => Number(e.voucherId)));
  const entries = (l.entries as Row[]).map((e) => ({ ...e, particulars: part.get(Number(e.voucherId)) ?? S(e.narration) }));
  return { companyId: co.id, companyName: co.name, companies: cos.map((c) => ({ id: c.id, name: c.name })), ...l, entries };
}

/** the party's orders (newest first) with what has been billed against each line */
export async function orders(db: Tx, acc: PortalAccount, q: { status?: string; limit?: string }) {
  const lim = Math.min(Number(q.limit) || 50, 200);
  const st = S(q.status).toUpperCase();
  const filter = st === 'PENDING' ? sql`and v.status in ('OPEN','PARTIAL','PENDING_APPROVAL')` : st === 'DONE' ? sql`and v.status = 'COMPLETED'`
    : st === 'CANCELLED' ? sql`and v.status in ('CANCELLED','REJECTED')` : sql``;
  const rows = (await db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.status, v.net_amount as amount, v.total_qty as qty, v.remark, c.name as "companyName", v.company_id as "companyId",
      (b.name = 'APP ORDER') as "fromApp",
      (select coalesce(sum(sl.qty), 0) from voucher_lines ol join voucher_lines sl on sl.order_line_id = ol.id
         join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED' where ol.voucher_id = v.id) as billed,
      (select string_agg(trim(coalesce(i.name, l.description, '')) || coalesce(' · ' || nullif(l.brand, ''), '') || coalesce(' · ' || nullif(l.grade, ''), ''), ', ' order by l.line_no)
         from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id) as items,
      (select reason from approval_logs where voucher_id = v.id and action in ('REJECTED','CANCELLED') order by id desc limit 1) as reason
    from vouchers v join companies c on c.id = v.company_id left join books b on b.id = v.book_id
    where v.party_id = ${acc.id} and v.type = 'SALES_ORDER' ${filter}
    order by v.date desc, v.id desc limit ${lim}`)).rows;
  return rows.map((r) => ({ ...r, id: Number(r.id), status: S(r.status), amount: N(r.amount), qty: N(r.qty), billed: N(r.billed), pending: r2(Math.max(0, N(r.qty) - N(r.billed))), statusLabel: statusLabel(S(r.status)) }));
}
const statusLabel = (s: string) => ({ PENDING_APPROVAL: 'Waiting for approval', OPEN: 'Approved', PARTIAL: 'Part dispatched', COMPLETED: 'Dispatched', CLOSED: 'Closed', CANCELLED: 'Cancelled', REJECTED: 'Rejected' })[s] ?? s;

/** one order of the party, with its lines and history */
export async function order(db: Tx, acc: PortalAccount, id: number) {
  const v = (await db.execute<Row>(sql`select id, company_id as "companyId", party_id as "partyId" from vouchers where id = ${id} and type = 'SALES_ORDER'`)).rows[0];
  if (!v || Number(v.partyId) !== acc.id) throw notFound('Order');
  const co = (await companiesOf(db, acc.mcId)).find((c) => c.id === Number(v.companyId));
  if (!co) throw notFound('Order');
  const d = (await docs.getDoc(await ctxOf(db, acc.mcId, co), TYPES.SALES_ORDER, id)) as Row & { lines: Row[] };
  const hist = (await db.execute<Row>(sql`select action, reason, at from approval_logs where voucher_id = ${id} order by id`)).rows;
  const billed = (await db.execute<Row>(sql`
    select sv.id, sv.number, sv.date::text as date, sum(sl.qty) as qty from voucher_lines ol
    join voucher_lines sl on sl.order_line_id = ol.id
    join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED'
    where ol.voucher_id = ${id} group by sv.id, sv.number, sv.date order by sv.date`)).rows;
  return {
    id, number: d.number, date: d.date, status: d.status, statusLabel: statusLabel(S(d.status)), companyName: co.name, remark: d.remark ?? null,
    amount: N(d.netAmount), taxable: N(d.taxableAmount ?? d.amount), gst: r2(N(d.netAmount) - N(d.taxableAmount ?? d.amount)), qty: N(d.totalQty),
    canCancel: d.status === 'PENDING_APPROVAL',
    // line amounts before GST (as on the review screen); GST is shown once, in the totals
    lines: d.lines.map((l) => ({ itemName: l.itemName ?? l.description, brand: l.brand ?? null, grade: l.grade ?? null, qty: N(l.qty), rate: N(l.rate), amount: r2(N(l.taxableAmount ?? N(l.qty) * N(l.rate))),
      listRate: N((l.extra as Row | null)?.appListRate) || null })),
    history: hist.map((h) => ({ action: h.action, reason: h.reason ?? null, at: h.at })),
    bills: billed.map((b) => ({ id: Number(b.id), number: b.number, date: b.date, qty: N(b.qty) }))
  };
}

/** the party's sale bills (newest first) and what is still to pay on each */
export async function bills(db: Tx, acc: PortalAccount, q: { limit?: string }) {
  const lim = Math.min(Number(q.limit) || 50, 200);
  const rows = (await db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.net_amount as amount, v.total_qty as qty, v.company_id as "companyId", c.name as "companyName",
      v.ewb_no as "ewbNo", v.lr_no as "lrNo", t.name as transporter
    from vouchers v join companies c on c.id = v.company_id left join transporters t on t.id = v.transporter_id
    where v.party_id = ${acc.id} and v.type = 'SALE_BILL' and v.status <> 'CANCELLED'
    order by v.date desc, v.id desc limit ${lim}`)).rows;
  const os = await outstanding(db, acc);
  const pend = new Map(os.bills.map((b) => [Number(b.id), N(b.pending)]));
  return rows.map((r) => ({ ...r, id: Number(r.id), status: S(r.status), amount: N(r.amount), qty: N(r.qty), pending: pend.get(Number(r.id)) ?? 0, paid: !pend.has(Number(r.id)) }));
}

/**
 * Every bill of every firm of the signed-in number (the party group), newest first: paid and pending, with what is
 * still due on each and its firm. Filters: one firm, pending / paid, a bill number; in pages of 50.
 */
export async function groupBills(db: Tx, accs: PortalAccount[], q: { firm?: string; status?: string; q?: string; offset?: string; limit?: string }) {
  const one = Number(q.firm) || 0;
  const list = one ? accs.filter((a) => a.id === one) : accs;
  if (!list.length) return { rows: [], total: 0, counts: { all: 0, pending: 0, paid: 0 }, pendingAmount: 0 };
  const firmOf = new Map(list.map((a) => [a.id, a.name]));
  const osOf = await outstandingOf(db, list);
  const pend = new Map<number, Row>();
  for (const a of list) for (const b of osOf.get(a.id)?.bills ?? []) pend.set(Number(b.id), b);
  const st = S(q.status || 'all');
  const pendIds = [...pend.keys()];
  const filt = st === 'pending' ? sql`and v.id in ${sql.raw('(' + [0, ...pendIds].join(',') + ')')}` : st === 'paid' ? sql`and v.id not in ${sql.raw('(' + [0, ...pendIds].join(',') + ')')}` : sql``;
  const search = S(q.q).trim() ? sql`and v.number ilike ${'%' + S(q.q).trim() + '%'}` : sql``;
  const lim = Math.min(Number(q.limit) || 50, 100), off = Math.max(0, Number(q.offset) || 0);
  const ids = sql.raw('(' + list.map((a) => a.id).join(',') + ')');
  const [rows, cnt] = await Promise.all([
    db.execute<Row>(sql`select v.id, v.party_id as "firmId", v.number, v.date::text as date, v.net_amount as amount, v.total_qty as qty, c.name as "companyName",
        v.ewb_no as "ewbNo", v.lr_no as "lrNo", t.name as transporter
      from vouchers v join companies c on c.id = v.company_id left join transporters t on t.id = v.transporter_id
      where v.party_id in ${ids} and v.type = 'SALE_BILL' and v.status <> 'CANCELLED' ${filt} ${search}
      order by v.date desc, v.id desc limit ${lim} offset ${off}`).then((r) => r.rows),
    db.execute<Row>(sql`select count(*)::int as n from vouchers v where v.party_id in ${ids} and v.type = 'SALE_BILL' and v.status <> 'CANCELLED'`).then((r) => r.rows[0])
  ]);
  const all = N(cnt?.n);
  return {
    rows: rows.map((r) => {
      const b = pend.get(Number(r.id));
      return { id: Number(r.id), firmId: Number(r.firmId), firm: firmOf.get(Number(r.firmId)) ?? '', number: S(r.number), date: S(r.date), amount: N(r.amount), qty: N(r.qty),
        companyName: S(r.companyName), transporter: (r.transporter as string) ?? null, lrNo: (r.lrNo as string) ?? null,
        pending: b ? N(b.pending) : 0, paid: !b, dueDate: b ? ((b.dueDate as string) || null) : null, overdueDays: b ? N(b.overdueDays) : 0 };
    }),
    total: st === 'pending' ? pend.size : st === 'paid' ? all - pend.size : all,
    counts: { all, pending: pend.size, paid: all - pend.size },
    pendingAmount: Math.round([...pend.values()].reduce((s2, b) => s2 + N(b.pending), 0) * 100) / 100
  };
}

/** a sale bill of the party (for its PDF): the company it is in, else refused */
/** the ERP print page of one of the party's own bills or Dr / Cr notes */
const PRINT_SLUG: Record<string, string> = { SALE_BILL: 'sale-bills', CREDIT_NOTE: 'credit-notes', DEBIT_NOTE: 'debit-notes' };
export async function billPrint(db: Tx, acc: PortalAccount, id: number) {
  const v = (await db.execute<Row>(sql`select company_id, party_id, type, status from vouchers where id = ${id}`)).rows[0];
  const slug = v && PRINT_SLUG[S(v.type)];
  if (!v || !slug || Number(v.party_id) !== acc.id || v.status === 'CANCELLED') throw notFound('Bill');
  return { companyId: Number(v.company_id), link: `/print/${slug}/${id}` };
}

/** home: what the customer looks at first */
export async function home(db: Tx, acc: PortalAccount) {
  const [os, ord, rl] = await Promise.all([outstanding(db, acc), orders(db, acc, { limit: '5' }), rates.published(db, acc.mcId)]);
  const lastPay = (await db.execute<Row>(sql`select v.date::text as date, v.net_amount as amount from vouchers v
    where v.party_id = ${acc.id} and v.type = 'RECEIPT' and v.status <> 'CANCELLED' order by v.date desc, v.id desc limit 1`)).rows[0];
  return {
    account: acc,
    outstanding: { total: os.total, overdue: os.overdue, dueSoon: os.dueSoon, net: os.net, onAccount: os.onAccount, aging: os.aging, oldestDays: os.oldestDays, bills: os.bills.length,
      creditLimit: acc.creditLimit, creditDays: acc.creditDays, creditLeft: acc.creditLimit > 0 ? Math.round((acc.creditLimit - os.net) * 100) / 100 : null },
    lastPayment: lastPay ? { date: lastPay.date, amount: N(lastPay.amount) } : null,
    pendingOrders: N((await db.execute<{ n: number }>(sql`select count(*)::int as n from vouchers where party_id = ${acc.id} and type = 'SALES_ORDER'
      and status in ('PENDING_APPROVAL','OPEN','PARTIAL')`)).rows[0]?.n),
    recentOrders: ord,
    rates: { date: rl.date, count: rl.rows.length, top: rl.rows.slice(0, 5).map(forCustomer) },
    // the company of the group this firm deals with most lately (shown under its name; the group's own name otherwise)
    company: (await firmCompanies(db, acc))[0]?.name ?? acc.companyName
  };
}

/** All firms: every firm of the signed-in mobile with what it owes, and the totals (Home › Your firms, Accounts › All firms) */
export async function firms(db: Tx, mobile: string) {
  const list = await accountsOf(db, mobile);
  const [osOf, active] = await Promise.all([outstandingOf(db, list), list.length ? db.execute<Row>(sql`select party_id as id, count(*)::int as n from vouchers
    where party_id in ${sql.raw('(' + list.map((a) => a.id).join(',') + ')')} and type = 'SALES_ORDER' and status in ('PENDING_APPROVAL','OPEN','PARTIAL') group by party_id`) : { rows: [] as Row[] }]);
  const rows = list.map((a) => {
    const os = osOf.get(a.id)!;
    const saudas = N(active.rows.find((r) => Number(r.id) === a.id)?.n);
    return { id: a.id, name: a.name, city: a.city, gstin: a.gstin, groupId: a.groupId, groupName: a.groupName, creditLimit: a.creditLimit,
      net: os.net, total: os.total, overdue: os.overdue, aging: os.aging, oldestDays: os.oldestDays, activeSaudas: saudas,
      bills: os.bills.map((b) => ({ id: Number(b.id), number: S(b.number), date: S(b.date), dueDate: (b.dueDate as string) || null, amount: N(b.amount), pending: N(b.pending), ageDays: N(b.ageDays), overdueDays: N(b.overdueDays) })),
      onAccount: os.onAccount };
  });
  const r2_ = (n: number) => Math.round(n * 100) / 100;
  const groups = [...new Map(rows.filter((r) => r.groupId).map((r) => [r.groupId, r.groupName])).entries()].map(([id, name]) => ({ id: Number(id), name: S(name) }));
  return {
    groups,
    net: r2_(rows.reduce((s, r) => s + r.net, 0)), overdue: r2_(rows.reduce((s, r) => s + r.overdue, 0)),
    aging: [0, 1, 2, 3].map((i) => r2_(rows.reduce((s, r) => s + N(r.aging[i]), 0))),
    firms: rows
  };
}

/* ------------------------------------------------------------------ ordering */
const OrderIn = z.object({
  accountId: z.coerce.number().int().positive(),
  lines: z.array(z.object({
    itemId: z.coerce.number().int().positive(),
    brandId: z.coerce.number().int().positive().nullable().optional(),
    grade: z.string().trim().max(40).nullable().optional(),
    /** a lot the customer picked; empty = any lot of that grade (the office picks) */
    lotNo: z.string().trim().max(40).nullable().optional(),
    qty: z.coerce.number().positive('Enter the quantity').max(1_000_000),
    /** the customer's offer; empty = the listed rate */
    rate: z.coerce.number().positive().max(100000).nullable().optional(),
    /** the list rate the customer was shown: if the office has published another since, the sauda is not sent */
    seenRate: z.coerce.number().positive().max(100000).nullable().optional()
  })).min(1, 'Add at least one item').max(20),
  remark: z.string().trim().max(200).nullable().optional(),
  /** deliver to another firm of the party group, or a delivery party the group has used; empty = the billing firm's own address */
  shipToId: z.coerce.number().int().positive().nullable().optional(),
  /** credit days ("dharo") the customer asks for; empty = the firm's usual days. More than usual waits for approval */
  creditDays: z.coerce.number().int().min(0, 'Credit days cannot be negative').max(180, 'At most 180 days').nullable().optional(),
  /** asked again after the duplicate warning */
  confirmDuplicate: z.boolean().optional()
});

/** the book app orders go in: its own series (APP00001/26-27) under Sales Order, waiting for approval */
export async function ensureAppOrderBook(db: Tx, companyId: number) {
  const have = (await db.execute<{ id: number }>(sql`select id from books where company_id = ${companyId} and voucher_type = 'SALES_ORDER' and name = 'APP ORDER'`)).rows[0];
  if (have) return Number(have.id);
  const r = (await db.execute<{ id: number }>(sql`insert into books (company_id, voucher_type, name, prefix, padding, with_fy_suffix, is_default)
    values (${companyId}, 'SALES_ORDER', 'APP ORDER', 'APP', 5, true, false) returning id`)).rows[0];
  return Number(r.id);
}

/** the company an app order goes to: where the party last ordered or was billed, else the group's main company */
export async function orderCompany(db: Tx, acc: Pick<PortalAccount, "id" | "mcId">) {
  const cos = await companiesOf(db, acc.mcId);
  const last = (await db.execute<{ c: number }>(sql`select company_id as c from vouchers where party_id = ${acc.id} and type in ('SALES_ORDER','SALE_BILL')
    order by date desc, id desc limit 1`)).rows[0];
  return cos.find((c) => c.id === Number(last?.c)) ?? cos[0];
}

/** price an order without saving it (the review screen): the day's rate, the offer, GST, what needs approval */
export async function quote(db: Tx, acc: PortalAccount, raw: unknown) {
  const b = OrderIn.parse(raw);
  const its = (await db.execute<Row>(sql`select i.id, i.name, i.gst_rate as "gstRate", i.company_id as cid, i.lustre, br.name as company from items i left join brands br on br.id = i.brand_id
    where i.id in ${sql.raw('(' + b.lines.map((l) => l.itemId).join(',') + ')')}`)).rows;
  // GST: inside the state CGST + SGST, else IGST (party's state against the company's)
  const st = (await db.execute<Row>(sql`select (select state_code from companies where id = ${acc.mcId}) as co, state_code as party, name, gstin from accounts where id = ${acc.id}`)).rows[0];
  const interState = !!(st?.co && st?.party && S(st.co) !== S(st.party));
  const brandNames = new Map((await db.execute<Row>(sql`select id, name from brands where company_id = ${acc.mcId}`)).rows.map((r) => [Number(r.id), S(r.name)]));
  const lines = [];
  // a list past its "valid till" takes no saudas until the office publishes the next
  const list = await rates.published(db, acc.mcId);
  if (list.date && !list.open) throw new AppError(422, 'RATES_CLOSED', 'Today’s rates are being updated. Please book after the new rates are out');
  const changed: { itemId: number; item: string; grade: string | null; was: number; now: number }[] = [];
  // payment terms: VND (1 day) at the list rate, Dhara (15 days, or more with approval) at the list rate + the Dhara
  // difference. Not chosen: the firm's usual credit days when they are Dhara, else VND
  const days = b.creditDays ?? (rates.isDhara(acc.creditDays) ? acc.creditDays : rates.VND_DAYS);
  for (const l of b.lines) {
    const it = its.find((x) => Number(x.id) === l.itemId);
    if (!it || Number(it.cid) !== acc.mcId) throw badRequest('Unknown item');
    const lr = await rates.rateFor(db, acc.mcId, { itemId: l.itemId, brandId: l.brandId ?? null, grade: l.grade ?? null, current: true, creditDays: days });
    if (!lr.rate) throw unprocessable(`${S(it.name)} has no rate today. Please call us for a rate`);
    if (l.seenRate && Math.abs(l.seenRate - lr.rate) > 0.004) changed.push({ itemId: l.itemId, item: S(it.name), grade: l.grade?.toUpperCase() || null, was: l.seenRate, now: lr.rate });
    const rate = l.rate ?? lr.rate;
    const taxable = r2(rate * l.qty);
    const gst = r2((taxable * N(it.gstRate)) / 100);
    lines.push({ itemId: l.itemId, itemName: S(it.name), company: (it.company as string) || null, lustre: (it.lustre as string) || null, brandId: l.brandId ?? null, brandName: l.brandId ? brandNames.get(l.brandId) ?? null : null, grade: l.grade?.toUpperCase() || null,
      lotNo: l.lotNo || null, qty: l.qty, listRate: lr.rate, rate, offer: rate < lr.rate, belowFloor: rate < lr.minRate, gstRate: N(it.gstRate), taxable, gst, amount: r2(taxable + gst) });
  }
  // the office published new rates since the customer saw these: nothing is booked at a rate they did not see
  if (changed.length) throw new AppError(409, 'RATE_CHANGED', 'Rates changed: ' + changed.map((c) => `${c.item}${c.grade ? ' ' + c.grade : ''} was ₹ ${c.was.toFixed(2)}, now ₹ ${c.now.toFixed(2)}`).join('; ') + '. Please check the new total', { changed });
  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  const os = await outstanding(db, acc);
  const reasons: string[] = [];
  if (lines.some((l) => l.belowFloor)) reasons.push('Rate offer below today’s rate');
  if (acc.creditLimit > 0 && os.net + total > acc.creditLimit) reasons.push('Over credit limit');
  if (os.overdue > 0) reasons.push('Overdue bills');
  // up to Dhara's 15 days (or the firm's own longer credit) goes as it is; more waits for approval
  const allowed = Math.max(rates.DHARA_DAYS, acc.creditDays);
  if (days > allowed) reasons.push(`Asked for ${days} days credit (Dhara is ${rates.DHARA_DAYS}${acc.creditDays > rates.DHARA_DAYS ? `, usual ${acc.creditDays}` : ''})`);
  const gst = r2(lines.reduce((s, l) => s + l.gst, 0));
  const gstRates = [...new Set(lines.map((l) => l.gstRate))];
  return { lines: lines.map(({ belowFloor: _f, ...l }) => l), qty: r2(lines.reduce((s, l) => s + l.qty, 0)), taxable: r2(lines.reduce((s, l) => s + l.taxable, 0)), gst, total,
    interState, gstRate: gstRates.length === 1 ? gstRates[0] : null, cgst: interState ? 0 : r2(gst / 2), sgst: interState ? 0 : r2(gst - r2(gst / 2)), igst: interState ? gst : 0,
    billTo: { name: S(st?.name), gstin: (st?.gstin as string) || null }, creditDays: days, usualCreditDays: acc.creditDays,
    term: rates.isDhara(days) ? 'DHARA' : 'VND', terms: rates.TERMS, dharaExtra: list.dharaExtra,
    outstanding: os.net, creditLimit: acc.creditLimit, overdue: os.overdue, reasons };
}

/** place the order: a Sales Order in the APP ORDER book, waiting for approval */
export async function placeOrder(db: Tx, acc: PortalAccount, raw: unknown) {
  const b = OrderIn.parse(raw);
  if (acc.status === 'BLOCKED' || acc.status === 'ON_HOLD') throw forbidden('Your account is on hold. Please call our office to place an order');
  const qt = await quote(db, acc, b);
  // the same order again within 10 minutes is asked about first (a double tap, or the app sent twice)
  if (!b.confirmDuplicate) {
    const sig = qt.lines.map((l) => `${l.itemId}:${l.qty}`).sort().join(',');
    const recent = (await db.execute<Row>(sql`select v.id, v.number, (select string_agg(l.item_id || ':' || round(l.qty::numeric, 3)::float8, ',' order by l.item_id || ':' || round(l.qty::numeric, 3)::float8)
      from voucher_lines l where l.voucher_id = v.id) as sig from vouchers v join books b on b.id = v.book_id
      where v.party_id = ${acc.id} and v.type = 'SALES_ORDER' and b.name = 'APP ORDER' and v.status <> 'CANCELLED' and v.created_at > now() - interval '10 minutes'`)).rows;
    const dup = recent.find((r) => S(r.sig) === sig);
    if (dup) throw conflict(`DUPLICATE:You placed the same order (${S(dup.number)}) a few minutes ago. Place it again?`);
  }
  // deliver to: a firm of the same party group, or a delivery party one of them has used (never anyone else's address)
  let shipTo: number | null = null;
  if (b.shipToId && b.shipToId !== acc.id) {
    const ok = (await custApp.addresses(db, acc)).some((a) => (a.accountId ?? a.id) === b.shipToId);
    if (!ok) throw badRequest('Choose one of your delivery addresses');
    shipTo = b.shipToId;
  }
  const co = await orderCompany(db, acc);
  const ctx = await ctxOf(db, acc.mcId, co);
  ctx.role = 'ADMIN';
  const bookId = await ensureAppOrderBook(db, co.id);
  const v = (await docs.createDoc(ctx, TYPES.SALES_ORDER, {
    date: today(), partyId: acc.id, bookId, creditDays: qt.creditDays || undefined, deliveryPartyId: shipTo ?? undefined,
    remark: ('Customer app' + (b.remark ? ': ' + b.remark : '')).slice(0, 240),
    lines: qt.lines.map((l) => ({ itemId: l.itemId, brand: l.brandName ?? l.company, grade: l.grade, lotNo: l.lotNo ?? undefined, qty: l.qty, rate: l.rate,
      extra: { appListRate: String(l.listRate), appOffer: l.offer ? '1' : '0', appTerm: qt.term } }))
  }, { pendingApproval: ['Customer app order', ...qt.reasons].join('; ') })) as Row;
  // the sales person of the party and every approver hear of it at once
  // an order with nothing to look at (today's listed rates, within the credit limit, nothing overdue) can be approved
  // from the notification itself; any other is opened to review
  const clean = !qt.reasons.length && qt.lines.every((l) => !l.offer);
  await notify(db, { staffOfCompany: co.id, partyId: acc.id }, { title: `New order from ${acc.name}`, body: `${S(v.number)} · ${qt.qty.toLocaleString('en-IN')} kg · ₹ ${qt.total.toLocaleString('en-IN')}${qt.reasons.length ? ' · ' + qt.reasons.join(', ') : ''}`,
    data: { kind: 'order', id: Number(v.id), quick: clean }, ...(clean ? { categoryId: 'order_quick' } : {}) }).catch(() => null);
  return { id: Number(v.id), number: v.number, status: v.status, statusLabel: statusLabel(S(v.status)), total: qt.total, reasons: qt.reasons };
}

/** the customer takes back an order that is still waiting for approval */
export async function cancelOrder(db: Tx, acc: PortalAccount, id: number, raw: unknown) {
  const reason = z.object({ reason: z.string().trim().max(200).optional() }).parse(raw ?? {}).reason || 'Cancelled by the customer';
  const v = (await db.execute<Row>(sql`select id, company_id as "companyId", party_id as "partyId", status from vouchers where id = ${id} and type = 'SALES_ORDER'`)).rows[0];
  if (!v || Number(v.partyId) !== acc.id) throw notFound('Order');
  if (v.status !== 'PENDING_APPROVAL') throw conflict('This order is already approved. Please call us to change or cancel it');
  const co = (await companiesOf(db, acc.mcId)).find((c) => c.id === Number(v.companyId))!;
  const ctx = await ctxOf(db, acc.mcId, co);
  ctx.role = 'ADMIN';
  await docs.docAction(ctx, TYPES.SALES_ORDER, id, 'cancel', reason);
  return { id, status: 'CANCELLED' };
}

/** the customer answers the rate sales sent back on a waiting sauda: accept (booked at it) or decline (cancelled) */
export async function answerCounter(db: Tx, acc: PortalAccount, id: number, raw: unknown) {
  const { accept } = z.object({ accept: z.boolean() }).parse(raw ?? {});
  const v = (await db.execute<Row>(sql`select id, company_id as "companyId", party_id as "partyId" from vouchers where id = ${id} and type = 'SALES_ORDER'`)).rows[0];
  if (!v || Number(v.partyId) !== acc.id) throw notFound('Order');
  const co = (await companiesOf(db, acc.mcId)).find((c) => c.id === Number(v.companyId));
  if (!co) throw notFound('Order');
  const { answerCounter: answer } = await import('./salesScreens.js');
  const r = await answer(await ctxOf(db, acc.mcId, co), id, accept);
  await notify(db, { staffOfCompany: co.id, partyId: acc.id }, { title: accept ? `${acc.name} accepted your rate` : `${acc.name} declined your rate`, body: `Sauda ${id}`, data: { kind: 'order', id } }).catch(() => null);
  return r;
}

/** today's rates for the customer (the latest published Daily Rate List) */
export async function todaysRates(db: Tx, acc: PortalAccount) {
  const l = await rates.published(db, acc.mcId);
  return { ...l, rows: l.rows.map(forCustomer) };
}
/** a rate line as a customer may see it: never the minimum rate (the floor is for staff only) */
const forCustomer = ({ minRate: _floor, ...r }: rates.PublishedRate) => r;

/* ------------------------------------------------------------------ new customer */
const KycIn = z.object({
  firmName: z.string().trim().min(2, 'Enter the firm name').max(160),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid GSTIN').optional().nullable().or(z.literal('').transform(() => null)),
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN').optional().nullable().or(z.literal('').transform(() => null)),
  contactPerson: z.string().trim().min(2, 'Enter your name').max(120),
  mobile: MOBILE,
  email: z.string().trim().email('Enter a valid email').max(160).optional().nullable().or(z.literal('').transform(() => null)),
  address1: z.string().trim().max(400).optional().nullable(),
  city: z.string().trim().min(2, 'Enter the city').max(80),
  state: z.string().trim().max(60).optional().nullable(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit pincode').optional().nullable().or(z.literal('').transform(() => null)),
  businessType: z.string().trim().max(60).optional().nullable(),
  monthlyKg: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
  referredBy: z.string().trim().max(120).optional().nullable(),
  /** the design's other sections: looms, loom type, other mobile, gaam, sakh, samaj, residence, reference, broker,
   *  bank, account no., IFSC, security cheques, Aadhaar (masked) — kept as filled for the office to verify */
  details: z.record(z.string(), z.union([z.string().max(300), z.number(), z.boolean(), z.null(),
    z.array(z.record(z.string(), z.string().max(120))).max(5)])).optional().nullable()
});

/** "Open an account": the request waits in the ERP (New customer requests) until someone opens the party */
export async function kyc(db: Tx, raw: unknown) {
  const b = KycIn.parse(raw);
  // the company group the app belongs to: the app sends it (its build setting), else the server's PORTAL_COMPANY_ID, else the first group
  const want = Number((raw as Row | null)?.companyId) || Number(process.env.PORTAL_COMPANY_ID) || 0;
  const mc = (await db.execute<{ id: number }>(sql`select coalesce(c.master_company_id, c.id) as id from companies c
    where ${want ? sql`c.id = ${want}` : sql`c.master_company_id is null`} order by c.id limit 1`)).rows[0];
  if (!mc) throw notFound('Company');
  const open = (await db.execute<{ n: number }>(sql`select count(*)::int as n from portal_kyc where mobile = ${b.mobile} and status = 'PENDING' and company_id = ${Number(mc.id)}`)).rows[0];
  if (N(open.n) > 0) throw conflict('We already have your request. Our team will call you soon');
  // Aadhaar is kept masked: only the last 4 digits
  const details = b.details ? { ...b.details } : null;
  if (details && typeof details.aadhaar === 'string') details.aadhaar = 'XXXX XXXX ' + details.aadhaar.replace(/\D/g, '').slice(-4);
  const key = crypto.randomBytes(24).toString('hex');
  const r = (await db.execute<{ id: number }>(sql`
    insert into portal_kyc (company_id, firm_name, gstin, pan, contact_person, mobile, email, address1, city, state, pincode, business_type, monthly_kg, referred_by, details, draft_key)
    values (${Number(mc.id)}, ${b.firmName}, ${b.gstin ?? null}, ${b.pan ?? null}, ${b.contactPerson}, ${b.mobile}, ${b.email ?? null}, ${b.address1 ?? null}, ${b.city},
      ${b.state ?? null}, ${b.pincode ?? null}, ${b.businessType ?? null}, ${b.monthlyKg ?? null}, ${b.referredBy ?? null}, ${details ? JSON.stringify(details) : null}::jsonb, ${key}) returning id`)).rows[0];
  await notify(db, { staffOfCompany: Number(mc.id) }, { title: 'New customer request', body: `${b.firmName}, ${b.city} · ${b.contactPerson} ${b.mobile}`, data: { kind: 'kyc', id: Number(r.id) } }).catch(() => null);
  return { id: Number(r.id), status: 'PENDING', uploadKey: key };
}

export const FILE_KINDS = ['gst_certificate', 'aadhaar_front', 'aadhaar_back', 'pan', 'cancelled_cheque', 'factory_photo'] as const;
/** a KYC document (PDF or photo, up to 6 MB), with the key the request returned */
export async function kycFile(db: Tx, id: number, raw: unknown) {
  const b = z.object({ key: z.string().length(48), kind: z.enum(FILE_KINDS), fileName: z.string().trim().min(1).max(200),
    contentType: z.string().regex(/^(application\/pdf|image\/(jpeg|png|webp|heic))$/, 'Send a PDF or a photo'), data: z.string().min(10) }).parse(raw);
  const k = (await db.execute<Row>(sql`select id, draft_key from portal_kyc where id = ${id}`)).rows[0];
  if (!k || !k.draft_key || !crypto.timingSafeEqual(Buffer.from(S(k.draft_key)), Buffer.from(b.key))) throw forbidden('This upload link is not valid');
  const buf = Buffer.from(b.data, 'base64');
  if (buf.length > 6 * 1024 * 1024) throw unprocessable('The file is larger than 6 MB');
  await db.execute(sql`delete from portal_files where kyc_id = ${id} and kind = ${b.kind}`);
  await db.execute(sql`insert into portal_files (kyc_id, kind, file_name, content_type, size, data) values (${id}, ${b.kind}, ${b.fileName}, ${b.contentType}, ${buf.length}, ${buf})`);
  return { kind: b.kind, size: buf.length };
}

/** the ERP list of new-customer requests */
export async function kycList(ctx: Ctx, q: { status?: string }) {
  const st = S(q.status || 'PENDING').toUpperCase();
  return (await ctx.db.execute<Row>(sql`select k.*, a.name as "accountName", u.name as "decidedBy" from portal_kyc k
    left join accounts a on a.id = k.account_id left join users u on u.id = k.decided_by_id
    where k.company_id = ${ctx.mcId} ${st === 'ALL' ? sql`` : sql`and k.status = ${st}`} order by k.id desc limit 500`)).rows;
}

/** mark a request done (with the party it became) or declined */
export async function kycDecide(ctx: Ctx, id: number, raw: unknown) {
  const b = z.object({ status: z.enum(['APPROVED', 'REJECTED']), accountId: z.coerce.number().int().positive().optional().nullable(), note: z.string().trim().max(500).optional().nullable() }).parse(raw);
  if (b.status === 'APPROVED' && !b.accountId) throw unprocessable('Choose the party opened for this request');
  const r = await ctx.db.execute(sql`update portal_kyc set status = ${b.status}, account_id = ${b.accountId ?? null}, note = ${b.note ?? null}, decided_by_id = ${ctx.userId}, decided_at = now()
    where id = ${id} and company_id = ${ctx.mcId}`);
  if (!r.rowCount) throw notFound('Request');
  return { id, status: b.status };
}

/**
 * App sign-in check (ERP › Party Group Master / New Customer Requests): numbers that sign in to firms of more than
 * one owner. A party group (one owner) counts once; a firm with no group counts as its own owner. Such a number —
 * a broker's, an accountant's, the office's own — would see all those owners' firms, so the office corrects the party
 * master (or puts the firms in one party group) before giving out the app.
 */
export async function sharedNumbers(db: Tx, mcId: number) {
  const rows = (await db.execute<Row>(sql`
    with nums as (
      select unnest(party_mobiles(a)) as m, a.id as "firmId", a.name as firm, case when is_app_group(g) then g.id end as gid,
        case when is_app_group(g) then g.name end as grp, 'firm' as src
      from accounts a left join persons g on g.id = a.party_group_id
      where a.company_id = ${mcId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE'
      union all
      select unnest(mobiles_of(g.phone)), null, null, g.id, g.name, 'group' from persons g where g.company_id = ${mcId} and is_app_group(g)
    )
    select m as mobile, count(distinct coalesce('g' || gid, 'p' || "firmId"))::int as owners,
      json_agg(json_build_object('firmId', "firmId", 'firm', firm, 'groupId', gid, 'group', grp, 'on', src) order by grp nulls last, firm) as hits
    from nums group by m having count(distinct coalesce('g' || gid, 'p' || "firmId")) > 1 order by 2 desc, 1`)).rows;
  return rows.map((r) => ({ mobile: S(r.mobile), owners: N(r.owners), hits: r.hits }));
}
