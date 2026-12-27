/**
 * Publish today's rate list from the server, for each group of companies that sells: the same steps the office takes
 * in Daily Rate List / the Sales app's Today's rates, without signing in.
 *   1. today's list keeps any rate already on it;
 *   2. the last list's rates are added, then every other yarn / grade / brand sold in the last year at the rate of its
 *      latest approved sauda (newest first: 30 days, then 90, then 365), so no yarn is left off;
 *   3. it is published until the next list (no "valid till"), as the office's admin, without notifying customers.
 * The list holds VND rates (a Dhara sauda counts at its rate less the Dhara difference); Dhara = rate + that difference
 * (the last list's, else ₹1).
 * Run again any time: a list already complete is left as it is. Run on the server:
 *   docker compose exec -T app sh -c "cd server && npx tsx src/db/publish-rates.ts"
 */
import { sql } from 'drizzle-orm';
import { createDb } from './index.js';
import * as dr from '../services/dailyRates.js';
import { periodOf, type Ctx } from '../services/context.js';

const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const { db, pool } = createDb();
type Row = Record<string, unknown>;
let failed = false;

try {
  const admin = (await db.execute<Row>(sql`select id from users where is_active and role = 'ADMIN' order by id limit 1`)).rows[0];
  if (!admin) throw new Error('No active admin user');
  // the groups that have saudas (a main company and its branches share one rate list, kept on the main company)
  const groups = (await db.execute<Row>(sql`
    select coalesce(c.master_company_id, c.id) as mc, max(m.name) as name from vouchers v join companies c on c.id = v.company_id
      join companies m on m.id = coalesce(c.master_company_id, c.id)
    where v.type = 'SALES_ORDER' group by 1 order by 1`)).rows;
  if (!groups.length) console.log('No company has saudas: nothing to publish.');
  for (const g of groups) {
    const mcId = Number(g.mc);
    const fy = (await db.execute<Row>(sql`select id, start_date::text as s from financial_years where company_id = ${mcId}
      order by (start_date <= ${today} and end_date >= ${today}) desc, start_date desc limit 1`)).rows[0];
    const ctx: Ctx = { db, userId: Number(admin.id), role: 'ADMIN', companyId: mcId, fyId: Number(fy?.id ?? 0), mcId, period: periodOf(String(fy?.s ?? today)) };
    // today's list: its own rates kept; the last list's rates added; then every other yarn sold in the last year at its
    // latest sauda's rate, so no yarn is missing. Published again when anything was added.
    const before = await dr.getList(ctx, { date: today });
    const had = before.rows.filter((r) => r.rate !== null).length;
    const copied = before.prevDate ? (await dr.copy(ctx, { to: today })).copied : 0;
    const filled = (await dr.fillFromSaudas(ctx, today)).filled;
    if (before.status === 'PUBLISHED' && !copied && !filled) { console.log(`✓ ${g.name}: today's list is already published with every yarn (${had} rates)`); continue; }
    const how = [had ? `${had} already on today's list` : '', copied ? `${copied} from the list of ${before.prevDate}` : '', filled ? `${filled} from the latest saudas` : ''].filter(Boolean).join(', ');
    const r = await dr.publish(ctx, { date: today, validTill: null, notify: false }).catch((e: Error) => ({ error: e.message }));
    if ('error' in r) { failed = true; console.log(`✗ ${g.name}: ${r.error}`); }
    else console.log(`✓ ${g.name}: ${r.rates} rates published for ${today} (${how})`);
  }
} catch (e) {
  failed = true;
  console.error('✗', (e as Error).message);
} finally {
  await pool.end();
}
process.exit(failed ? 1 : 0);
