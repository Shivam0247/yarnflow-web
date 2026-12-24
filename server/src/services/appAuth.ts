/**
 * Signing in on the phone apps, as professional apps do: once signed in, the phone stays signed in.
 *
 *  - access token: a JWT that lives 15 minutes, sent with every request (carries the session id `sid`);
 *  - refresh token: 48 random bytes, kept in the phone's secure store, traded for a new pair when the access token
 *    runs out. It lives 90 days from its last use, so an app opened at least once in 90 days never asks again.
 *
 * Only a SHA-256 of a refresh token is stored. Every refresh retires the token used and gives a new one (rotation,
 * same family). A retired token presented again means it was copied: the whole family is ended and the phone signs
 * in again — except within a few seconds of its rotation, which is the same phone retrying after a lost answer.
 * Signing out ends the session on the server; a disabled user, or a customer whose number was taken off or
 * blocked, cannot refresh.
 */
import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { unauthorized } from '../lib/errors.js';

type Row = Record<string, unknown>;
export const ACCESS_TTL_SEC = 15 * 60;
export const REFRESH_DAYS = 90;
/** a retired token used again this soon after its rotation is the same phone retrying, not a copy */
const RETRY_GRACE_SEC = 30;

export type AppKind = 'customer' | 'sales';
export type Who = { app: 'sales'; userId: number; role: string } | { app: 'customer'; mobile: string };
/** signs an access token (the server's JWT signer) */
export type Payload = { sub: number; role: 'ADMIN' | 'ACCOUNTANT' | 'SALES' | 'PURCHASE' | 'VIEWER'; kind?: 'customer'; mobile?: string; app?: 'sales'; sid: number };
export type Signer = (payload: Payload, opts: { expiresIn: number }) => string;

const hashOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(48).toString('base64url');

function accessFor(sign: Signer, who: Who, sid: number) {
  const payload: Payload = who.app === 'sales' ? { sub: who.userId, role: who.role as Payload['role'], app: 'sales', sid } : { sub: 0, role: 'VIEWER', kind: 'customer', mobile: who.mobile, sid };
  return sign(payload, { expiresIn: ACCESS_TTL_SEC });
}

async function insert(db: Tx, who: Who, family: string, device: string | null) {
  const token = newToken();
  const r = (await db.execute<Row>(sql`insert into app_sessions (app, user_id, mobile, family, token_hash, expires_at, device)
    values (${who.app}, ${who.app === 'sales' ? who.userId : null}, ${who.app === 'customer' ? who.mobile : null}, ${family}::uuid, ${hashOf(token)},
      now() + make_interval(days => ${REFRESH_DAYS}), ${device}) returning id`)).rows[0];
  return { id: Number(r.id), token };
}

/** a new sign-in (after the code was checked): the pair the phone keeps */
export async function start(db: Tx, sign: Signer, who: Who, device?: string | null) {
  const s = await insert(db, who, crypto.randomUUID(), device?.slice(0, 120) ?? null);
  return { token: accessFor(sign, who, s.id), refreshToken: s.token, expiresIn: ACCESS_TTL_SEC };
}

/**
 * Trade a refresh token for a new pair. `check` confirms the person may still use the app (active user; a number
 * still registered and not blocked) and gives the current role; it throws to refuse.
 */
export async function refresh(db: Tx, sign: Signer, raw: unknown, check: (who: Who) => Promise<Who>) {
  const { refreshToken } = z.object({ refreshToken: z.string().min(20).max(200) }).parse(raw);
  const s = (await db.execute<Row>(sql`select id, app, user_id, mobile, family::text as family, device, revoked_at is not null as revoked, revoke_reason,
      expires_at > now() as live, rotated_at is not null and rotated_at > now() - make_interval(secs => ${RETRY_GRACE_SEC}) as "justRotated"
    from app_sessions where token_hash = ${hashOf(refreshToken)}`)).rows[0];
  if (!s) throw unauthorized('Please sign in again');
  if (s.revoked) {
    if (s.revoke_reason === 'rotated' && s.justRotated) {
      // the same phone again (its answer was lost): the token it was given instead is retired (never usable, not
      // a sign of copying either), and a fresh one goes back
      await db.execute(sql`update app_sessions set revoked_at = now(), revoke_reason = 'superseded'
        where family = ${S(s.family)}::uuid and revoked_at is null`);
    } else {
      if (s.revoke_reason === 'rotated') await endFamily(db, S(s.family), 'reused');
      throw unauthorized('Please sign in again');
    }
  }
  if (!s.live) throw unauthorized('Please sign in again');
  let who: Who = s.app === 'sales' ? { app: 'sales', userId: Number(s.user_id), role: '' } : { app: 'customer', mobile: S(s.mobile) };
  try { who = await check(who); } catch (e) { await endFamily(db, S(s.family), 'refused'); throw e; }
  const next = await insert(db, who, S(s.family), (s.device as string) ?? null);
  await db.execute(sql`update app_sessions set revoked_at = coalesce(revoked_at, now()), revoke_reason = coalesce(revoke_reason, 'rotated'), rotated_at = now(),
    replaced_by = ${next.id}, last_used_at = now() where id = ${Number(s.id)}`);
  return { token: accessFor(sign, who, next.id), refreshToken: next.token, expiresIn: ACCESS_TTL_SEC };
}

const S = (v: unknown) => String(v ?? '');
async function endFamily(db: Tx, family: string, reason: string) {
  await db.execute(sql`update app_sessions set revoked_at = now(), revoke_reason = ${reason} where family = ${family}::uuid and revoked_at is null`);
}

/** signing out: the session of this access token (its whole family) ends */
export async function end(db: Tx, sid: unknown) {
  const id = Number(sid);
  if (!Number.isInteger(id) || id <= 0) return { ok: true };
  const f = (await db.execute<Row>(sql`select family::text as family from app_sessions where id = ${id}`)).rows[0];
  if (f) await endFamily(db, S(f.family), 'signed out');
  return { ok: true };
}

/** every session of a staff user (made inactive, or "sign out everywhere") */
export async function endUser(db: Tx, userId: number, reason: string) {
  await db.execute(sql`update app_sessions set revoked_at = now(), revoke_reason = ${reason} where user_id = ${userId} and revoked_at is null`);
}
