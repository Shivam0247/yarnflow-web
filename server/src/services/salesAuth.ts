/**
 * Sales app sign-in: the staff member's mobile and a 6-digit code on WhatsApp (no password on the phone).
 *
 * Whose number: an active ERP user whose Users › Mobile it is, or the app user linked to the sales person whose number
 * it is (Masters › Persons › Sales Person). It must lead to one user only — a number saved on two sales persons, or on
 * two users, is refused (the office corrects it in the ERP, which also refuses to save such a number again).
 */
import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { demoCodeFor } from './demoLogin.js';
import { AppError, conflict, notFound, unauthorized, unprocessable } from '../lib/errors.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const MOBILE = z.string().transform((s) => s.replace(/\D/g, '').slice(-10)).refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a 10-digit mobile number');
const hash = (mobile: string, code: string) => crypto.createHash('sha256').update(`sales|${mobile}|${code}`).digest('hex');

export const STAFF_SHARED = 'This number is saved on more than one sales person or user, so it cannot be used to sign in. Please ask the office to correct it in the ERP.';

/** the one active user this number signs in (refused when none, or more than one) */
export async function staffOf(db: Tx, mobile: string) {
  const persons = (await db.execute<Row>(sql`select p.id, p.name, p.user_id as "userId", u.is_active as active from persons p left join users u on u.id = p.user_id
    where p.role = 'SALES_PERSON' and mobiles_of(p.phone) && mobiles_of(${mobile})`)).rows;
  if (persons.length > 1) throw new AppError(403, 'SHARED_NUMBER', STAFF_SHARED);
  const users = (await db.execute<Row>(sql`select id from users where is_active and password_hash not like '!%' and mobiles_of(mobile) && mobiles_of(${mobile})`)).rows.map((r) => N(r.id));
  const ids = new Set(users);
  const p = persons[0];
  if (p?.userId && p.active) ids.add(N(p.userId));
  if (ids.size > 1) throw new AppError(403, 'SHARED_NUMBER', STAFF_SHARED);
  if (!ids.size) {
    if (p) throw notFound(`This number is on sales person ${S(p.name)}, who has no app user yet. Please ask the office to create one in the ERP (Users) and link it in Sales Targets.`);
    throw notFound('This number is not registered for the Sales app. Please ask the office to save it on your user in the ERP (Users).');
  }
  const id = [...ids][0];
  const co = (await db.execute<Row>(sql`select coalesce(c.master_company_id, c.id) as mc from user_companies uc join companies c on c.id = uc.company_id
    where uc.user_id = ${id} order by (c.master_company_id is null) desc, c.id limit 1`)).rows[0];
  if (!co) throw unprocessable('Your user has no company. Ask the admin to give you access in the ERP (Users).');
  return { userId: id, mcId: N(co.mc) };
}

export type Sender = (mcId: number, mobile: string, code: string) => Promise<string>;

/** send a code (at most 5 an hour, one every 30 seconds) */
export async function requestOtp(db: Tx, raw: unknown, ip: string, send: Sender) {
  const { mobile } = z.object({ mobile: MOBILE }).parse(raw);
  const who = await staffOf(db, mobile);
  const recent = (await db.execute<{ n: number; last: string | null }>(sql`
    select count(*)::int as n, max(created_at)::text as last from portal_otps where app = 'sales' and mobile = ${mobile} and created_at > now() - interval '1 hour'`)).rows[0];
  if (N(recent.n) >= 5) throw conflict('Too many codes asked for. Please try again after an hour');
  if (recent.last && Date.now() - new Date(recent.last).getTime() < 30_000) throw conflict('Please wait 30 seconds before asking for another code');
  // a demo number (APP_DEMO_LOGINS, for testing): its fixed code, nothing sent
  const demo = demoCodeFor(mobile);
  const code = demo ?? String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await db.execute(sql`insert into portal_otps (app, mobile, code_hash, expires_at, ip) values ('sales', ${mobile}, ${hash(mobile, code)}, now() + interval '10 minutes', ${ip.slice(0, 60)})`);
  const went = demo ? 'whatsapp' : await send(who.mcId, mobile, code);
  return { sent: true, mobile, channel: went, maskedTo: '+91 ••••• ' + mobile.slice(-5), expiresInSec: 600,
    ...(process.env.PORTAL_OTP_DEV === '1' && process.env.NODE_ENV !== 'production' ? { devCode: code } : {}) };
}

/** check the code (5 tries, 10 minutes, used once): the user it signs in */
export async function verifyOtp(db: Tx, raw: unknown) {
  const b = z.object({ mobile: MOBILE, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }).parse(raw);
  const o = (await db.execute<Row>(sql`select id, code_hash, attempts, expires_at > now() as live from portal_otps
    where app = 'sales' and mobile = ${b.mobile} and used_at is null order by id desc limit 1`)).rows[0];
  if (!o || !o.live) throw unprocessable('The code has expired. Ask for a new one');
  if (N(o.attempts) >= 5) throw unprocessable('Too many wrong tries. Ask for a new code');
  if (o.code_hash !== hash(b.mobile, b.code)) {
    await db.execute(sql`update portal_otps set attempts = attempts + 1 where id = ${Number(o.id)}`);
    throw unprocessable(`Wrong code. ${4 - N(o.attempts)} tries left`);
  }
  await db.execute(sql`update portal_otps set used_at = now() where id = ${Number(o.id)}`);
  const who = await staffOf(db, b.mobile);
  await db.execute(sql`update users set last_login_at = now() where id = ${who.userId}`);
  return who;
}

/** may this user still use the Sales app (a refresh): active; the current role */
export async function stillStaff(db: Tx, userId: number) {
  const u = (await db.execute<Row>(sql`select role, is_active from users where id = ${userId}`)).rows[0];
  if (!u || !u.is_active) throw unauthorized('Your user is no longer active. Please ask the office.');
  return S(u.role);
}
