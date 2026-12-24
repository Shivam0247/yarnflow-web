/**
 * Phone app sign-in end to end: the Sales app by mobile + WhatsApp code (one number, one user / sales person), and
 * both apps staying signed in — a 15-minute access token renewed by a rotating refresh token, reuse of a retired
 * token ending the sign-in, sign-out / a disabled user / a number taken off ending it, and phones signed in before
 * refresh tokens moving over once.
 */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, getApp, makeUser, makeWorld, type World } from './helpers.js';

let w: World;
const uniq = () => String(Date.now()).slice(-8) + String(Math.floor(Math.random() * 10));
/** a fresh 10-digit mobile (starting 7, unlike the other tests' numbers) */
const newMobile = () => '7' + uniq().slice(-9);
const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());

beforeAll(async () => {
  process.env.PORTAL_OTP_DEV = '1';
  process.env.PUSH_SENDER = 'off';
  w = await makeWorld('AppAuth');
});
afterAll(async () => (await getApp()).close());

async function salesSignIn(mobile: string) {
  const { app } = await getApp();
  const anon = new Client(app);
  const r = await anon.ok(anon.post('/sales-app/otp', { mobile }));
  return anon.ok(anon.post('/sales-app/verify', { mobile, code: r.devCode }));
}

describe('Sales app: mobile and code', () => {
  it('signs a staff user in by the code sent to their mobile; the access token lives 15 minutes', async () => {
    const { app, db } = await getApp();
    const u = await makeUser(db, 'SALES', [w.company.id]);
    const mob = newMobile();
    await db.execute(sql`update users set mobile = ${'+91 ' + mob} where id = ${u.id}`);
    const anon = new Client(app);
    const r = await anon.ok(anon.post('/sales-app/otp', { mobile: mob }));
    expect(r.maskedTo).toContain(mob.slice(-5));
    // a WhatsApp message names the Sales app
    const msg = (await db.execute<any>(sql`select body from whatsapp_messages where form_type = 'PORTAL_OTP' and mobile = ${'91' + mob} order by id desc limit 1`)).rows[0];
    expect(msg.body).toContain('Sales app');
    expect((await anon.post('/sales-app/verify', { mobile: mob, code: r.devCode === '000000' ? '111111' : '000000' })).status).toBe(422);
    const v = await anon.ok(anon.post('/sales-app/verify', { mobile: mob, code: r.devCode }));
    expect(v.user.id).toBe(u.id);
    expect(v.refreshToken.length).toBeGreaterThan(40);
    const c = claims(v.token);
    expect(c.exp - c.iat).toBe(900);
    expect(c.sid).toBeGreaterThan(0);
    const api = new Client(app, v.token, w.company.id);
    expect((await api.get('/sales-app/home')).status).toBe(200);
    // a code is used once; the customer side's codes are not the Sales app's
    expect((await anon.post('/sales-app/verify', { mobile: mob, code: r.devCode })).status).toBe(422);
    expect((await anon.post('/portal/verify', { mobile: mob, code: r.devCode })).status).toBe(422);
  });

  it('signs in the app user of a sales person by the sales person’s number', async () => {
    const { db } = await getApp();
    const u = await makeUser(db, 'SALES', [w.company.id]);
    const mob = newMobile();
    const sp = await w.api.ok(w.api.post('/masters/sales-persons', { name: 'Field ' + uniq(), mobile: mob }));
    await db.execute(sql`update persons set user_id = ${u.id} where id = ${sp.id}`);
    expect((await salesSignIn(mob)).user.id).toBe(u.id);
  });

  it('refuses an unknown number, a sales person without an app user, and a number on two sales persons', async () => {
    const { app, db } = await getApp();
    const anon = new Client(app);
    const unknown = await anon.post('/sales-app/otp', { mobile: newMobile() });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.message).toContain('not registered for the Sales app');
    const mob = newMobile();
    const sp = await w.api.ok(w.api.post('/masters/sales-persons', { name: 'No User ' + uniq(), mobile: mob }));
    const nouser = await anon.post('/sales-app/otp', { mobile: mob });
    expect(nouser.status).toBe(404);
    expect(nouser.body.error.message).toContain('has no app user');
    // the ERP refuses a second sales person with the number …
    const dup = await w.api.post('/masters/sales-persons', { name: 'Twin ' + uniq(), mobile: mob });
    expect(dup.status).toBe(409);
    expect(dup.body.error.message).toContain('one sales person only');
    // … and one already there from the old software is refused at sign-in
    await db.execute(sql`insert into persons (company_id, role, name, phone) select company_id, 'SALES_PERSON', ${'Old Twin ' + uniq()}, phone from persons where id = ${sp.id}`);
    const shared = await anon.post('/sales-app/otp', { mobile: mob });
    expect(shared.status).toBe(403);
    expect(shared.body.error.code).toBe('SHARED_NUMBER');
  });

  it('keeps one number to one active user', async () => {
    const mob = newMobile();
    const a = await w.api.ok(w.api.post('/users', { name: 'First', email: `first${uniq()}@t.in`, password: 'Secret@123', role: 'SALES', mobile: mob, companyIds: [w.company.id] }));
    const b = await w.api.post('/users', { name: 'Second', email: `second${uniq()}@t.in`, password: 'Secret@123', role: 'SALES', mobile: mob, companyIds: [w.company.id] });
    expect(b.status).toBe(409);
    // an inactive user may keep an old number; making it active again is refused while another has it
    const c = await w.api.ok(w.api.post('/users', { name: 'Old', email: `old${uniq()}@t.in`, password: 'Secret@123', role: 'SALES', mobile: mob, isActive: false, companyIds: [w.company.id] }));
    expect((await w.api.patch('/users/' + c.id, { isActive: true })).status).toBe(409);
    expect((await salesSignIn(mob)).user.id).toBe(a.id);
  });
});

