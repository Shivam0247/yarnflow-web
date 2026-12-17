/** A party brought from the old software keeps its values as they were (a pincode " 394221", an email "0", two
 *  mobiles in one field…): saving the party again with them unchanged works; a value typed new is still checked. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('LegacyVals'); });
afterAll(async () => (await getApp()).close());

describe('legacy master values', () => {
  it('saves a party with its old values unchanged, checks new ones', async () => {
    await w.db.execute(sql`update accounts set pincode = ' 394221', email = '0', mobile = '7777987460 / 8866660', ifsc = 'CUSTOMER', pan = 'AAACB1538 ' where id = ${w.customer.id}`);
    const a = await w.api.ok(w.api.get('/masters/accounts/' + w.customer.id));
    const body = { name: a.name, pincode: a.pincode, email: a.email, mobile: a.mobile, ifsc: a.ifsc, pan: 'AAACB1538', creditDays: 45 };
    const r = await w.api.ok(w.api.patch('/masters/accounts/' + w.customer.id, body));
    expect(r.creditDays).toBe(45);
    expect(r.pincode).toBe(' 394221');
    expect(r.email).toBe('0');
    const bad = await w.api.patch('/masters/accounts/' + w.customer.id, { ...body, pincode: '12' });
    expect(bad.status).toBe(422);
  });
});
