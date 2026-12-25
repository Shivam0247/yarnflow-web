/**
 * Routes of the phone apps and of the ERP screens that look after them:
 *  - /api/portal/*      Customer app (signed in with mobile + WhatsApp code; sees only its own firms)
 *  - /api/sales-app/*   Sales app (staff sign-in, as the ERP)
 *  - /api/daily-rates*  Daily Rate List (Master › Items Details)
 *  - /api/portal-kyc*   New customer requests (from "Open an account")
 *  - /api/sales-targets Sales Targets
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RouteKit } from '../app.js';
import { bump, bumpChan } from '../lib/cache.js';
import { badRequest, conflict, unauthorized } from '../lib/errors.js';
import { pdfMakerOf } from '../lib/pdf.js';
import * as admin from '../services/admin.js';
import * as appAuth from '../services/appAuth.js';
import * as appErrors from '../services/appErrors.js';
import * as catalog from '../services/catalog.js';
import * as custApp from '../services/custApp.js';
import * as dailyRates from '../services/dailyRates.js';
import * as portal from '../services/portal.js';
import * as push from '../services/push.js';
import * as salesAuth from '../services/salesAuth.js';
import * as salesFollow from '../services/salesFollow.js';
import * as salesRates from '../services/salesRates.js';
import * as salesScreens from '../services/salesScreens.js';
import * as salesApp from '../services/salesApp.js';
import { sendLoginCode } from '../services/waCloud.js';
import { sendSmsOtp, smsConfigured } from '../services/sms.js';

type Q = Record<string, string | undefined>;
const q = (req: FastifyRequest) => req.query as Q;
const idOf = (req: FastifyRequest, k = 'id') => {
  const id = Number((req.params as Record<string, string>)[k]);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Invalid id');
  return id;
};
const accountIdOf = (req: FastifyRequest) => (req.query as Q).accountId ?? (req.body as Q | undefined)?.accountId;

export async function registerAppRoutes(app: FastifyInstance, kit: RouteKit) {
  const { db, read, write } = kit;
  /** the access token of a phone sign-in (15 minutes; the refresh token renews it) */
  const sign: appAuth.Signer = (payload, opts) => app.jwt.sign(payload, opts);
  const deviceOf = (req: FastifyRequest) => String(req.headers['x-device'] ?? req.headers['user-agent'] ?? '').slice(0, 120) || null;
  /** may this sign-in still use its app (a refresh): an active staff user; a number still registered and not blocked */
  const stillAllowed = async (who: appAuth.Who): Promise<appAuth.Who> => {
    if (who.app === 'sales') return { ...who, role: await salesAuth.stillStaff(db, who.userId) };
    if (!(await portal.accountsOf(db, who.mobile)).length) throw unauthorized('This mobile number is no longer registered with us');
    return who;
  };

  /* ------------------------------------------------------------- Customer app: sign-in */
  app.post('/api/portal/otp', async (req) => portal.requestOtp(db, req.body, req.ip, async (mcId, mobile, code, channel) => {
    if (channel === 'sms' && smsConfigured()) { await sendSmsOtp(mobile, code); return 'sms'; }
    await sendLoginCode(db, mcId, mobile, code);
    return 'whatsapp';
  }));
  app.post('/api/portal/verify', async (req) => {
    const r = await portal.verifyOtp(db, req.body);
    // the phone stays signed in (refresh token, renewed on use); signing out, or the number taken off / blocked, ends it
    const pair = await appAuth.start(db, sign, { app: 'customer', mobile: r.mobile }, deviceOf(req));
    return { ...pair, mobile: r.mobile, accounts: r.accounts };
  });

  /* ------------------------------------------------------------- both apps: staying signed in */
  app.post('/api/app/refresh', async (req) => appAuth.refresh(db, sign, req.body, stillAllowed));
  // a phone signed in before refresh tokens (one long token): its first pair, once, while that token is still valid
  app.post('/api/app/session', async (req) => {
    try { await req.jwtVerify(); } catch { throw unauthorized(); }
    const u = req.user;
    if (u.sid) throw badRequest('This sign-in already stays signed in');
    const who: appAuth.Who = u.kind === 'customer' && u.mobile ? { app: 'customer', mobile: u.mobile } : { app: 'sales', userId: Number(u.sub), role: u.role };
    if (who.app === 'sales' && !(who.userId > 0)) throw unauthorized();
    return appAuth.start(db, sign, await stillAllowed(who), deviceOf(req));
  });
  app.post('/api/portal/kyc', async (req) => portal.kyc(db, req.body));
  app.post('/api/portal/kyc/:id/files', { bodyLimit: 9 * 1024 * 1024 }, async (req) => portal.kycFile(db, idOf(req), req.body));
  // the apps check the connection is back (no sign-in, no data)
  app.get('/api/ping', async () => ({ ok: true }));
  app.get('/api/portal/brokers', async (req) => portal.kycBrokers(db, req.query));
  app.post('/api/portal/gstin', async (req) => portal.gstinForKyc(db, req.body, req.ip));
  app.post('/api/portal/lookup', async (req) => portal.lookupFirm(db, req.body, req.ip));

  /* ------------------------------------------------------------- both apps: errors met on a phone */
  app.post('/api/app-errors', { bodyLimit: 64 * 1024 }, async (req) => {
    let who: string | null = null;
    try { await req.jwtVerify(); who = req.user.kind === 'customer' ? 'party ' + req.user.mobile : 'user ' + req.user.sub; } catch { /* reported before sign-in */ }
    return appErrors.report(db, req.body, req.ip, who);
  });
  app.get('/api/app-errors', read((ctx, req) => appErrors.list(ctx, q(req))));

  /** the signed-in customer's mobile (a staff token is refused here) */
  const customer = async (req: FastifyRequest) => {
    try { await req.jwtVerify(); } catch { throw unauthorized(); }
    if (req.user.kind !== 'customer' || !req.user.mobile) throw unauthorized();
    return req.user.mobile;
  };
  /** a Customer app read: the firm asked for, checked against the mobile */
  const cRead = <T>(fn: (acc: portal.PortalAccount, req: FastifyRequest) => Promise<T>) => async (req: FastifyRequest) => {
    const mobile = await customer(req);
    return fn(await portal.accountFor(db, mobile, accountIdOf(req)), req);
  };
  /** a Customer app write: in one transaction, then the ERP's remembered lists are refreshed as after any save */
  const cWrite = <T>(fn: (tx: typeof db, acc: portal.PortalAccount, req: FastifyRequest) => Promise<T>) => async (req: FastifyRequest) => {
    const mobile = await customer(req);
    const out = await db.transaction(async (tx) => fn(tx as never, await portal.accountFor(tx as never, mobile, accountIdOf(req)), req));
    bump(false);
    bumpChan('stock');
    return out;
  };

  app.get('/api/portal/me', async (req) => {
    const mobile = await customer(req);
    const accounts = await portal.accountsOf(db, mobile);
    if (!accounts.length) throw unauthorized('This mobile number is no longer registered with us');
    return { mobile, accounts };
  });
  app.get('/api/portal/home', cRead((acc) => portal.home(db, acc)));
  app.get('/api/portal/rates', cRead((acc) => portal.todaysRates(db, acc)));
  app.get('/api/portal/usual-yarns', cRead((acc) => custApp.usualYarns(db, acc)));
  app.get('/api/portal/saudas', cRead((acc, req) => custApp.saudas(db, acc, q(req))));
  app.get('/api/portal/saudas/:id', cRead((acc, req) => custApp.track(db, acc, idOf(req))));
  app.get('/api/portal/notes', cRead((acc) => custApp.notes(db, acc)));
  app.get('/api/portal/invoice/:id', cRead((acc, req) => custApp.invoice(db, acc, idOf(req))));
  app.get('/api/portal/addresses', cRead((acc) => custApp.addresses(db, acc)));
  app.get('/api/portal/profile', cRead(async (acc, req) => custApp.profile(db, acc, req.user.mobile!)));
  app.get('/api/portal/documents', cRead((acc) => custApp.documents(db, acc)));
  app.post('/api/portal/documents', { bodyLimit: 9 * 1024 * 1024 }, cWrite((tx, acc, req) => custApp.uploadDocument(tx, acc, req.body)));
  app.put('/api/portal/prefs', cWrite((tx, acc, req) => custApp.savePrefs(tx, acc, req.user.mobile!, req.body)));
  app.get('/api/portal/catalog', cRead((acc) => catalog.build(db, acc.mcId, { staff: false })));
  app.get('/api/portal/outstanding', cRead((acc) => portal.outstanding(db, acc)));
  app.get('/api/portal/ledger', cRead((acc, req) => portal.ledger(db, acc, q(req))));
  app.get('/api/portal/orders', cRead((acc, req) => portal.orders(db, acc, q(req))));
  app.get('/api/portal/orders/:id', cRead((acc, req) => portal.order(db, acc, idOf(req))));
  app.get('/api/portal/bills', cRead((acc, req) => portal.bills(db, acc, q(req))));
  /** a bill's PDF: the same print as the ERP's sale bill */
  app.get('/api/portal/bills/:id/pdf', async (req: FastifyRequest, reply: FastifyReply) => {
    const mobile = await customer(req);
    const acc = await portal.accountFor(db, mobile, accountIdOf(req));
    const id = idOf(req);
    const { companyId, link } = await portal.billPrint(db, acc, id);
    const make = pdfMakerOf();
    if (!make) throw conflict('Bill PDFs are not available on this server right now');
    const pdf = await make(link, companyId);
    reply.header('content-type', 'application/pdf').header('content-disposition', `inline; filename="bill-${id}.pdf"`);
    return reply.send(pdf);
  });
  app.get('/api/portal/firms', async (req) => portal.firms(db, await customer(req)));
  // every firm of the number together (the party group): saudas and bills; the ledger stays firm by firm
  app.get('/api/portal/group/saudas', async (req) => custApp.groupSaudas(db, await portal.accountsOf(db, await customer(req)), q(req)));
  app.get('/api/portal/group/bills', async (req) => portal.groupBills(db, await portal.accountsOf(db, await customer(req)), q(req)));
  // all firms' outstanding in one statement: the ERP's party-wise outstanding print, with only these firms
  app.get('/api/portal/firms/statement/pdf', async (req: FastifyRequest, reply: FastifyReply) => {
    const all = await portal.accountsOf(db, await customer(req));
    if (!all.length) throw unauthorized();
    const list = all.filter((a) => a.mcId === all[0].mcId);
    const make = pdfMakerOf();
    if (!make) throw conflict('Statements are not available on this server right now');
    const cos = await portal.companiesOfGroup(db, list[0].mcId);
    const p = new URLSearchParams({ by: 'group', kind: 'all', parties: list.map((a) => a.id).join(','), companies: cos.join(',') });
    const pdf = await make(`/print/outstanding?${p}`, cos[0]);
    reply.header('content-type', 'application/pdf').header('content-disposition', 'inline; filename="outstanding-all-firms.pdf"');
    return reply.send(pdf);
  });
  // the customer's ledger statement, printed by the ERP's own ledger print (same layout the office sends)
  app.get('/api/portal/statement/pdf', async (req: FastifyRequest, reply: FastifyReply) => {
    const mobile = await customer(req);
    const acc = await portal.accountFor(db, mobile, accountIdOf(req));
    const qq = q(req);
    const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const l = await portal.ledger(db, acc, { from: day(qq.from) ?? undefined, to: day(qq.to) ?? undefined });
    const make = pdfMakerOf();
    if (!make) throw conflict('Statements are not available on this server right now');
    // every company of the group the firm deals with, in one statement (the print shows the company of each entry)
    const cos = (await portal.firmCompanies(db, acc)).map((c) => c.id);
    const p = new URLSearchParams({ format: 'Account Multiple Ledger Details', from: String(l.from), to: String(l.to), companies: cos.join(','), accounts: String(acc.id) });
    const pdf = await make(`/print/ledgers?${p}`, l.companyId);
    reply.header('content-type', 'application/pdf').header('content-disposition', `inline; filename="statement-${l.from}-${l.to}.pdf"`);
    return reply.send(pdf);
  });
  app.post('/api/portal/quote', cRead((acc, req) => portal.quote(db, acc, req.body)));
  app.post('/api/portal/orders', cWrite((tx, acc, req) => portal.placeOrder(tx, acc, req.body)));
  app.post('/api/portal/orders/:id/counter', cWrite((tx, acc, req) => portal.answerCounter(tx, acc, idOf(req), req.body)));
  app.post('/api/portal/orders/:id/cancel', cWrite((tx, acc, req) => portal.cancelOrder(tx, acc, idOf(req), req.body)));
  app.post('/api/portal/push-token', async (req) => push.register(db, { app: 'customer', mobile: await customer(req) }, req.body));
  app.post('/api/portal/sign-out', async (req) => {
    await customer(req);
    await appAuth.end(db, req.user.sid);
    // the phone's notification token, when it had one
    return (req.body as { token?: string } | undefined)?.token ? push.unregister(db, req.body) : { ok: true };
  });

  /* ------------------------------------------------------------- Sales app (staff) */
  // the staff member's mobile and a code on WhatsApp (no password on the phone); then the phone stays signed in
  app.post('/api/sales-app/otp', async (req) => salesAuth.requestOtp(db, req.body, req.ip, (mcId, mobile, code) => sendLoginCode(db, mcId, mobile, code, 'Sales app')));
  app.post('/api/sales-app/verify', async (req) => {
    const who = await salesAuth.verifyOtp(db, req.body);
    const role = await salesAuth.stillStaff(db, who.userId);
    const pair = await appAuth.start(db, sign, { app: 'sales', userId: who.userId, role }, deviceOf(req));
    return { ...pair, user: await admin.profile(db, who.userId) };
  });
  app.get('/api/sales-app/home', read((ctx, req) => salesApp.home(ctx, q(req))));
  app.get('/api/sales-app/queue', read((ctx, req) => salesApp.queue(ctx, q(req))));
  app.get('/api/sales-app/orders/:id', read((ctx, req) => salesApp.review(ctx, idOf(req))));
  app.post('/api/sales-app/orders/:id/decide', write((ctx, req) => salesApp.decide(ctx, idOf(req), req.body)));
  app.get('/api/sales-app/collections', read((ctx, req) => salesApp.collections(ctx, q(req))));
  app.get('/api/sales-app/collections/:id', read((ctx, req) => salesApp.partyBills(ctx, idOf(req))));
  app.get('/api/sales-app/parties', read((ctx, req) => salesApp.parties(ctx, q(req))));
  app.get('/api/sales-app/parties/:id', read((ctx, req) => salesApp.party(ctx, idOf(req))));
  app.get('/api/sales-app/stock', read((ctx, req) => salesApp.stock(ctx, q(req))));
  app.get('/api/sales-app/catalog', read((ctx) => catalog.build(ctx.db, ctx.mcId, { staff: true })));
  app.get('/api/sales-app/rates', read((ctx) => dailyRates.published(ctx.db, ctx.mcId)));
  // today's rates from the phone (admin / accountant): prepare, change, publish
  app.get('/api/sales-app/rates/today', read((ctx) => salesRates.draft(ctx)));
  app.post('/api/sales-app/rates/today/prepare', write((ctx, req) => salesRates.prepare(ctx, req.body)));
  app.put('/api/sales-app/rates/today', write((ctx, req) => salesRates.change(ctx, req.body)));
  app.post('/api/sales-app/rates/today/publish', write((ctx, req) => salesRates.publish(ctx, req.body)));
  app.post('/api/sales-app/book', write((ctx, req) => salesApp.book(ctx, req.body), 201));
  app.get('/api/sales-app/target', read((ctx, req) => salesApp.target(ctx, q(req))));
  // the screens of the Sales app as designed (Approvals, Review, My customers, Customer 360, Collections, Stock report)
  app.get('/api/sales-app/approvals', read((ctx, req) => salesScreens.approvals(ctx, q(req))));
  app.get('/api/sales-app/review/:id', read((ctx, req) => salesScreens.review(ctx, idOf(req))));
  app.post('/api/sales-app/review/:id/decide', write((ctx, req) => salesScreens.decide(ctx, idOf(req), req.body)));
  app.get('/api/sales-app/customers', read((ctx, req) => salesScreens.customers(ctx, q(req))));
  app.get('/api/sales-app/customers/:id', read((ctx, req) => salesScreens.customer(ctx, idOf(req))));
  app.get('/api/sales-app/customers/:id/saudas', read((ctx, req) => salesScreens.customerSaudas(ctx, idOf(req))));
  app.get('/api/sales-app/customers/:id/ledger', read((ctx, req) => salesScreens.customerLedger(ctx, idOf(req))));
  app.get('/api/sales-app/customers/:id/bills', read((ctx, req) => salesScreens.customerBills(ctx, idOf(req))));
  app.post('/api/sales-app/customers/:id/remind', write((ctx, req) => salesScreens.remind(ctx, idOf(req), req.body)));
  app.get('/api/sales-app/groups/:id', read((ctx, req) => salesScreens.group(ctx, idOf(req), q(req))));
  app.post('/api/sales-app/groups/:id/remind', write((ctx, req) => salesScreens.groupRemind(ctx, idOf(req), req.body)));
  app.get('/api/sales-app/collect', read((ctx, req) => salesScreens.collections(ctx, q(req))));
  // collection follow-ups (Payment Followup) and visits, from the phone
  app.get('/api/sales-app/customers/:id/followups', read((ctx, req) => salesFollow.partyFollowups(ctx, idOf(req))));
  app.post('/api/sales-app/customers/:id/followups', write((ctx, req) => salesFollow.logFollowup(ctx, idOf(req), req.body), 201));
  app.get('/api/sales-app/followups/due', read((ctx, req) => salesFollow.dueFollowups(ctx, q(req))));
  app.get('/api/sales-app/visits', read((ctx, req) => salesFollow.visits(ctx, q(req))));
  app.post('/api/sales-app/visits', write((ctx, req) => salesFollow.logVisit(ctx, req.body), 201));
  app.get('/api/sales-app/stock-report', read((ctx) => salesScreens.stockReport(ctx)));
  app.post('/api/sales-app/push-token', read((ctx, req) => push.register(ctx.db, { app: 'sales', userId: ctx.userId }, req.body)));
  app.post('/api/sales-app/sign-out', read(async (ctx, req) => {
    await appAuth.end(ctx.db, req.user.sid);
    return (req.body as { token?: string } | undefined)?.token ? push.unregister(ctx.db, req.body) : { ok: true };
  }));

  /* ------------------------------------------------------------- ERP screens for the apps */
  app.get('/api/daily-rates', read((ctx, req) => dailyRates.getList(ctx, q(req))));
  app.get('/api/daily-rates/dates', read((ctx) => dailyRates.dates(ctx)));
  app.get('/api/daily-rates/history', read((ctx, req) => dailyRates.history(ctx, q(req))));
  app.put('/api/daily-rates', write((ctx, req) => dailyRates.save(ctx, req.body)));
  app.post('/api/daily-rates/copy', write((ctx, req) => dailyRates.copy(ctx, req.body)));
  app.post('/api/daily-rates/from-orders', write((ctx, req) => dailyRates.fromOrders(ctx, req.body)));
  app.post('/api/daily-rates/publish', write((ctx, req) => dailyRates.publish(ctx, req.body)));
  app.post('/api/daily-rates/unpublish', write((ctx, req) => dailyRates.unpublish(ctx, req.body)));

  app.get('/api/portal-kyc', read((ctx, req) => portal.kycList(ctx, q(req))));
  app.post('/api/portal-kyc/:id/decide', write((ctx, req) => portal.kycDecide(ctx, idOf(req), req.body)));

  app.get('/api/portal-access/shared-numbers', read((ctx) => portal.sharedNumbers(ctx.db, ctx.mcId)));
  app.get('/api/sales-targets', read((ctx, req) => salesApp.targets(ctx, q(req))));
  app.put('/api/sales-targets', write((ctx, req) => salesApp.saveTargets(ctx, req.body)));
}
