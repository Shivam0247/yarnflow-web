/** Production / dev entry point. In production it also serves the built web app. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { config } from './config.js';
import { createDb } from './db/index.js';
import { sql } from 'drizzle-orm';
import * as admin from './services/admin.js';
import { pdfMaker, startCloudSender } from './services/waCloud.js';
import { setPdfMaker } from './lib/pdf.js';
import { startEmailSender } from './services/email.js';

const { db } = createDb();
const app = await buildApp({ db, logger: true });

// serve web/dist when it exists (single-process deployment)
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (fs.existsSync(path.join(webDist, 'index.html'))) {
  const index = fs.readFileSync(path.join(webDist, 'index.html'));
  const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json' };
  app.get('/*', async (req, reply) => {
    const file = path.join(webDist, decodeURIComponent(req.url.split('?')[0]));
    if (file.startsWith(webDist) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      // built files carry a content hash in their name: the browser keeps them for a year and never asks again
      if (req.url.startsWith('/assets/')) reply.header('cache-control', 'public, max-age=31536000, immutable');
      return reply.type(types[path.extname(file)] ?? 'application/octet-stream').send(fs.readFileSync(file));
    }
    // the page itself is always checked, so a new version is picked up at once
    reply.header('cache-control', 'no-cache');
    return reply.type('text/html').send(index);
  });
}

await app.listen({ port: config.port, host: config.host });
// every company has its General Sale / Purchase Return book
await (await import('./services/setup.js')).ensureGeneralReturnBooks(db).catch((e) => app.log.error(e));

// today's dashboard is worked out ahead (the five companies with the most entries, then whoever opened theirs lately),
// so the dashboard shows at once after logging in instead of being worked out while the user waits
if (process.env.WARM !== 'off') {
  const { warmDashboards } = await import('./services/reports.js');
  const { periodOf } = await import('./services/context.js');
  const seedOf = async () => (await db.execute<{ companyId: number; fyId: number; mcId: number; start: string }>(sql`
    select c.id as "companyId", f.id as "fyId", coalesce(c.master_company_id, c.id) as "mcId", f.start_date as start
    from companies c join financial_years f on f.company_id = c.id and current_date between f.start_date and f.end_date
    order by (select count(*) from vouchers v where v.company_id = c.id and v.fy_id = f.id) desc limit 5`)).rows
    .map((r) => ({ userId: 0, role: 'ADMIN' as const, companyId: r.companyId, fyId: r.fyId, mcId: r.mcId, period: periodOf(String(r.start)) }));
  let busy = false;
  // the stock screens' first view (same queries as the screens send), for the two companies with the most entries
  const warmStock = async (seed: Awaited<ReturnType<typeof seedOf>>) => {
    const trading = await import('./services/trading.js');
    for (const c of seed.slice(0, 2)) {
      const ctx = { ...c, db } as never;
      for (const f of [{ mode: 'pending' }, { mode: 'open', companies: String(c.companyId), all: '1' }]) await trading.purchaseStock(ctx, f as never).catch(() => null);
      await trading.soldUnsold(ctx, {} as never).catch(() => null);
    }
  };
  const round = async (seed: boolean) => {
    if (busy) return; busy = true;
    try { const s0 = seed ? await seedOf() : []; await warmDashboards(db, s0); if (seed) await warmStock(s0); } catch (e) { app.log.warn(e); } finally { busy = false; }
  };
  setTimeout(() => void round(true), 3_000);
  setInterval(() => void round(false), 5 * 60_000).unref();
}

// Customer app notices (a bill, its dispatch, a payment, a due date): looked for every minute, each told once
if (process.env.PUSH_SENDER !== 'off' && process.env.CUSTOMER_NOTICES !== 'off') {
  const { customerNotices } = await import('./services/push.js');
  let noticing = false;
  setInterval(() => {
    if (noticing) return; noticing = true;
    customerNotices(db).catch((e) => app.log.warn(e)).finally(() => { noticing = false; });
  }, 60_000).unref();
}

// Sales app morning summary at 9 AM IST, once a day
if (process.env.PUSH_SENDER !== 'off' && process.env.SALES_SUMMARY !== 'off') {
  const { salesMorning } = await import('./services/salesNotices.js');
  let summing = false;
  setInterval(() => {
    if (summing) return; summing = true;
    salesMorning(db).catch((e) => app.log.warn(e)).finally(() => { summing = false; });
  }, 60_000).unref();
}

// official WhatsApp API sender: runs inside the server, sends queued messages every 5 seconds (only for companies set to "cloud")
const webUrl = process.env.WEB_URL || `http://127.0.0.1:${config.port}`;
const sessionFor = async (companyId: number) => {
  const u = (await db.execute<{ id: number; role: string }>(sql`select id, role from users where role = 'ADMIN' and is_active order by id limit 1`)).rows[0];
  const user = await admin.profile(db, u.id);
  const co = (user as { companies: { id: number; financialYears: { id: number }[] }[] }).companies.find((c) => c.id === companyId) ?? (user as { companies: { id: number; financialYears: { id: number }[] }[] }).companies[0];
  return { token: app.jwt.sign({ sub: u.id, role: u.role as never }), user, companyId: co.id, fyId: co.financialYears[0]?.id };
};
const makePdf = pdfMaker(webUrl, sessionFor);
setPdfMaker(makePdf);
if (process.env.WA_SENDER !== 'off') startCloudSender(db, makePdf, (m) => app.log.warn(m));
// email sender: same documents, through the company's mail server (only when email is switched on)
if (process.env.EMAIL_SENDER !== 'off') startEmailSender(db, makePdf, (m) => app.log.warn(m));
