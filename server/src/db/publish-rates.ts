/**
 * Publish today's rate list from the server, for each group of companies that sells: the same steps the office takes
 * in Daily Rate List / the Sales app's Today's rates, without signing in.
 *   1. today's list keeps any rate already on it;
 *   2. otherwise it starts from the last list (its rates kept), or, when there is none, from the latest saudas
 *      (each yarn / grade / brand at the rate of its latest approved sauda: last 30 days, else 90, else 365);
 *   3. it is published until the next list (no "valid till"), as the office's admin, without notifying customers.
 * The list holds VND rates (a Dhara sauda counts at its rate less the Dhara difference); Dhara = rate + that difference
 * (the last list's, else ₹1).
 * A list already published today is left as it is. Run on the server:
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
    const list = await dr.getList(ctx, { date: today });
    if (list.status === 'PUBLISHED') { console.log(`✓ ${g.name}: today's list is already published (${list.rows.filter((r) => r.rate !== null).length} rates)`); continue; }
    let how = 'kept as it was';
    if (list.status === 'EMPTY') {
      const copied = await dr.copy(ctx, { to: today }).catch(() => null);
      if (copied?.copied) how = `from the list of ${copied.from}`;
      else {
        let f = await dr.fromOrders(ctx, { date: today, days: 30 });
        for (const days of [90, 365]) if (!f.filled) f = await dr.fromOrders(ctx, { date: today, days });
        how = `from the latest saudas (last ${f.days} days)`;
      }
    }
    const r = await dr.publish(ctx, { date: today, validTill: null, notify: false }).catch((e: Error) => ({ error: e.message }));
    if ('error' in r) { failed = true; console.log(`✗ ${g.name}: ${r.error}`); }
    else console.log(`✓ ${g.name}: ${r.rates} rates published for ${today}, ${how}`);
  }
} catch (e) {
  failed = true;
  console.error('✗', (e as Error).message);
} finally {
  await pool.end();
}
process.exit(failed ? 1 : 0);
