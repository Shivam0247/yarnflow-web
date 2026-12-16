/**
 * Payment Followup as the old FrmPaymentFollowupList / Entry: the list is the parties with a ledger balance above 0,
 * with the last follow-up of the Status and the Due Days of the oldest pending bill; an entry needs the user, party,
 * description and next date (old messages); the count is the party's open follow-ups; Close / Open; delete.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World; let bill: any;
beforeAll(async () => {
  w = await makeWorld('PayFollowup');
  bill = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-06-01', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 180 }] }));
});
afterAll(async () => (await getApp()).close());

const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();

describe('Payment Followup', () => {
  it('lists the party, saves follow-ups with the old checks and count, closes, opens and deletes', async () => {
    const list = async (status = 'OPEN') => (await w.api.ok(w.api.get('/payment-followups/list?' + q({ status, group: 'Sale', companyWise: 1 })))).rows;
    const row = (await list()).find((r: any) => r.partyId === w.customer.id);
    expect(row).toBeTruthy();
    expect(row.legBal).toBeGreaterThan(0);
    expect(row.flId).toBeNull();
    const days = Math.round((Date.parse(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)) - Date.parse('2026-06-01')) / 86400000);
    expect(row.dueDays).toBe(days);

    const meta = await w.api.ok(w.api.get('/payment-followups/meta?' + q({ partyId: w.customer.id })));
    expect(meta.done).toBe(0);
    const body = { partyId: w.customer.id, date: '2026-12-01', description: 'payment next week', userId: meta.userId, nextDays: 7, nextDate: '2026-12-08', status: 'OPEN' };
    for (const [k, msg] of [['userId', 'Please Enter User'], ['partyId', 'Please Enter Party'], ['description', 'Please Enter Description'], ['nextDate', 'Please Enter Next Followup Date']] as const) {
      const r = await w.api.post('/payment-followups', { ...body, [k]: k === 'description' ? '' : null });
      expect(r.status).toBe(422); expect(JSON.stringify(r.body)).toContain(msg);
    }
    const a = await w.api.ok(w.api.post('/payment-followups', body));
    const b = await w.api.ok(w.api.post('/payment-followups', { ...body, date: '2026-12-08', description: 'cheque on 15th', nextDate: '2026-12-15' }));
    expect(b.no).toBe(a.no + 1);
    const ob = await w.api.ok(w.api.get('/payment-followups/' + b.id));
    expect(ob).toMatchObject({ countNo: 2, done: 2, status: 'OPEN', description: 'cheque on 15th' });
    expect(ob.history.map((x: any) => x.no)).toEqual([a.no, b.no]);
    // the list shows the last open one
    expect((await list()).find((r: any) => r.partyId === w.customer.id)).toMatchObject({ flId: b.id, lastDesc: 'cheque on 15th', nextDate: '2026-12-15' });

    // Close (F5): saved with Status CLOSE and a close date; the list of OPEN then shows the earlier one
    await w.api.ok(w.api.put('/payment-followups/' + b.id, { ...body, date: '2026-12-08', description: 'cheque on 15th', nextDate: '2026-12-15', status: 'CLOSE', closeDate: '2026-12-16' }));
    expect((await list()).find((r: any) => r.partyId === w.customer.id).flId).toBe(a.id);
    expect((await list('CLOSE')).find((r: any) => r.partyId === w.customer.id)).toMatchObject({ flId: b.id });
    expect((await w.api.ok(w.api.get('/payment-followups/' + b.id))).closeDate).toBe('2026-12-16');
    // Open (F2)
    const op = await w.api.ok(w.api.post('/payment-followups/' + b.id + '/open', {}));
    expect(op.message).toBe('Follow Up Open Sucessfully...');
    expect(await w.api.ok(w.api.get('/payment-followups/' + b.id))).toMatchObject({ status: 'OPEN', closeDate: null });

    await w.api.ok(w.api.del('/payment-followups/' + b.id));
    expect((await w.api.get('/payment-followups/' + b.id)).status).toBe(404);
    expect(bill.id).toBeTruthy();
  });
});
