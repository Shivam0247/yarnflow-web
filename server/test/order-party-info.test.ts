/**
 * The order Show Record list's top Address panel (old FrmPendingPurOrder.GetPartyAddressDetails / lblGradeDetail):
 * the party's three lines in the old wording, the order's sales person, and one "Grade : X Rate : Y" line per
 * grade-wise rate of the order.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('OrdAddr'); });
afterAll(async () => (await getApp()).close());

describe('order list address panel', () => {
  it('shows the party, the delivery party on request, and the grade-wise rates', async () => {
    await w.db.execute(sql`insert into master_values (company_id, kind, name, legacy_code, is_active) values (${w.company.id}, 'GRADE', 'AA', '7001', true)`);
    const so = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: '2026-09-20', partyId: w.customer.id,
      lines: [{ itemId: w.item.id, qty: 100, rate: 150, grade: 'AA', extra: { rateBreakup: [{ SalSS_Grade: '7001', SalSS_Rate: '152.5' }, { SalSS_Grade: null, SalSS_Rate: '150' }] } }] }));
    const info = await w.api.ok(w.api.get(`/vouchers/sales-orders/${so.id}/party-info`));
    expect(info.address).toHaveLength(3);
    expect(info.address[0]).toMatch(/  Mo: .*  Contact Person : .*  Email : /);
    expect(info.address[1]).toBe('Party Group :   Gst No : 24AABCK1234F1Z5');
    expect(info.address[2]).toMatch(/^Group : Surat Debtors  Collection Person : .* Sales Person : $/);
    expect(info.grades).toEqual(['Grade : AA Rate : 152.5', 'Grade :  Rate : 150']);
    const other = await w.api.ok(w.api.get(`/vouchers/sales-orders/${so.id}/party-info?partyId=${w.outCustomer.id}`));
    expect(other.address[1]).not.toBe(info.address[1]);
  });
});
