/** WhatsApp as the old software also used it: the Party Master welcome on a new party, a report sent as a PDF
 *  (old REPORT), a typed message (old MANUAL). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => {
  w = await makeWorld('WaExtra');
  await w.db.execute(sql`insert into message_templates (company_id, form_type, body, attach_pdf, is_active)
    values (${w.company.id}, 'PARTY_MASTER', ${'{#CompanyName#} truly appreciate you for begin our valued petron. \nBest Regards. {#CompanyName#}'}, false, true)
    on conflict do nothing`);
});
afterAll(async () => (await getApp()).close());
const msgs = async (form: string) => (await w.db.execute<any>(sql`select * from whatsapp_messages where company_id = ${w.company.id} and form_type = ${form} order by id`)).rows;

describe('WhatsApp extras', () => {
  it('welcomes a new party, sends a report PDF and a typed message', async () => {
    await w.api.ok(w.api.post('/masters/accounts', { name: 'Welcome Tex', groupId: w.g('Surat Debtors'), kind: 'CUSTOMER', mobile: '98250 11122' }));
    const pm = await msgs('PARTY_MASTER');
    expect(pm.length).toBe(1);
    expect(pm[0].mobile).toBe('919825011122');
    expect(pm[0].body).toContain('truly appreciate you for begin our valued petron');
    expect(pm[0].body).not.toContain('{#');

    const bad = await w.api.post('/share/report', { path: 'https://evil.example/x', mobiles: '9825011122' });
    expect(bad.status).toBe(400);
    const r = await w.api.ok(w.api.post('/share/report', { path: '/print/registers?key=salpur&from=2026-04-01&to=2026-04-30', caption: 'ALL STOCK', mobiles: '9825011122, 9099077151' }));
    expect(r.sent).toEqual(['+919825011122', '+919099077151']);
    const rp = await msgs('REPORT');
    expect(rp.map((m: any) => [m.msg_type, m.caption, m.attachment])).toEqual([
      ['PDF', 'ALL STOCK', '/print/registers?key=salpur&from=2026-04-01&to=2026-04-30'], ['PDF', 'ALL STOCK', '/print/registers?key=salpur&from=2026-04-01&to=2026-04-30']]);

    expect((await w.api.post('/share/manual', { mobiles: '9825011122', body: '' })).status).toBe(400);
    await w.api.ok(w.api.post('/share/manual', { mobiles: '9825011122', body: 'Payment reminder' }));
    expect((await msgs('MANUAL'))[0]).toMatchObject({ msg_type: 'TEXT', body: 'Payment reminder', mobile: '919825011122', status: 'PENDING' });
  });
});
