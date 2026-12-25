/**
 * Customer app + Sales app end to end, against the real server:
 * Daily Rate List → customer signs in with a WhatsApp code → sees today's rates → places an order with an offer
 * (APP ORDER series, waiting for approval, duplicate check, cancel while waiting) → the Sales app shows it with its
 * tags → approved → the customer sees it approved and can no longer cancel it. Plus: a customer never sees another
 * firm's data, staff and customer sign-ins never open each other's side, new-customer requests, sales targets.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, getApp, login, makeUser, makeWorld, type World } from './helpers.js';
import { createCompany } from '../src/services/setup.js';

let w: World;
let cust: Client;
const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const MOBILE = '98250' + String(Date.now()).slice(-5);

beforeAll(async () => {
  process.env.PORTAL_OTP_DEV = '1';
  process.env.PUSH_SENDER = 'off';
  w = await makeWorld('Apps');
  await w.db.execute(sql`update accounts set mobile = ${'+91 ' + MOBILE.slice(0, 5) + ' ' + MOBILE.slice(5)} where id = ${w.customer.id}`);
});
afterAll(async () => (await getApp()).close());

describe('Daily Rate List', () => {
  it('saves, rejects a floor above the rate, publishes', async () => {
    const bad = await w.api.put('/daily-rates', { date: today, rows: [{ itemId: w.item.id, rate: 150, minRate: 160 }] });
    expect(bad.status).toBe(422);
    const s = await w.api.ok(w.api.put('/daily-rates', { date: today, rows: [{ itemId: w.item.id, rate: 150, minRate: 145 }] }));
    expect(s.saved).toBe(1);
    const l = await w.api.ok(w.api.get('/daily-rates?date=' + today));
    expect(l.status).toBe('DRAFT');
    expect(l.rows.find((r: any) => r.itemId === w.item.id && !r.brandId).rate).toBe(150);
    const p = await w.api.ok(w.api.post('/daily-rates/publish', { date: today }));
    expect(p.rates).toBe(1);
    expect((await w.api.ok(w.api.get('/daily-rates?date=' + today))).status).toBe('PUBLISHED');
  });
});

describe('Rates from saudas, rate changes, valid till', () => {
  it('fills a list from the latest booked sauda of each yarn and grade', async () => {
    const o = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: today, partyId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item2.id, grade: 'a ', qty: 100, rate: 131.5 }] }));
    expect(o.status === 'OPEN' || o.status === 'PENDING_APPROVAL').toBe(true);
    if (o.status !== 'OPEN') await w.db.execute(sql`update vouchers set status = 'OPEN' where id = ${o.id}`);
    const next = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
    const f = await w.api.ok(w.api.post('/daily-rates/from-orders', { date: next, days: 30 }));
    expect(f.filled).toBeGreaterThan(0);
    const l = await w.api.ok(w.api.get('/daily-rates?date=' + next));
    const r = l.rows.find((x: any) => x.itemId === w.item2.id && x.grade === 'A');
    expect(r.rate).toBe(131.5);
    expect(r.remark).toContain(o.number);
    // kept on a second fill; replaced only when asked
    await w.api.ok(w.api.put('/daily-rates', { date: next, rows: [{ itemId: w.item2.id, grade: 'A', rate: 133 }] }));
    await w.api.ok(w.api.post('/daily-rates/from-orders', { date: next, days: 30 }));
    expect((await w.api.ok(w.api.get('/daily-rates?date=' + next))).rows.find((x: any) => x.itemId === w.item2.id && x.grade === 'A').rate).toBe(133);
    await w.api.ok(w.api.post('/daily-rates/from-orders', { date: next, days: 30, overwrite: true }));
    expect((await w.api.ok(w.api.get('/daily-rates?date=' + next))).rows.find((x: any) => x.itemId === w.item2.id && x.grade === 'A').rate).toBe(131.5);
    await w.db.execute(sql`delete from daily_rates where date = ${next}`);
    await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${o.id}`);
  });
});

describe('Customer app notices', () => {
  it('tells a firm with the app of its bill, the dispatch, a payment — each once, nothing from before', async () => {
    const { customerNotices } = await import('../src/services/push.js');
    const mob = MOBILE;
    await w.db.execute(sql`insert into push_tokens (token, app, mobile) values (${'ExponentPushToken[test-' + mob + ']'}, 'customer', ${mob}) on conflict do nothing`);
    await w.db.execute(sql`insert into app_notice_state (id, since) values (1, now() - interval '1 second') on conflict (id) do update set since = now() - interval '1 second'`);
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 50, rate: 150 }] }));
    const told = async () => (await w.db.execute<{ kind: string }>(sql`select kind from app_notices where voucher_id = ${sb.id} order by kind`)).rows.map((r) => r.kind);
    await customerNotices(w.db as never);
    expect(await told()).toEqual(['bill']);
    await customerNotices(w.db as never);
    expect(await told()).toEqual(['bill']); // told once
    await w.db.execute(sql`update vouchers set ewb_no = '611122223333', vehicle_no = 'GJ05AB1234' where id = ${sb.id}`);
    await customerNotices(w.db as never);
    expect(await told()).toEqual(['bill', 'dispatch']);
    const rc = await w.api.ok(w.api.post('/vouchers/receipts', { date: today, partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'NEFT', instrumentNo: 'UTR' + Date.now(), amount: 500, allocations: [] }));
    await customerNotices(w.db as never);
    expect((await w.db.execute(sql`select 1 from app_notices where voucher_id = ${rc.id} and kind = 'payment'`)).rows.length).toBe(1);
    // a bill of another firm is told only if one of its numbers (or its group's) has the app
    const other = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: w.outCustomer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 150 }] }));
    await customerNotices(w.db as never);
    const ot = (await w.db.execute(sql`select 1 from app_notices where voucher_id = ${other.id}`)).rows.length;
    const shared = (await w.db.execute<{ n: number }>(sql`select count(*)::int n from push_tokens pt join accounts a on a.id = ${w.outCustomer.id} where firm_mobiles(a.mobile, a.phone, a.extra) @> array[pt.mobile]::text[]`)).rows[0].n;
    expect(ot).toBe(shared ? 1 : 0);
    await w.db.execute(sql`delete from push_tokens where mobile = ${mob}`);
  });
});

describe('App errors', () => {
  it('keeps what a phone reports, one row a day per error with a count, and shows it to the office', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    const msg = 'Cannot read properties of undefined (reading ' + Date.now() + ')';
    const body = { app: 'customer', version: '1.0.0', platform: 'android 14', screen: '/customer/home', message: msg, stack: 'TypeError: x\n  at Home (home.js:10:5)', fatal: true };
    await anon.ok(anon.post('/app-errors', body));
    await anon.ok(anon.post('/app-errors', { ...body, stack: 'TypeError: x\n  at Home (home.js:11:7)' }));
    const l = await w.api.ok(w.api.get('/app-errors?days=1'));
    const r = l.rows.filter((x: any) => x.message.startsWith('Cannot read properties of undefined (reading '));
    expect(r.length).toBe(1);
    expect(r[0]).toMatchObject({ app: 'customer', times: 2, fatal: true, screen: '/customer/home' });
    expect((await anon.post('/app-errors', { app: 'other', message: 'x' })).status).toBe(422);
    expect((await anon.get('/app-errors')).status).toBe(401);
  });
});

describe('Customer app sign-in', () => {
  it('refuses a mobile that is not on any party', async () => {
    expect((await w.api.req('POST', '/portal/otp', { mobile: '9000000001' }, { authorization: '' })).status).toBe(404);
  });
  it('shows the firm of a registered number on the login screen', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    const f = await anon.ok(anon.post('/portal/lookup', { mobile: MOBILE }));
    expect(f.name).toBe('Surat Weavers');
    expect(f.gstin).toBe('24AABCK1234F1Z5');
    expect((await anon.post('/portal/lookup', { mobile: '9000000002' })).status).toBe(404);
  });
  it('sends a code on WhatsApp, refuses a wrong one, signs in with the right one', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    // "Send OTP" (SMS) with no SMS provider set up: sent on WhatsApp, and the answer says so
    const r = await anon.ok(anon.post('/portal/otp', { mobile: MOBILE, channel: 'sms' }));
    expect(r.devCode).toMatch(/^\d{6}$/);
    expect(r.channel).toBe('whatsapp');
    // queued for the desktop WhatsApp sender, and shown hidden in the ERP's message list
    const m = (await w.db.execute<any>(sql`select body from whatsapp_messages where form_type = 'PORTAL_OTP' and mobile = ${'91' + MOBILE} order by id desc limit 1`)).rows[0];
    expect(m.body).toContain(r.devCode);
    expect((await anon.post('/portal/otp', { mobile: MOBILE })).status).toBe(409); // 30 seconds between codes
    const wrong = await anon.post('/portal/verify', { mobile: MOBILE, code: r.devCode === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(422);
    const ok = await anon.ok(anon.post('/portal/verify', { mobile: MOBILE, code: r.devCode }));
    expect(ok.accounts.map((a: any) => a.id)).toEqual([w.customer.id]);
    cust = new Client(app, ok.token);
    // the code works once
    expect((await anon.post('/portal/verify', { mobile: MOBILE, code: r.devCode })).status).toBe(422);
  });
  it('keeps the two sides apart', async () => {
    expect((await cust.req('GET', '/approvals', undefined, { 'x-company-id': String(w.company.id) })).status).toBe(401);
    expect((await w.api.get('/portal/home')).status).toBe(401);
  });
});

describe('Customer app ordering', () => {
  let orderId = 0;
  it('shows today’s published rates', async () => {
    const r = await cust.ok(cust.get('/portal/rates'));
    expect(r.rows.find((x: any) => x.itemId === w.item.id).rate).toBe(150);
    // the floor price is for staff only
    expect(JSON.stringify(r)).not.toContain('minRate');
    expect((await w.api.ok(w.api.get('/sales-app/rates'))).rows[0].minRate).toBe(145);
  });
  it('prices an offer and says it needs approval', async () => {
    const qt = await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, qty: 500, rate: 140 }] }));
    expect(qt.lines[0].listRate).toBe(150);
    expect(qt.lines[0].offer).toBe(true);
    expect(qt.taxable).toBe(70000);
    expect(qt.reasons.join()).toMatch(/offer/i);
    expect(JSON.stringify(qt)).not.toMatch(/belowFloor|minRate/);
  });
  it('places it in the APP ORDER series, waiting for approval', async () => {
    const o = await cust.ok(cust.post('/portal/orders', { accountId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, qty: 500, rate: 140 }], remark: 'urgent' }));
    expect(o.number).toMatch(/^APP\d{5}/);
    expect(o.status).toBe('PENDING_APPROVAL');
    orderId = o.id;
    const d = await w.api.ok(w.api.get('/vouchers/sales-orders/' + o.id));
    expect(d.partyId).toBe(w.customer.id);
    expect(d.lines[0].rate).toBe(140);
  });
  it('asks before placing the same order twice, and the customer can cancel a waiting order', async () => {
    const body = { accountId: w.customer.id, lines: [{ itemId: w.item.id, qty: 500, rate: 140 }] };
    const dup = await cust.post('/portal/orders', body);
    expect(dup.status).toBe(409);
    expect(JSON.stringify(dup.body)).toContain('DUPLICATE');
    const again = await cust.ok(cust.post('/portal/orders', { ...body, confirmDuplicate: true }));
    const c = await cust.ok(cust.post(`/portal/orders/${again.id}/cancel`, { accountId: w.customer.id, reason: 'placed twice' }));
    expect(c.status).toBe('CANCELLED');
    expect((await cust.post(`/portal/orders/${again.id}/cancel`, { accountId: w.customer.id })).status).toBe(409);
  });
  it('lists a yarn under the brand of its rate line, and books it at that brand\'s rate', async () => {
    const br = await w.api.ok(w.api.post('/masters/brands', { name: 'Garden ' + String(Date.now()).slice(-5) }));
    await w.api.ok(w.api.put('/daily-rates', { date: today, rows: [{ itemId: w.item.id, brandId: br.id, grade: 'A+', rate: 161.25 }] }));
    await w.api.ok(w.api.post('/daily-rates/publish', { date: today, notify: false }));
    const cat = await cust.ok(cust.get('/portal/catalog?accountId=' + w.customer.id));
    const co = cat.companies.find((c: any) => c.name === br.name);
    expect(co.deniers[0]).toMatchObject({ itemId: w.item.id, brandId: br.id });
    expect(co.deniers[0].grades['A+'].rate).toBe(161.25);
    // the same yarn without that brand keeps its own rate
    expect(cat.companies.some((c: any) => c.name !== br.name && c.deniers.some((d: any) => d.itemId === w.item.id && d.brandId !== br.id))).toBe(true);
    const q = await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, brandId: br.id, grade: 'A+', qty: 100, seenRate: 161.25 }] }));
    expect(q.lines[0]).toMatchObject({ rate: 161.25, brandName: br.name });
    await w.api.ok(w.api.put('/daily-rates', { date: today, rows: [{ itemId: w.item.id, brandId: br.id, grade: 'A+', rate: null }] }));
  });
  it('refuses a sauda at a rate the customer did not see, and takes none after the list closes', async () => {
    const line = { itemId: w.item.id, qty: 500 };
    const vnd = { accountId: w.customer.id, creditDays: 1 };
    // the app shows ₹ 150; the customer saw ₹ 148 (an older list): nothing is booked, the new rate is told
    const ch = await cust.post('/portal/quote', { ...vnd, lines: [{ ...line, seenRate: 148 }] });
    expect(ch.status).toBe(409);
    expect(ch.body.error.code).toBe('RATE_CHANGED');
    expect(ch.body.error.details.changed[0]).toMatchObject({ itemId: w.item.id, was: 148, now: 150 });
    expect((await cust.post('/portal/orders', { ...vnd, lines: [{ ...line, seenRate: 148 }] })).status).toBe(409);
    expect((await cust.ok(cust.post('/portal/quote', { ...vnd, lines: [{ ...line, seenRate: 150 }] }))).lines[0].rate).toBe(150);
    // the list said "valid till" a time already past: no saudas until the next is published
    await w.api.ok(w.api.post('/daily-rates/publish', { date: today, validTill: '00:00', notify: false }));
    const cat = await cust.ok(cust.get('/portal/rates?accountId=' + w.customer.id));
    expect(cat.open).toBe(false);
    const cl = await cust.post('/portal/quote', { accountId: w.customer.id, lines: [line] });
    expect(cl.status).toBe(422);
    expect(cl.body.error.code).toBe('RATES_CLOSED');
    await w.api.ok(w.api.post('/daily-rates/publish', { date: today, validTill: null, notify: false }));
    expect((await cust.ok(cust.get('/portal/rates?accountId=' + w.customer.id))).open).toBe(true);
  });
  it('prices VND (1 day) at the list rate and Dhara (15 days) at the rate + the day\'s Dhara difference', async () => {
    const line = { itemId: w.item.id, qty: 100 };
    // VND: ₹ 150; Dhara: ₹ 151 (the usual ₹ 1), nothing to approve for the days
    const v = await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 1, lines: [line] }));
    expect(v).toMatchObject({ term: 'VND', creditDays: 1, dharaExtra: 1, terms: { vndDays: 1, dharaDays: 15 } });
    expect(v.lines[0].rate).toBe(150);
    const d = await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 15, lines: [{ ...line, seenRate: 151 }] }));
    expect(d).toMatchObject({ term: 'DHARA', creditDays: 15 });
    expect(d.lines[0]).toMatchObject({ rate: 151, listRate: 151, offer: false });
    expect(d.reasons.join()).not.toMatch(/days credit/);
    // more days than Dhara: the Dhara rate, and it waits for approval
    const long = await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 45, lines: [line] }));
    expect(long.lines[0].rate).toBe(151);
    expect(long.reasons.join()).toMatch(/45 days credit/);
    // the office makes it ₹ 1.50 with today's list: the apps and the sauda take it at once
    await w.api.ok(w.api.post('/daily-rates/publish', { date: today, dharaExtra: 1.5, notify: false }));
    expect((await cust.ok(cust.get('/portal/rates?accountId=' + w.customer.id))).dharaExtra).toBe(1.5);
    expect((await cust.ok(cust.get('/portal/catalog?accountId=' + w.customer.id))).dharaExtra).toBe(1.5);
    expect((await cust.ok(cust.post('/portal/quote', { accountId: w.customer.id, creditDays: 15, lines: [line] }))).lines[0].rate).toBe(151.5);
    // a Sales app sauda on Dhara too
    const b = await w.api.ok(w.api.post('/sales-app/book', { partyId: w.customer.id, creditDays: 15, lines: [{ itemId: w.item.id, qty: 50 }] }));
    const so = await w.api.ok(w.api.get('/vouchers/sales-orders/' + b.id));
    expect(so.lines[0].rate).toBe(151.5);
    expect(so.creditDays).toBe(15);
    // a list filled from saudas keeps VND rates: a Dhara sauda gives its rate less the difference
    const next = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
    await w.db.execute(sql`update vouchers set status = 'OPEN' where id = ${b.id}`);
    await w.api.ok(w.api.post('/daily-rates/from-orders', { date: next, days: 30, overwrite: true }));
    const nl = await w.api.ok(w.api.get('/daily-rates?date=' + next));
    expect(nl.dharaExtra).toBe(1.5);
    const r = nl.rows.find((x: any) => x.itemId === w.item.id && x.remark?.includes(b.number));
    expect(r.rate).toBe(150);
    expect(r.remark).toMatch(/Dhara/);
    await w.db.execute(sql`delete from daily_rates where company_id = ${w.company.id} and date = ${next}`);
    await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${b.id}`);
    await w.api.ok(w.api.post('/daily-rates/publish', { date: today, dharaExtra: 1, notify: false }));
  });
  it('shows in the Sales app with its tags; approving it tells the customer', async () => {
    const qu = await w.api.ok(w.api.get('/sales-app/queue'));
    const row = qu.find((x: any) => x.id === orderId);
    expect(row.fromApp).toBe(true);
    expect(row.offer).toBe(140);
    expect(row.tags.map((t: any) => t.kind)).toContain('offer');
    const home = await w.api.ok(w.api.get('/sales-app/home'));
    expect(home.approvals.count).toBeGreaterThanOrEqual(1);
    expect(home.approvals.offers).toBeGreaterThanOrEqual(1);
    const rv = await w.api.ok(w.api.get('/sales-app/orders/' + orderId));
    expect(rv.lines[0].listRate).toBe(150);
    expect(rv.party.id).toBe(w.customer.id);
    expect((await w.api.post(`/sales-app/orders/${orderId}/decide`, { action: 'reject' })).status).toBe(422); // a reason is needed
    expect((await w.api.ok(w.api.post(`/sales-app/orders/${orderId}/decide`, { action: 'approve' }))).status).toBe('OPEN');
    const mine = await cust.ok(cust.get('/portal/orders?accountId=' + w.customer.id));
    expect(mine.find((o: any) => o.id === orderId).statusLabel).toBe('Approved');
    expect((await cust.post(`/portal/orders/${orderId}/cancel`, { accountId: w.customer.id })).status).toBe(409);
  });
  it('never shows another firm’s orders or accounts', async () => {
    const other = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: today, partyId: w.outCustomer.id, lines: [{ itemId: w.item.id, qty: 10, rate: 150 }] }));
    expect((await cust.get(`/portal/orders/${other.id}?accountId=${w.customer.id}`)).status).toBe(404);
    expect((await cust.get(`/portal/home?accountId=${w.outCustomer.id}`)).status).toBe(403);
    expect((await cust.get(`/portal/bills/${other.id}/pdf?accountId=${w.customer.id}`)).status).toBe(404);
  });
  it('gives the home, outstanding and ledger', async () => {
    const h = await cust.ok(cust.get('/portal/home?accountId=' + w.customer.id));
    expect(h.account.id).toBe(w.customer.id);
    expect(h.rates.count).toBe(1);
    const inProgress = await cust.ok(cust.get('/portal/orders?status=PENDING&limit=200&accountId=' + w.customer.id));
    expect(h.pendingOrders).toBe(inProgress.length);
    await cust.ok(cust.get('/portal/outstanding?accountId=' + w.customer.id));
    const l = await cust.ok(cust.get('/portal/ledger?accountId=' + w.customer.id));
    expect(l.companyId).toBe(w.company.id);
  });
});

describe('Customer app screens', () => {
  const q = () => 'accountId=' + w.customer.id;
  it('follows an order through its dispatch schedule to the bill: dispatched, status, stock held once', async () => {
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const held = async () => { const d = (await w.api.ok(w.api.get('/sales-app/stock-report'))).deniers.find((x: any) => x.itemId === w.item.id); return (d?.reserved ?? 0) + (d?.pending ?? 0); };
    const before = await held();
    const o = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: today, partyId: w.customer.id, lines: [{ itemId: w.item.id, grade: 'A+', qty: 1000, rate: 150 }] }));
    const ol = (await w.api.ok(w.api.get('/vouchers/sales-orders/' + o.id))).lines[0];
    expect((await held()) - before).toBeCloseTo(1000, 0);
    // 600 kg scheduled from the order, 400 kg of it billed
    const ds = await w.api.ok(w.api.post('/vouchers/dispatch-schedules', { date: today, partyId: w.customer.id, lines: [{ itemId: w.item.id, grade: 'A+', qty: 600, rate: 150, sourceLineId: ol.id }] }));
    const dl = (await w.api.ok(w.api.get('/vouchers/dispatch-schedules/' + ds.id))).lines[0];
    expect((await held()) - before).toBeCloseTo(1000, 0); // the schedule's 600 is part of the order's 1000, not on top
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 400, rate: 150, sourceLineId: dl.id }] }));
    expect((await held()) - before).toBeCloseTo(600, 0); // 1000 ordered − 400 billed
    const row = (await cust.ok(cust.get('/portal/saudas?filter=all&' + q()))).rows.find((r: any) => r.id === o.id);
    expect(row.dispatched).toBeCloseTo(400, 1);
    expect(row.label).toBe('Part dispatched');
    const t = await cust.ok(cust.get(`/portal/saudas/${o.id}?` + q()));
    expect(t.dispatches.map((d: any) => d.billNo)).toContain(sb.number);
    expect(t.pending).toBeCloseTo(600, 1);
    const ord = (await cust.ok(cust.get('/portal/orders?' + q()))).find((r: any) => r.id === o.id);
    expect(ord.billed).toBeCloseTo(400, 1);
    // tidy: the bill and schedule go, the order is cancelled
    for (const [slug, id] of [['sale-bills', sb.id], ['dispatch-schedules', ds.id]] as const) await w.api.ok(w.api.del(`/vouchers/${slug}/${id}`));
    await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${o.id}`);
  });
  it('lists saudas by Active / Delivered / All with the design\'s labels, and tracks one', async () => {
    const all = await cust.ok(cust.get('/portal/saudas?filter=all&' + q()));
    expect(all.counts.all).toBeGreaterThan(0);
    expect(all.rows.length).toBe(all.counts.all);
    const labels = new Set(['Rate offered', 'Waiting approval', 'Not approved', 'Cancelled', 'Delivered', 'Part dispatched', 'Confirmed', 'New rate from sales']);
    for (const r of all.rows) expect(labels.has(r.label)).toBe(true);
    const t = await cust.ok(cust.get(`/portal/saudas/${all.rows[0].id}?` + q()));
    expect(t.pending).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(t.dispatches)).toBe(true);
  });
  it('shows the catalog without floors or stock figures to a customer', async () => {
    const c = await cust.ok(cust.get('/portal/catalog?' + q()));
    const txt = JSON.stringify(c);
    expect(c.companies.length).toBeGreaterThan(0);
    for (const co of c.companies) for (const d of co.deniers) for (const g of Object.values<any>(d.grades)) {
      expect(g.minRate ?? null).toBeNull();
      expect(g.reserved ?? 0).toBe(0);
      for (const l of g.lots) { expect(l.res ?? []).toEqual([]); expect(l.pend ?? []).toEqual([]); }
    }
    expect(txt).not.toContain('belowFloor');
  });
  it('gives the ledger with particulars, notes and the tax invoice of its own bills only', async () => {
    const l = await cust.ok(cust.get('/portal/ledger?' + q()));
    for (const e of l.entries) expect(typeof e.particulars).toBe('string');
    const n = await cust.ok(cust.get('/portal/notes?' + q()));
    expect(n.credit.count + n.debit.count).toBe(n.rows.length);
    expect((await cust.get('/portal/pay?' + q())).status).toBe(404);
    const other = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: today, partyId: w.outCustomer.id, lines: [{ itemId: w.item.id, qty: 5, rate: 150 }] }));
    expect((await cust.get(`/portal/invoice/${other.id}?` + q())).status).toBe(404);
  });
  it('keeps preferences, lists addresses and takes a document', async () => {
    const pr = await cust.ok(cust.put('/portal/prefs?' + q(), { alerts: false, savedYarns: [{ itemId: w.item.id, grade: null }] }));
    expect(pr.alerts).toBe(false);
    const prof = await cust.ok(cust.get('/portal/profile?' + q()));
    expect(prof.savedYarns).toBe(1);
    expect(prof.prefs.alerts).toBe(false);
    expect((await cust.put('/portal/prefs?' + q(), { language: 'Klingon' })).status).toBe(422);
    const a = await cust.ok(cust.get('/portal/addresses?' + q()));
    expect(a[0].own).toBe(true);
    const tiny = Buffer.from('%PDF-1.4 test document').toString('base64');
    expect((await cust.post('/portal/documents?' + q(), { kind: 'passport', fileName: 'x.pdf', contentType: 'application/pdf', data: tiny })).status).toBe(422);
    expect((await cust.post('/portal/documents?' + q(), { kind: 'pan', fileName: 'x.exe', contentType: 'application/x-msdownload', data: tiny })).status).toBe(422);
    await cust.ok(cust.post('/portal/documents?' + q(), { kind: 'pan', fileName: 'pan.pdf', contentType: 'application/pdf', data: tiny }));
    await cust.ok(cust.post('/portal/documents?' + q(), { kind: 'pan', fileName: 'pan2.pdf', contentType: 'application/pdf', data: tiny }));
    const d = await cust.ok(cust.get('/portal/documents?' + q()));
    expect(d.files.filter((f: any) => f.kind === 'pan').map((f: any) => f.fileName)).toEqual(['pan2.pdf']);
    expect(JSON.stringify(d)).not.toContain(tiny); // the file itself never comes back in the list
  });
  it('refuses the GSTIN check for a bad GSTIN and lists brokers by name', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    expect((await anon.post('/portal/gstin', { gstin: '24ABC' })).status).toBe(422);
    const b = await anon.ok(anon.get('/portal/brokers?companyId=' + w.company.id));
    expect(Array.isArray(b)).toBe(true);
    for (const x of b) expect(Object.keys(x).sort()).toEqual(['id', 'name']);
  });
});

describe('Sales app', () => {
  it('has no password sign-in (mobile and code only, see appAuth.test); a customer token cannot open it', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    expect((await anon.post('/sales-app/login', { email: w.admin.email, password: w.admin.password })).status).toBe(404);
    expect((await cust.req('GET', '/sales-app/home', undefined, { 'x-company-id': String(w.company.id) })).status).toBe(401);
  });
  it('books a sauda below the minimum rate: it waits for approval', async () => {
    const o = await w.api.ok(w.api.post('/sales-app/book', { partyId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, qty: 200, rate: 140 }] }));
    expect(o.status).toBe('PENDING_APPROVAL');
    const ok = await w.api.ok(w.api.post('/sales-app/book', { partyId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, qty: 200 }] }));
    expect(ok.status).not.toBe('PENDING_APPROVAL');
    const d = await w.api.ok(w.api.get('/vouchers/sales-orders/' + ok.id));
    expect(d.lines[0].rate).toBe(150); // today's rate when none is given
  });
  it('gives stock by item / brand / grade and a party in full', async () => {
    const st = await w.api.ok(w.api.get('/sales-app/stock'));
    expect(st.rows.length).toBeGreaterThan(0);
    expect(st.showCost).toBe(true);
    for (const r of st.rows) expect(r.free).toBeLessThanOrEqual(r.qty);
    const p = await w.api.ok(w.api.get('/sales-app/parties/' + w.customer.id));
    expect(p.name).toBe('Surat Weavers');
    expect(p.orders.length).toBeGreaterThan(0);
    expect((await w.api.get('/sales-app/parties/' + w.supplier.id)).status).toBe(404);
    const list = await w.api.ok(w.api.get('/sales-app/parties?q=surat'));
    expect(list.some((x: any) => x.id === w.customer.id)).toBe(true);
  });
});

describe('Sales app screens', () => {
  const q = () => 'accountId=' + w.customer.id;
  let id = 0;
  it('puts a customer\'s offer under Pending and Rate offers, and reviews it in full', async () => {
    await w.db.execute(sql`update vouchers set created_at = now() - interval '1 day' where party_id = ${w.customer.id} and type = 'SALES_ORDER'`);
    const o = await cust.ok(cust.post('/portal/orders?' + q(), { accountId: w.customer.id, creditDays: 1, lines: [{ itemId: w.item.id, qty: 300, rate: 141 }], remark: 'Agreed on call' }));
    id = o.id;
    const a = await w.api.ok(w.api.get('/sales-app/approvals'));
    const card = a.rows.find((r: any) => r.id === id);
    expect(card.offer).toBe(141);
    expect(card.listRate).toBe(150);
    expect(card.detail).toContain('300 kg');
    const offers = await w.api.ok(w.api.get('/sales-app/approvals?tab=offers'));
    expect(offers.rows.some((r: any) => r.id === id)).toBe(true);
    expect(a.counts.offers).toBe(offers.rows.length);
    const rv = await w.api.ok(w.api.get('/sales-app/review/' + id));
    expect(rv.label).toBe('Rate offered');
    expect(rv.note).toBe('Agreed on call');
    expect(rv.party.id).toBe(w.customer.id);
  });
  it('sends a counter rate: the order waits for the customer, who accepts it and it is approved at that rate', async () => {
    expect((await w.api.post(`/sales-app/review/${id}/decide`, { action: 'counter' })).status).toBe(422);
    expect((await w.api.post(`/sales-app/review/${id}/decide`, { action: 'counter', rate: 141 })).status).toBe(422); // their own rate: approve it
    const c = await w.api.ok(w.api.post(`/sales-app/review/${id}/decide`, { action: 'counter', rate: 145.5 }));
    expect(c.action).toBe('counter');
    expect((await w.api.ok(w.api.get('/sales-app/approvals'))).rows.some((r: any) => r.id === id)).toBe(false);
    const done = await w.api.ok(w.api.get('/sales-app/approvals?tab=done'));
    expect(done.rows.find((r: any) => r.id === id).decision.action).toBe('COUNTERED');
    const mine = await cust.ok(cust.get('/portal/saudas?filter=active&' + q()));
    const s = mine.rows.find((r: any) => r.id === id);
    expect(s.label).toBe('New rate from sales');
    expect(s.counter.rate).toBe(145.5);
    const r = await cust.ok(cust.post(`/portal/orders/${id}/counter?` + q(), { accept: true }));
    expect(r.status).toBe('OPEN');
    const d = await w.api.ok(w.api.get('/vouchers/sales-orders/' + id));
    expect(d.status).toBe('OPEN');
    expect(Number(d.lines[0].rate)).toBe(145.5);
    expect((await cust.post(`/portal/orders/${id}/counter?` + q(), { accept: true })).status).toBe(409);
  });
  it('a declined counter cancels the sauda', async () => {
    await w.db.execute(sql`update vouchers set created_at = now() - interval '1 day' where party_id = ${w.customer.id} and type = 'SALES_ORDER'`);
    const o = await cust.ok(cust.post('/portal/orders?' + q(), { accountId: w.customer.id, lines: [{ itemId: w.item.id, qty: 250, rate: 139 }] }));
    await w.api.ok(w.api.post(`/sales-app/review/${o.id}/decide`, { action: 'counter', rate: 150 }));
    expect((await cust.ok(cust.post(`/portal/orders/${o.id}/counter?` + q(), { accept: false }))).status).toBe('CANCELLED');
  });
  it('approves at the offer and says who and what is next', async () => {
    await w.db.execute(sql`update vouchers set created_at = now() - interval '1 day' where party_id = ${w.customer.id} and type = 'SALES_ORDER'`);
    const o = await cust.ok(cust.post('/portal/orders?' + q(), { accountId: w.customer.id, lines: [{ itemId: w.item.id, qty: 100, rate: 149 }] }));
    const r = await w.api.ok(w.api.post(`/sales-app/review/${o.id}/decide`, { action: 'approve' }));
    expect(r.status).toBe('OPEN');
    expect(r.by).toBeTruthy();
    expect(typeof r.left).toBe('number');
  });
  it('lists my customers, one in full, its saudas, ledger and bills', async () => {
    const c = await w.api.ok(w.api.get('/sales-app/customers'));
    const row = c.rows.find((r: any) => r.id === w.customer.id);
    expect(row).toBeTruthy();
    expect(['red', 'orange', 'green']).toContain(row.tag.tone);
    expect(c.counts.all).toBe(c.rows.length);
    const one = await w.api.ok(w.api.get('/sales-app/customers/' + w.customer.id));
    expect(one.aging.length).toBe(4);
    expect(one.year.saudas).toBeGreaterThan(0);
    expect((await w.api.get('/sales-app/customers/' + w.supplier.id)).status).toBe(404);
    const sa = await w.api.ok(w.api.get(`/sales-app/customers/${w.customer.id}/saudas`));
    expect(sa.some((x: any) => x.id === id && x.label === 'Confirmed')).toBe(true);
    const le = await w.api.ok(w.api.get(`/sales-app/customers/${w.customer.id}/ledger`));
    expect(typeof le.closing).toBe('number');
    const bi = await w.api.ok(w.api.get(`/sales-app/customers/${w.customer.id}/bills`));
    expect(bi.total).toBeCloseTo(bi.bills.reduce((s: number, b: any) => s + b.pending, 0), 1);
  });
  it('gives collections by tab and the stock report', async () => {
    for (const tab of ['overdue', 'week', 'promised']) {
      const c = await w.api.ok(w.api.get('/sales-app/collect?tab=' + tab));
      expect(c.tiles.overdue).toBeGreaterThanOrEqual(0);
    }
    const st = await w.api.ok(w.api.get('/sales-app/stock-report'));
    expect(st.summary.free).toBeLessThanOrEqual(st.summary.total);
    expect(st.summary.free).toBeCloseTo(st.deniers.reduce((s: number, d: any) => s + d.free, 0), 1);
    expect(st.companies.reduce((s: number, c: any) => s + c.deniers, 0)).toBe(st.deniers.length);
    for (const k of ['old', 'low', 'wait', 'out']) expect(Array.isArray(st.alerts[k])).toBe(true);
    for (const l of st.alerts.low) expect(l.free).toBeLessThan(st.lowKg);
  });
  it('sends a statement on WhatsApp to the party\'s number', async () => {
    const r = await w.api.ok(w.api.post(`/sales-app/customers/${w.customer.id}/remind`, { kind: 'statement' }));
    expect(r.ok).toBe(true);
    const m = (await w.db.execute<any>(sql`select caption from whatsapp_messages where form_type = 'OUTSTANDING' order by id desc limit 1`)).rows[0];
    expect(m.caption).toMatch(/^Statement - Surat Weavers/);
  });
});

describe('party groups: one owner, several firms', () => {
  const GMOB = '97' + String(Date.now()).slice(-8);
  let gid = 0;
  it('reads every way a number is typed', async () => {
    const r = (await w.db.execute<any>(sql`select mobiles_of('9851423 788') a, mobiles_of('+91-98250-47312 / 0261-2345678') b, mobiles_of('98250 47312 98790 11223') c, mobiles_of('0261 2345678') d`)).rows[0];
    expect(r.a).toEqual(['9851423788']);
    expect(r.b).toEqual(['9825047312']);
    expect(r.c).toEqual(['9825047312', '9879011223']);
    expect(r.d).toEqual([]);
  });
  it('the group\'s number signs in to all its firms, sees them together, and only those', async () => {
    const mc = (await w.db.execute<any>(sql`select company_id from accounts where id = ${w.customer.id}`)).rows[0].company_id;
    gid = (await w.db.execute<any>(sql`insert into persons (company_id, role, code, name, phone) values (${mc}, 'PARTY_GROUP', ${'G' + GMOB.slice(-5)}, 'Kanvi Group', ${GMOB.slice(0, 5) + ' ' + GMOB.slice(5) + ' / 0261 2233445'}) returning id`)).rows[0].id;
    await w.db.execute(sql`update accounts set party_group_id = ${gid} where id in (${w.customer.id}, ${w.outCustomer.id})`);
    const { app } = await getApp();
    const anon = new Client(app);
    const f = await anon.ok(anon.post('/portal/lookup', { mobile: GMOB }));
    expect(f).toMatchObject({ name: 'Kanvi Group', group: true, firms: 2 });
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: GMOB }))).devCode;
    const v = await anon.ok(anon.post('/portal/verify', { mobile: GMOB, code }));
    expect(v.accounts.map((a: any) => a.id).sort()).toEqual([w.customer.id, w.outCustomer.id].sort());
    const g = new Client(app, v.token);
    const all = await g.ok(g.get('/portal/firms'));
    expect(all.firms.length).toBe(2);
    expect(all.net).toBeCloseTo(all.firms.reduce((s: number, x: any) => s + x.net, 0), 2);
    expect(all.groups).toEqual([{ id: gid, name: 'Kanvi Group' }]);
    // each firm opens on its own; a firm outside the group does not
    await g.ok(g.get('/portal/home?accountId=' + w.outCustomer.id));
    // group-wise: a firm's own number opens every firm of its group too
    expect((await cust.ok(cust.get('/portal/firms'))).firms.map((x: any) => x.id).sort()).toEqual([w.customer.id, w.outCustomer.id].sort());
    // a bucket "group" (not one owner, e.g. DEALER PARTY) does not: its firms sign in firm by firm, its phone opens nothing
    await w.db.execute(sql`update persons set extra = coalesce(extra, '{}'::jsonb) || '{"App_NotGroup": "1"}'::jsonb where id = ${gid}`);
    expect((await cust.ok(cust.get('/portal/firms'))).firms.map((x: any) => x.id)).toEqual([w.customer.id]);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    expect((await anon.post('/portal/otp', { mobile: GMOB })).status).toBe(404);
    expect((await w.api.ok(w.api.get('/sales-app/customers'))).groups.some((x: any) => x.id === gid)).toBe(false);
    await w.db.execute(sql`update persons set extra = extra - 'App_NotGroup' where id = ${gid}`);
  });
  it('bills a sauda to any firm of the group and delivers to another firm of it, never outside the group', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: GMOB }))).devCode;
    const g = new Client(app, (await anon.ok(anon.post('/portal/verify', { mobile: GMOB, code }))).token);
    const ad = await g.ok(g.get('/portal/addresses?accountId=' + w.outCustomer.id));
    expect(ad[0]).toMatchObject({ id: null, accountId: w.outCustomer.id, own: true, firm: true });
    expect(ad.some((a: any) => a.accountId === w.customer.id && a.firm)).toBe(true);
    const o = await g.ok(g.post('/portal/orders', { accountId: w.outCustomer.id, shipToId: w.customer.id, lines: [{ itemId: w.item.id, qty: 100 }], remark: 'group delivery' }));
    const v = (await w.db.execute<any>(sql`select party_id, delivery_party_id from vouchers where id = ${o.id}`)).rows[0];
    expect(v).toMatchObject({ party_id: w.outCustomer.id, delivery_party_id: w.customer.id });
    // its own address: no delivery party
    const own = await g.ok(g.post('/portal/orders', { accountId: w.outCustomer.id, shipToId: w.outCustomer.id, lines: [{ itemId: w.item.id, qty: 110 }] }));
    expect((await w.db.execute<any>(sql`select delivery_party_id from vouchers where id = ${own.id}`)).rows[0].delivery_party_id).toBeNull();
    // anyone else's address, or a firm outside the group, is refused
    expect((await g.post('/portal/orders', { accountId: w.outCustomer.id, shipToId: w.supplier.id, lines: [{ itemId: w.item.id, qty: 120 }] })).status).toBe(400);
    for (const id of [o.id, own.id]) await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${id}`);
  });
  it('takes the credit days asked (more than usual waits for approval) and shows bill-to, delivery, broker and days on the sauda', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: GMOB }))).devCode;
    const g = new Client(app, (await anon.ok(anon.post('/portal/verify', { mobile: GMOB, code }))).token);
    const usual = Number((await w.db.execute<any>(sql`select credit_days d from accounts where id = ${w.outCustomer.id}`)).rows[0].d) || 0;
    const ask = usual + 15;
    const q1 = await g.ok(g.post('/portal/quote', { accountId: w.outCustomer.id, creditDays: ask, lines: [{ itemId: w.item.id, qty: 100 }] }));
    expect(q1.creditDays).toBe(ask);
    expect(q1.reasons.some((r: string) => r.includes(`${ask} days credit`))).toBe(true);
    const o = await g.ok(g.post('/portal/orders', { accountId: w.outCustomer.id, creditDays: ask, shipToId: w.customer.id, lines: [{ itemId: w.item.id, qty: 150 }] }));
    expect(Number((await w.db.execute<any>(sql`select credit_days d from vouchers where id = ${o.id}`)).rows[0].d)).toBe(ask);
    const tr = await g.ok(g.get(`/portal/saudas/${o.id}?accountId=${w.outCustomer.id}`));
    expect(tr.billTo.name).toBe(w.outCustomer.name);
    expect(tr.deliverTo).toMatchObject({ name: w.customer.name, same: false });
    expect(tr.creditDays).toBe(ask);
    expect('broker' in tr).toBe(true);
    expect((await g.post('/portal/quote', { accountId: w.outCustomer.id, creditDays: 500, lines: [{ itemId: w.item.id, qty: 100 }] })).status).toBe(422);
    await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${o.id}`);
  });
  it('shows the saudas and bills of every firm of the group together, each with its firm', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: GMOB }))).devCode;
    const g = new Client(app, (await anon.ok(anon.post('/portal/verify', { mobile: GMOB, code }))).token);
    const a = await g.ok(g.post('/portal/orders', { accountId: w.customer.id, lines: [{ itemId: w.item.id, qty: 130 }] }));
    const b = await g.ok(g.post('/portal/orders', { accountId: w.outCustomer.id, lines: [{ itemId: w.item.id, qty: 140 }] }));
    const sd = await g.ok(g.get('/portal/group/saudas?filter=all'));
    const mine = sd.rows.filter((r: any) => [a.id, b.id].includes(r.id));
    expect(mine.map((r: any) => r.firmId).sort()).toEqual([w.customer.id, w.outCustomer.id].sort());
    expect(mine.every((r: any) => r.firm)).toBe(true);
    // one firm only
    const one = await g.ok(g.get('/portal/group/saudas?filter=all&firm=' + w.outCustomer.id));
    expect(one.rows.every((r: any) => r.firmId === w.outCustomer.id)).toBe(true);
    // bills: every firm's, pending and paid counted
    const bill = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: w.outCustomer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 5, rate: 150 }] }));
    const bl = await g.ok(g.get('/portal/group/bills'));
    const row = bl.rows.find((r: any) => r.id === bill.id);
    expect(row).toMatchObject({ firmId: w.outCustomer.id, paid: false });
    expect(row.pending).toBeGreaterThan(0);
    expect(bl.counts.all).toBe(bl.counts.pending + bl.counts.paid);
    expect((await g.ok(g.get('/portal/group/bills?status=paid'))).rows.some((r: any) => r.id === bill.id)).toBe(false);
    expect((await g.ok(g.get('/portal/group/bills?q=' + encodeURIComponent(bill.number)))).rows.map((r: any) => r.id)).toEqual([bill.id]);
    // its own invoice opens with its firm
    expect((await g.get(`/portal/invoice/${bill.id}?accountId=${w.outCustomer.id}`)).status).toBe(200);
    for (const id of [a.id, b.id]) await w.db.execute(sql`update vouchers set status = 'CANCELLED' where id = ${id}`);
  });
  it('a number on another party group (even one with no firms) does not sign in; the master refuses a second group with it', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    // a second party group with the same number, no firms yet: the number is no longer one owner's
    const pg = await w.api.ok(w.api.post('/masters/party-groups', { name: 'Kanvi Second ' + GMOB.slice(-4), phone: '96' + GMOB.slice(-8) }));
    expect((await w.api.post('/masters/party-groups', { name: 'Kanvi Copy ' + GMOB.slice(-4), phone: '+91 ' + GMOB })).status).toBe(409);
    const edit = await w.api.patch('/masters/party-groups/' + pg.id, { phone: GMOB + ' / 0261 2233445' });
    expect(edit.status).toBe(409);
    expect(JSON.stringify(edit.body)).toMatch(/already saved on party group Kanvi Group/);
    // the old software's duplicate (already in the data) is refused at sign-in
    await w.db.execute(sql`update persons set phone = ${GMOB} where id = ${pg.id}`);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    expect((await anon.post('/portal/otp', { mobile: GMOB })).status).toBe(403);
    // and an unchanged number does not stop other edits of that old record
    await w.api.ok(w.api.patch('/masters/party-groups/' + pg.id, { phone: GMOB, city: 'Surat' }));
    await w.db.execute(sql`delete from persons where id = ${pg.id}`);
    await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`);
    expect((await anon.post('/portal/otp', { mobile: GMOB })).status).toBe(200);
  });
  it('a blocked party group or a blocked firm is out of the apps: no sign-in, no screens, no orders', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    const ask = async () => { await w.db.execute(sql`delete from portal_otps where mobile = ${GMOB}`); return anon.post('/portal/otp', { mobile: GMOB }); };
    const pend = await w.api.ok(w.api.post('/sales-app/book', { partyId: w.customer.id, lines: [{ itemId: w.item.id, qty: 100, rate: 1 }] }));
    await w.db.execute(sql`update vouchers set status = 'PENDING_APPROVAL' where id = ${pend.id}`);
    // the group is blocked: its number does not sign in, a firm's number signed in already is shut out, no booking, no approving
    await w.db.execute(sql`update persons set is_blocked = true where id = ${gid}`);
    const r = await ask();
    expect(r.status).toBe(403);
    expect(JSON.stringify(r.body)).toMatch(/App access is not active/);
    expect(JSON.stringify(r.body)).not.toMatch(/block/i);
    expect((await anon.post('/portal/lookup', { mobile: GMOB })).status).toBe(403);
    expect((await cust.get('/portal/home?accountId=' + w.customer.id)).status).toBe(403);
    const bk = await w.api.post('/sales-app/book', { partyId: w.customer.id, lines: [{ itemId: w.item.id, qty: 100 }] });
    expect(bk.status).toBe(422);
    expect(JSON.stringify(bk.body)).toMatch(/Party group Kanvi Group is blocked/);
    expect((await w.api.post(`/sales-app/review/${pend.id}/decide`, { action: 'approve' })).status).toBe(422);
    expect((await w.api.post(`/sales-app/review/${pend.id}/decide`, { action: 'counter', rate: 2 })).status).toBe(422);
    await w.db.execute(sql`update persons set is_blocked = false where id = ${gid}`);
    // one firm of the group is blocked: the group signs in to the other firm only, and the blocked one is refused
    await w.db.execute(sql`update accounts set status = 'BLOCKED' where id = ${w.outCustomer.id}`);
    expect((await ask()).status).toBe(200);
    expect((await cust.ok(cust.get('/portal/firms'))).firms.map((x: any) => x.id)).toEqual([w.customer.id]);
    expect((await cust.get('/portal/home?accountId=' + w.outCustomer.id)).status).toBe(403);
    expect((await w.api.post('/sales-app/book', { partyId: w.outCustomer.id, lines: [{ itemId: w.item.id, qty: 100 }] })).status).toBe(422);
    // every firm blocked: the number is told it is blocked
    await w.db.execute(sql`update accounts set status = 'BLOCKED' where id = ${w.customer.id}`);
    expect((await ask()).status).toBe(403);
    await w.db.execute(sql`update accounts set status = 'ACTIVE' where id in (${w.customer.id}, ${w.outCustomer.id})`);
    await w.api.ok(w.api.post(`/sales-app/review/${pend.id}/decide`, { action: 'reject', reason: 'test' }));
  });
  it('shows the group in the Sales app, and numbers shared by different owners to the office', async () => {
    const c = await w.api.ok(w.api.get('/sales-app/customers'));
    const grp = c.groups.find((x: any) => x.id === gid);
    expect(grp.firms).toBe(2);
    const one = await w.api.ok(w.api.get('/sales-app/groups/' + gid));
    expect(one.firms.length).toBe(2);
    expect(one.balance).toBeCloseTo(one.firms.reduce((s: number, x: any) => s + x.balance, 0), 2);
    expect((await w.api.ok(w.api.get('/sales-app/customers/' + w.customer.id))).group.id).toBe(gid);
    expect((await w.api.get('/sales-app/groups/' + w.customer.id)).status).toBe(404);
    // a number typed on two firms of different owners is listed
    await w.db.execute(sql`update accounts set party_group_id = null where id = ${w.outCustomer.id}`);
    const mob = (await w.db.execute<any>(sql`select mobile from accounts where id = ${w.customer.id}`)).rows[0].mobile;
    await w.db.execute(sql`update accounts set extra = coalesce(extra, '{}'::jsonb) || ${JSON.stringify({ P_OMobile: mob })}::jsonb where id = ${w.outCustomer.id}`);
    const shared = await w.api.ok(w.api.get('/portal-access/shared-numbers'));
    expect(shared.some((x: any) => x.hits.some((f: any) => f.firmId === w.outCustomer.id))).toBe(true);
    // and such a number does not sign in (it would show one owner's accounts to another)
    const { app } = await getApp();
    const anon = new Client(app);
    const m10 = String(mob).replace(/\D/g, '').slice(-10);
    await w.db.execute(sql`delete from portal_otps where mobile = ${m10}`);
    const r = await anon.post('/portal/otp', { mobile: m10 });
    expect(r.status).toBe(403);
    expect((await cust.get('/portal/home?accountId=' + w.customer.id)).status).toBe(403);
    await w.db.execute(sql`update accounts set extra = extra - 'P_OMobile' where id = ${w.outCustomer.id}`);
    await w.db.execute(sql`update accounts set party_group_id = null where id = ${w.customer.id}`);
  });
});

describe('a firm that deals with a group company other than the main one', () => {
  it('opens its ledger in that company, offers only the companies it deals with, and totals its outstanding there', async () => {
    const { db, app } = await getApp();
    const { company: b, fy: bfy } = await db.transaction((tx) => createCompany(tx, { name: 'Polyyarn ' + Date.now(), gstin: '24AAKCP4471M1Z5', stateCode: '24', city: 'Surat', fyLabel: '26-27' }));
    await db.execute(sql`update companies set master_company_id = ${w.company.id} where id = ${b.id}`);
    const u = await makeUser(db, 'ADMIN', [w.company.id, b.id]);
    const api = await login(app, u.email, u.password, b.id, bfy.id);
    const mob = '93' + String(Date.now()).slice(-8);
    const p = await w.api.ok(w.api.post('/masters/accounts', { name: 'Only Polyyarn ' + mob.slice(-4), kind: 'CUSTOMER', groupId: w.g('Sundry Debtors'), mobile: mob, city: 'Surat', stateCode: '24' }));
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    await api.ok(api.post('/vouchers/opening-stock', { date: bfy.startDate ?? '2026-04-01', lines: [{ itemId: w.item.id, lotNo: 'PY1', qty: 500, rate: 140 }] }));
    const sb = await api.ok(api.post('/vouchers/sale-bills', { date: today, partyId: p.id, lines: [{ itemId: w.item.id, lotNo: 'PY1', qty: 100, rate: 150 }] }));
    const anon = new Client(app);
    await db.execute(sql`delete from portal_otps where mobile = ${mob}`);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: mob }))).devCode;
    const c = new Client(app, (await anon.ok(anon.post('/portal/verify', { mobile: mob, code }))).token);
    const l = await c.ok(c.get('/portal/ledger?accountId=' + p.id));
    expect(l.companyId).toBe(b.id);
    expect(l.companies.map((x: any) => x.id)).toEqual([b.id]);
    expect(l.entries.some((e: any) => e.voucherId === sb.id)).toBe(true);
    // the ERP's own report in that company agrees
    expect((await api.ok(api.get('/reports/outstanding?partyId=' + p.id))).bills.map((x: any) => x.id)).toContain(sb.id);
    const os = await c.ok(c.get('/portal/outstanding?accountId=' + p.id));
    expect(os.net).toBeCloseTo(15750, 0);
    expect(os.bills.map((x: any) => x.id)).toContain(sb.id);
    // a bill in the main company too: both offered, the latest first; a company the firm never dealt with is not
    const sb2 = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: p.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 150 }] }));
    const l2 = await c.ok(c.get('/portal/ledger?accountId=' + p.id));
    expect(l2.companies.map((x: any) => x.id).sort()).toEqual([w.company.id, b.id].sort());
    const main = await c.ok(c.get(`/portal/ledger?accountId=${p.id}&companyId=${w.company.id}`));
    expect(main.entries.some((e: any) => e.voucherId === sb2.id)).toBe(true);
    expect((await c.ok(c.get('/portal/outstanding?accountId=' + p.id))).bills.length).toBe(2);
  });
});

describe('Sales app over the whole group', () => {
  it('shows, approves and books saudas of a branch company without choosing it, and adds up its books', async () => {
    const { db, app } = await getApp();
    const { company: b, fy: bfy } = await db.transaction((tx) => createCompany(tx, { name: 'Branch ' + Date.now(), gstin: '24AAKCB4471M1Z5', stateCode: '24', city: 'Surat', fyLabel: '26-27' }));
    await db.execute(sql`update companies set master_company_id = ${w.company.id} where id = ${b.id}`);
    const u = await makeUser(db, 'ADMIN', [w.company.id, b.id]);
    const inBranch = await login(app, u.email, u.password, b.id, bfy.id);
    // the Sales app signs in to the group's main company only
    const sales = await login(app, u.email, u.password, w.company.id);
    const mob = '94' + String(Date.now()).slice(-8);
    const p = await w.api.ok(w.api.post('/masters/accounts', { name: 'Branch Buyer ' + mob.slice(-4), kind: 'CUSTOMER', groupId: w.g('Sundry Debtors'), mobile: mob, city: 'Surat', stateCode: '24' }));
    await inBranch.ok(inBranch.post('/vouchers/opening-stock', { date: bfy.startDate ?? '2026-04-01', lines: [{ itemId: w.item.id, lotNo: 'BR1', qty: 500, rate: 140 }] }));
    const bill = await inBranch.ok(inBranch.post('/vouchers/sale-bills', { date: today, partyId: p.id, lines: [{ itemId: w.item.id, lotNo: 'BR1', qty: 100, rate: 150 }] }));
    const main = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: today, partyId: p.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 150 }] }));
    // both companies' bills, one balance, one ledger
    const c360 = await sales.ok(sales.get('/sales-app/customers/' + p.id));
    expect(c360.balance).toBeCloseTo(15750 + 1575, 0);
    const bills = await sales.ok(sales.get(`/sales-app/customers/${p.id}/bills`));
    expect(bills.bills.map((x: any) => x.id).sort()).toEqual([bill.id, main.id].sort());
    const led = await sales.ok(sales.get(`/sales-app/customers/${p.id}/ledger`));
    expect(led.closing).toBeCloseTo(15750 + 1575, 0);
    expect(led.entries.length).toBe(2);
    // a sauda waiting in the branch: in the approvals, approved in the branch's books
    const so = await inBranch.ok(inBranch.post('/vouchers/sales-orders', { date: today, partyId: p.id, lines: [{ itemId: w.item.id, qty: 50, rate: 150 }] }));
    await db.execute(sql`update vouchers set status = 'PENDING_APPROVAL' where id = ${so.id}`);
    const ap = await sales.ok(sales.get('/sales-app/approvals'));
    const card = ap.rows.find((r: any) => r.id === so.id);
    expect(card.companyId).toBe(b.id);
    expect((await sales.ok(sales.post(`/sales-app/review/${so.id}/decide`, { action: 'approve' }))).status).toBe('OPEN');
    const after = (await db.execute<any>(sql`select status, company_id from vouchers where id = ${so.id}`)).rows[0];
    expect(after).toMatchObject({ status: 'OPEN', company_id: b.id });
    // a sauda booked from the app goes to the company the firm last dealt with (here the branch: its latest sauda)
    const bk = await sales.ok(sales.post('/sales-app/book', { partyId: p.id, lines: [{ itemId: w.item.id, qty: 20, rate: 150 }] }));
    expect(Number((await db.execute<any>(sql`select company_id from vouchers where id = ${bk.id}`)).rows[0].company_id)).toBe(b.id);
    // a user without the branch does not see its sauda
    const other = await makeUser(db, 'ADMIN', [w.company.id]);
    const only = await login(app, other.email, other.password, w.company.id);
    expect((await only.ok(only.get('/sales-app/approvals'))).rows.some((r: any) => r.id === so.id)).toBe(false);
    expect((await only.post(`/sales-app/review/${so.id}/decide`, { action: 'approve' })).status).toBe(404);
  });
});

describe('new customers and targets', () => {
  it('takes an "Open an account" request into the ERP list', async () => {
    const { app } = await getApp();
    const anon = new Client(app);
    const bad = await anon.post('/portal/kyc', { firmName: 'X', contactPerson: 'Ravi', mobile: '12', city: 'Surat' });
    expect(bad.status).toBe(422);
    const k = await anon.ok(anon.post('/portal/kyc', { companyId: w.company.id, firmName: 'Navkar Weaves', contactPerson: 'Ravi Shah', mobile: '9876501234', city: 'Surat', gstin: '24AABCN1234F1Z5', monthlyKg: 5000 }));
    expect(k.status).toBe('PENDING');
    expect((await anon.post('/portal/kyc', { companyId: w.company.id, firmName: 'Navkar Weaves', contactPerson: 'Ravi Shah', mobile: '9876501234', city: 'Surat' })).status).toBe(409);
    const list = await w.api.ok(w.api.get('/portal-kyc'));
    expect(list.some((x: any) => x.firm_name === 'Navkar Weaves')).toBe(true);
    expect((await w.api.post(`/portal-kyc/${k.id}/decide`, { status: 'APPROVED' })).status).toBe(422); // which party it became
    expect((await w.api.ok(w.api.post(`/portal-kyc/${k.id}/decide`, { status: 'APPROVED', accountId: w.customer.id }))).status).toBe('APPROVED');
  });
  it('keeps a monthly kg target per user', async () => {
    const month = today.slice(0, 7);
    const t = await w.api.ok(w.api.put('/sales-targets', { month, rows: [{ userId: w.admin.id, targetKg: 60000 }] }));
    expect(t.rows.find((r: any) => r.userId === w.admin.id).targetKg).toBe(60000);
    const home = await w.api.ok(w.api.get('/sales-app/home'));
    expect(home.target.targetKg).toBe(60000);
    expect(home.target.daysLeft).toBeGreaterThan(0);
  });
});

describe('Sales app follow-ups, visits, summary', () => {
  it('logs a promise from the phone as a Payment Followup, one open at a time, and sees it kept by a receipt', async () => {
    const pid = w.customer.id;
    const next = new Date(Date.parse(today) + 3 * 86_400_000).toISOString().slice(0, 10);
    expect((await w.api.post(`/sales-app/customers/${pid}/followups`, { note: '', nextDate: next })).status).toBe(422);
    expect((await w.api.post(`/sales-app/customers/${pid}/followups`, { note: 'x', nextDate: '2000-01-01' })).status).toBe(422);
    const a = await w.api.ok(w.api.post(`/sales-app/customers/${pid}/followups`, { channel: 'CALL', note: 'Will pay after Diwali', nextDate: next }));
    const big = Math.round(a.paidSince) + 100_000;
    const b = await w.api.ok(w.api.post(`/sales-app/customers/${pid}/followups`, { channel: 'WHATSAPP', note: 'Confirmed on WhatsApp', nextDate: next, amount: big }));
    expect(b.amount).toBe(big);
    expect(b.kept).toBe(false);
    const list = await w.api.ok(w.api.get(`/sales-app/customers/${pid}/followups`));
    expect(list.open.id).toBe(b.id);
    expect(list.history.find((x: any) => x.id === a.id).status).toBe('CLOSE'); // the new one took its place
    // the office sees it in Payment Followup
    const erp = await w.api.ok(w.api.get(`/payment-followups/${b.id}`));
    expect(erp.description).toContain('WhatsApp: Confirmed on WhatsApp');
    expect(erp.status).toBe('OPEN');
    // promised tab shows the amount; a receipt of it marks it kept
    const pr = await w.api.ok(w.api.get('/sales-app/collect?tab=promised'));
    expect(pr.rows.find((r: any) => r.partyId === pid).sub).toContain('promised');
    await w.api.ok(w.api.post('/vouchers/receipts', { date: today, partyId: pid, bankAccountId: w.bank.id, mode: 'NEFT', instrumentNo: 'UTR-F' + Date.now(), amount: 100_000, allocations: [] }));
    const after = await w.api.ok(w.api.get(`/sales-app/customers/${pid}/followups`));
    expect(after.open.kept).toBe(true);
    expect(after.open.paidSince).toBeGreaterThanOrEqual(big);
    // due today: a date passed and unpaid shows; a kept one is not counted
    await w.db.execute(sql`update payment_followups set next_date = ${today} where id = ${b.id}`);
    const due = await w.api.ok(w.api.get('/sales-app/followups/due'));
    expect(due.rows.some((r: any) => r.id === b.id)).toBe(false);
    expect(due.kept.some((r: any) => r.id === b.id)).toBe(true);
    expect((await w.api.post(`/sales-app/customers/${w.supplier.id}/followups`, { note: 'x', nextDate: next })).status).toBe(404);
  });
  it('logs visits; a payment visit with a date is also the follow-up', async () => {
    const pid = w.customer.id;
    const next = new Date(Date.parse(today) + 5 * 86_400_000).toISOString().slice(0, 10);
    expect((await w.api.post('/sales-app/visits', { partyId: pid, purpose: 'OTHER', note: '' })).status).toBe(422);
    const v = await w.api.ok(w.api.post('/sales-app/visits', { partyId: pid, purpose: 'PAYMENT', note: 'Met the owner', nextDate: next, amount: 25000, lat: 21.17, lng: 72.83 }));
    expect(v.followup.channel).toBe('VISIT');
    await w.api.ok(w.api.post('/sales-app/visits', { partyId: pid, purpose: 'ORDER', note: 'Showed new 150D' }));
    const mine = await w.api.ok(w.api.get('/sales-app/visits'));
    expect(mine.rows.filter((r: any) => r.partyId === pid).length).toBeGreaterThanOrEqual(2);
    const pay = mine.rows.find((r: any) => r.id === v.id);
    expect(pay.nextDate).toBe(next);
    expect(pay.amount).toBe(25000);
    expect(pay.lat).toBeCloseTo(21.17, 2);
    const party = await w.api.ok(w.api.get('/sales-app/visits?partyId=' + pid));
    expect(party.rows.every((r: any) => r.partyId === pid)).toBe(true);
    const t = await w.api.ok(w.api.get('/sales-targets'));
    expect(t.rows.find((r: any) => r.userId === w.admin.id).visits).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(t.persons)).toBe(true);
  });
  it('sends the morning summary once a day, and refuses a quick approve when the rate moved', async () => {
    const { salesMorning, summaryOf } = await import('../src/services/salesNotices.js');
    const s = await summaryOf(w.db as never, w.admin.id);
    expect(s === null || typeof s.body === 'string').toBe(true);
    await w.db.execute(sql`insert into push_tokens (token, app, user_id) values ('ExponentPushToken[sales-test]', 'sales', ${w.admin.id}) on conflict do nothing`);
    await w.db.execute(sql`insert into app_notice_state (id, since) values (1, now()) on conflict (id) do nothing`);
    await w.db.execute(sql`update app_notice_state set summary_day = null where id = 1`);
    await salesMorning(w.db as never, { force: true });
    const day = (await w.db.execute<{ d: string }>(sql`select summary_day::text as d from app_notice_state where id = 1`)).rows[0].d;
    expect(day).toBe(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));
    expect((await salesMorning(w.db as never)).sent).toBe(0); // claimed: not again today
    await w.db.execute(sql`delete from push_tokens where token = 'ExponentPushToken[sales-test]'`);
    // an order at today's list rate, then the rate moves: no approving it from the notification
    await w.db.execute(sql`update vouchers set created_at = now() - interval '1 day' where party_id = ${w.customer.id} and type = 'SALES_ORDER'`);
    const o = await cust.ok(cust.post('/portal/orders?accountId=' + w.customer.id, { accountId: w.customer.id, lines: [{ itemId: w.item.id, qty: 40 }] }));
    await w.db.execute(sql`update daily_rates set rate = rate + 2 where date = ${today} and item_id = ${w.item.id}`);
    expect((await w.api.post(`/sales-app/review/${o.id}/decide`, { action: 'approve', quick: true })).status).toBe(409);
    await w.db.execute(sql`update daily_rates set rate = rate - 2 where date = ${today} and item_id = ${w.item.id}`);
    expect((await w.api.ok(w.api.post(`/sales-app/review/${o.id}/decide`, { action: 'approve', quick: true }))).status).toBe('OPEN');
  });
});

describe('Customer app notices in the customer\'s language', () => {
  it('sends a payment notice in Gujarati to a mobile that chose Gujarati, in English to one that did not', async () => {
    const { customerNotices } = await import('../src/services/push.js');
    await w.db.execute(sql`insert into push_tokens (token, app, mobile) values (${'ExponentPushToken[gu-' + MOBILE + ']'}, 'customer', ${MOBILE}) on conflict do nothing`);
    await w.db.execute(sql`insert into portal_prefs (account_id, mobile, prefs) values (${w.customer.id}, ${MOBILE}, ${JSON.stringify({ language: 'ગુજરાતી' })}::jsonb)
      on conflict (account_id, mobile) do update set prefs = excluded.prefs, updated_at = now()`);
    await w.db.execute(sql`update app_notice_state set since = now() - interval '1 second' where id = 1`);
    const rc = await w.api.ok(w.api.post('/vouchers/receipts', { date: today, partyId: w.customer.id, bankAccountId: w.bank.id, mode: 'NEFT', instrumentNo: 'UTR-GU' + Date.now(), amount: 321, allocations: [] }));
    process.env.PUSH_SENDER = 'log';
    try { await customerNotices(w.db as never); } finally { process.env.PUSH_SENDER = 'off'; }
    let title = '';
    {
      title = String((await w.db.execute<{ title: string }>(sql`select title from push_log where token = ${'ExponentPushToken[gu-' + MOBILE + ']'} and data->>'kind' = 'ledger' order by id desc limit 1`)).rows[0]?.title ?? '');
    }
    expect(title).toContain('ચુકવણી મળી');
    expect((await w.db.execute(sql`select 1 from app_notices where voucher_id = ${rc.id} and kind = 'payment'`)).rows.length).toBe(1);
    await w.db.execute(sql`delete from push_tokens where token = ${'ExponentPushToken[gu-' + MOBILE + ']'}`);
    await w.db.execute(sql`update portal_prefs set prefs = prefs - 'language' where account_id = ${w.customer.id} and mobile = ${MOBILE}`);
    const { text } = await import('../src/services/pushText.js');
    expect(text('payment', 'hi', { amount: '321', no: 'R1', date: '24-12' }).title).toBe('भुगतान मिला · ₹ 321');
    expect(text('payment', 'en', { amount: '321', no: 'R1', date: '24-12' }).body).toBe('Thank you. Receipt R1 of 24-12 is in your ledger.');
  });
});
