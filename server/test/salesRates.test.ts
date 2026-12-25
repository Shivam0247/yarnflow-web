/** Sales app: today's rates prepared and published from the phone; the Customer app shows them at once. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, getApp, login, makeUser, makeWorld, type World } from './helpers.js';

let w: World;
const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
beforeAll(async () => { process.env.PORTAL_OTP_DEV = '1'; process.env.PUSH_SENDER = 'off'; w = await makeWorld('PhoneRates'); });
afterAll(async () => (await getApp()).close());

describe('today’s rates from the Sales app', () => {
  it('prepares from the saudas, changes a rate, publishes; customers see it; a sales person may not', async () => {
    const { app, db } = await getApp();
    // a sauda of this group with a rate (the list is filled from it), no list for today yet
    const so = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: today, partyId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, grade: 'A+', qty: 100, rate: 171 }] }));
    await db.execute(sql`update vouchers set status = 'OPEN' where id = ${so.id}`);
    await db.execute(sql`delete from daily_rates where company_id = ${w.company.id} and date = ${today}`);
    await db.execute(sql`delete from daily_rate_lists where company_id = ${w.company.id} and date = ${today}`);
    const admin = w.api;
    const d0 = await admin.ok(admin.get('/sales-app/rates/today'));
    expect(d0).toMatchObject({ status: 'EMPTY', canPublish: true });
    const d1 = await admin.ok(admin.post('/sales-app/rates/today/prepare', { from: 'saudas' }));
    const line = d1.rows.find((r: any) => r.itemId === w.item.id && r.grade === 'A+');
    expect(line.rate).toBe(171);
    const d2 = await admin.ok(admin.put('/sales-app/rates/today', { rows: [{ itemId: w.item.id, brandId: line.brandId, grade: 'A+', rate: 174.5 }] }));
    expect(d2.rows.find((r: any) => r.key === line.key).rate).toBe(174.5);
    const pub = await admin.ok(admin.post('/sales-app/rates/today/publish', { validTill: null, notify: false }));
    expect(pub).toMatchObject({ status: 'PUBLISHED', live: { date: today, open: true } });
    // the Customer app shows it
    const anon = new Client(app);
    const mob = '97' + String(Date.now()).slice(-8);
    await db.execute(sql`update accounts set mobile = ${mob} where id = ${w.customer.id}`);
    await db.execute(sql`delete from portal_otps where mobile = ${mob}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: mob }))).devCode;
    const c = new Client(app, (await anon.ok(anon.post('/portal/verify', { mobile: mob, code }))).token);
    const rates = await c.ok(c.get('/portal/rates?accountId=' + w.customer.id));
    expect(rates.rows.find((r: any) => r.itemId === w.item.id && r.grade === 'A+').rate).toBe(174.5);
    expect(rates.rows[0].minRate).toBeUndefined();
    // a sales person sees the list but cannot publish
    const u = await makeUser(db, 'SALES', [w.company.id]);
    const sp = await login(app, u.email, u.password, w.company.id);
    expect((await sp.ok(sp.get('/sales-app/rates/today'))).canPublish).toBe(false);
    expect((await sp.post('/sales-app/rates/today/publish', { validTill: null })).status).toBe(403);
  });
});
