/**
 * Sales app · today's rates from the phone: the customers see rates only once the day's list is published, so an
 * admin (or accountant) can prepare and publish it from the Sales app — starting from the last list or from the
 * rates of the latest saudas, changing what moved, choosing until when it holds — exactly as the ERP's Daily Rate
 * List does (same list, same checks; the customers hear that the rates are out).
 */
import { z } from 'zod';
import { requireRole, type Ctx, type Role } from './context.js';
import * as dr from './dailyRates.js';

const PUBLISHERS: Role[] = ['ADMIN', 'ACCOUNTANT'];
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** today's list as the phone shows it: the rated lines, the last published list, whether this user may publish */
export async function draft(ctx: Ctx) {
  const l = await dr.getList(ctx, { date: today() });
  const live = await dr.published(ctx.db, ctx.mcId);
  return {
    date: l.date, status: l.status, publishedAt: l.publishedAt, validTill: l.validTill, prevDate: l.prevDate,
    // each rate is VND (1 day); Dhara (15 days) = rate + dharaExtra
    dharaExtra: l.dharaExtra, terms: l.terms,
    // what the apps show now: the list and whether it still holds
    live: { date: live.date, open: live.open, validTill: live.validTill, count: live.rows.length },
    canPublish: PUBLISHERS.includes(ctx.role),
    rows: l.rows.filter((r) => r.rate !== null).map((r) => ({ key: r.key, itemId: r.itemId, itemName: r.itemName, brandId: r.brandId, brandName: r.brandName,
      grade: r.grade, rate: r.rate, prevRate: r.prevRate, change: r.change, remark: r.remark })),
    unrated: l.rows.filter((r) => r.rate === null).length
  };
}

/** start today's list: from the last list (its rates kept) or from the latest saudas (last 30 days) */
export async function prepare(ctx: Ctx, raw: unknown) {
  requireRole(ctx, PUBLISHERS, 'publish the rates');
  const b = z.object({ from: z.enum(['last', 'saudas']) }).parse(raw);
  // the last list's rates first (when it is asked for and there is one); every other yarn sold in the last year from
  // its latest sauda, so no yarn is left off today's list
  if (b.from === 'last' && (await dr.prevDate(ctx.db, ctx.mcId, today()))) await dr.copy(ctx, { to: today() });
  await dr.fillFromSaudas(ctx, today());
  return draft(ctx);
}

/** change rates of today's list (a line without a rate is taken off it) */
export async function change(ctx: Ctx, raw: unknown) {
  requireRole(ctx, PUBLISHERS, 'change the rates');
  const b = z.object({ rows: z.array(z.object({ itemId: z.number().int().positive(), brandId: z.number().int().positive().nullable().optional(),
    grade: z.string().max(40).nullable().optional(), rate: z.number().min(0).max(100000).nullable() })).min(1).max(5000) }).parse(raw);
  await dr.save(ctx, { date: today(), rows: b.rows });
  return draft(ctx);
}

/** publish today's list: the apps show it at once; until a time today, or until the next list */
export async function publish(ctx: Ctx, raw: unknown) {
  requireRole(ctx, PUBLISHERS, 'publish the rates');
  const b = z.object({ validTill: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(), notify: z.boolean().default(true),
    dharaExtra: z.number().min(0).max(20).optional() }).parse(raw);
  const r = await dr.publish(ctx, { date: today(), validTill: b.validTill, notify: b.notify, dharaExtra: b.dharaExtra });
  return { ...r, ...(await draft(ctx)) };
}