describe('staying signed in', () => {
  it('renews with a rotating refresh token, ends the sign-in when a retired token is used again', async () => {
    const { app, db } = await getApp();
    const u = await makeUser(db, 'SALES', [w.company.id]);
    const mob = newMobile();
    await db.execute(sql`update users set mobile = ${mob} where id = ${u.id}`);
    const v = await salesSignIn(mob);
    const anon = new Client(app);
    const r1 = await anon.ok(anon.post('/app/refresh', { refreshToken: v.refreshToken }));
    expect(r1.refreshToken).not.toBe(v.refreshToken);
    expect((await new Client(app, r1.token, w.company.id).get('/sales-app/home')).status).toBe(200);
    // the same phone retrying at once (its answer was lost) gets a pair again; the one handed out before is retired
    const again = await anon.ok(anon.post('/app/refresh', { refreshToken: v.refreshToken }));
    expect((await anon.post('/app/refresh', { refreshToken: r1.refreshToken })).status).toBe(401);
    const r2 = await anon.ok(anon.post('/app/refresh', { refreshToken: again.refreshToken }));
    // later, a retired token is a copy: the whole sign-in ends, the newest token too
    await db.execute(sql`update app_sessions set rotated_at = now() - interval '5 minutes' where token_hash = encode(sha256(${again.refreshToken}::bytea), 'hex')`);
    expect((await anon.post('/app/refresh', { refreshToken: again.refreshToken })).status).toBe(401);
    expect((await anon.post('/app/refresh', { refreshToken: r2.refreshToken })).status).toBe(401);
    expect((await anon.post('/app/refresh', { refreshToken: 'x'.repeat(64) })).status).toBe(401);
  });

  it('ends on sign-out and when the user is made inactive', async () => {
    const { app, db } = await getApp();
    const u = await makeUser(db, 'SALES', [w.company.id]);
    const mob = newMobile();
    await db.execute(sql`update users set mobile = ${mob} where id = ${u.id}`);
    const anon = new Client(app);
    const a = await salesSignIn(mob);
    await new Client(app, a.token, w.company.id).ok(new Client(app, a.token, w.company.id).post('/sales-app/sign-out', {}));
    expect((await anon.post('/app/refresh', { refreshToken: a.refreshToken })).status).toBe(401);
    await db.execute(sql`delete from portal_otps where app = 'sales' and mobile = ${mob}`); // the 30-second wait between codes
    const b = await salesSignIn(mob);
    await w.api.ok(w.api.patch('/users/' + u.id, { isActive: false }));
    expect((await anon.post('/app/refresh', { refreshToken: b.refreshToken })).status).toBe(401);
  });

  it('keeps a customer signed in until the number is taken off the firm; an old long token moves over once', async () => {
    const { app, db } = await getApp();
    const mob = '98' + uniq().slice(-8);
    const p = await w.api.ok(w.api.post('/masters/accounts', { name: 'Stay Signed ' + uniq(), kind: 'CUSTOMER', groupId: w.g('Sundry Debtors'), mobile: mob, city: 'Surat', stateCode: '24' }));
    const anon = new Client(app);
    const code = (await anon.ok(anon.post('/portal/otp', { mobile: mob }))).devCode;
    const v = await anon.ok(anon.post('/portal/verify', { mobile: mob, code }));
    expect(claims(v.token).exp - claims(v.token).iat).toBe(900);
    const r = await anon.ok(anon.post('/app/refresh', { refreshToken: v.refreshToken }));
    const c = new Client(app, r.token);
    expect((await c.get('/portal/home?accountId=' + p.id)).status).toBe(200);
    // a customer's token never opens the Sales app
    expect((await c.req('GET', '/sales-app/home', undefined, { 'x-company-id': String(w.company.id) })).status).toBe(401);
    // a phone from before: its long token gives a pair once
    const old = app.jwt.sign({ sub: 0, role: 'VIEWER', kind: 'customer', mobile: mob }, { expiresIn: '90d' });
    const moved = await new Client(app, old).ok(new Client(app, old).post('/app/session', {}));
    expect(moved.refreshToken).toBeTruthy();
    expect((await new Client(app, moved.token).post('/app/session', {})).status).toBe(400);
    // the number taken off the firm: no more renewing
    await db.execute(sql`update accounts set mobile = null where id = ${p.id}`);
    expect((await anon.post('/app/refresh', { refreshToken: r.refreshToken })).status).toBe(401);
  });
});

