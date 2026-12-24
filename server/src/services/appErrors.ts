/**
 * App errors: what goes wrong in the Customer and Sales apps on a phone (a crash, a screen that failed to draw), sent
 * by the app itself and kept here for the office (ERP › Tools › App errors). The same error on the same day is one row
 * with a count, so a crash loop does not flood the table; a phone can send at most 30 reports a minute.
 */
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { AppError } from '../lib/errors.js';
import { requireRole, type Ctx } from './context.js';

type Row = Record<string, unknown>;
const T = (n: number) => z.string().trim().max(n).nullable().optional();
const In = z.object({
  app: z.enum(['customer', 'sales']),
  version: T(40), platform: T(20), device: T(120), screen: T(200),
  message: z.string().trim().min(1).max(2000),
  stack: T(8000),
  fatal: z.boolean().optional()
});
const hits = new Map<string, { n: number; at: number }>();

/** take a report from an app; `who` is the signed-in party's mobile or staff user, read from its token */
export async function report(db: Tx, raw: unknown, ip: string, who: string | null) {
  const h = hits.get(ip) ?? { n: 0, at: Date.now() };
  if (Date.now() - h.at > 60_000) { h.n = 0; h.at = Date.now(); }
  if (++h.n > 30) throw new AppError(429, 'TOO_MANY', 'Too many reports');
  hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  const b = In.parse(raw);
  // the same error: same app, message and first lines of the stack (numbers taken out, they change between builds)
  const head = (b.stack ?? '').split('\n').slice(0, 4).join('\n').replace(/:\d+:\d+/g, '');
  const sig = createHash('sha1').update([b.app, b.message.replace(/\d+/g, '#'), head].join('|')).digest('hex');
  await db.execute(sql`
    insert into app_errors (app, version, platform, device, screen, message, stack, fatal, who, ip, sig)
    values (${b.app}, ${b.version ?? null}, ${b.platform ?? null}, ${b.device ?? null}, ${b.screen ?? null}, ${b.message}, ${b.stack ?? null}, ${!!b.fatal}, ${who}, ${ip}, ${sig})
    on conflict (sig, ((at at time zone 'Asia/Kolkata')::date)) do update set times = app_errors.times + 1, last_at = now(),
      version = excluded.version, screen = coalesce(excluded.screen, app_errors.screen), who = coalesce(excluded.who, app_errors.who)`);
  return { ok: true };
}

/** the ERP's list: newest first, optionally of one app, with how often each happened */
export async function list(ctx: Ctx, q: { app?: string; days?: string }) {
  requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'see app errors');
  const days = Math.min(Math.max(Number(q.days) || 7, 1), 90);
  const rows = (await ctx.db.execute<Row>(sql`
    select id, at, last_at as "lastAt", app, version, platform, device, screen, message, stack, fatal, who, times
    from app_errors where last_at > now() - (${days}::int * interval '1 day') ${q.app === 'customer' || q.app === 'sales' ? sql`and app = ${q.app}` : sql``}
    order by last_at desc limit 500`)).rows;
  return { days, rows, total: rows.reduce((s, r) => s + Number(r.times), 0) };
}