describe('demo sign-in (testing before codes are sent)', () => {
  it('takes the fixed code for a listed number without sending anything, and only until the date set', async () => {
    const { app, db } = await getApp();
    const mob = '98' + uniq().slice(-8);
    await w.api.ok(w.api.post('/masters/accounts', { name: 'Demo Firm ' + uniq(), kind: 'CUSTOMER', groupId: w.g('Sundry Debtors'), mobile: mob, city: 'Surat', stateCode: '24' }));
    const anon = new Client(app);
    const before = Number((await db.execute<any>(sql`select count(*) n from whatsapp_messages where mobile = ${'91' + mob}`)).rows[0].n);
    Object.assign(process.env, { APP_DEMO_LOGINS: '90000 11111, ' + mob, APP_DEMO_CODE: '482913', APP_DEMO_UNTIL: '2099-12-31', PORTAL_OTP_DEV: '0' });
    try {
      const r = await anon.ok(anon.post('/portal/otp', { mobile: mob }));
      expect(r.devCode).toBeUndefined();
      expect(Number((await db.execute<any>(sql`select count(*) n from whatsapp_messages where mobile = ${'91' + mob}`)).rows[0].n)).toBe(before);
      expect((await anon.ok(anon.post('/portal/verify', { mobile: mob, code: '482913' }))).refreshToken).toBeTruthy();
      // past its date: a real code again
      process.env.APP_DEMO_UNTIL = '2020-01-01';
      await db.execute(sql`delete from portal_otps where mobile = ${mob}`);
      await anon.ok(anon.post('/portal/otp', { mobile: mob }));
      expect((await anon.post('/portal/verify', { mobile: mob, code: '482913' })).status).toBe(422);
    } finally {
      for (const k of ['APP_DEMO_LOGINS', 'APP_DEMO_CODE', 'APP_DEMO_UNTIL']) delete process.env[k];
      process.env.PORTAL_OTP_DEV = '1';
    }
  });
});
