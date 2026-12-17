/**
 * Transaction Lock as the old FrmTransactionLock: a period locked for a transaction type refuses an insert, update
 * or delete of an entry of that type dated in it (old message); other types and dates are not touched; the old
 * Save / Delete checks and messages.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('TranLock'); });
afterAll(async () => (await getApp()).close());

const MSG = 'Period has been locked. So, you can not update, delete or insert entries. Please contact your administrator.';

describe('Transaction lock', () => {
  it('locks the ticked types for the period, with the old checks', async () => {
    const line = { itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 10, rate: 150 };
    const sb = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-08-10', partyId: w.customer.id, lines: [line] }));
    const det = await w.api.ok(w.api.get('/transaction-locks/detail'));
    expect(det.types.length).toBe(175);
    expect(det.types.find((t: any) => t.id === 0)).toMatchObject({ name: 'Sale', selected: false });

    const none = await w.api.put('/transaction-locks', { start: '2026-08-01', end: '2026-08-31', types: [] });
    expect(none.status).toBe(422); expect(none.body.error.message).toBe('Please Select Any One Entry Type..!!');
    const out = await w.api.put('/transaction-locks', { start: '2026-08-01', end: '2027-04-30', types: [0] });
    expect(out.status).toBe(422); expect(out.body.error.message).toBe('Please Enter Date Between 01-04-2026 TO 31-03-2027');
    expect((await w.api.ok(w.api.put('/transaction-locks', { start: '2026-08-01', end: '2026-08-31', types: [0, 24] }))).message).toBe('Save Successfully...');

    const list = await w.api.ok(w.api.get('/transaction-locks'));
    expect(list.periods).toEqual([{ start: '2026-08-01', end: '2026-08-31', types: 2 }]);
    expect((await w.api.ok(w.api.get('/transaction-locks/detail?start=2026-08-01&end=2026-08-31'))).types.filter((t: any) => t.selected).map((t: any) => t.id).sort()).toEqual([0, 24]);

    // insert / update / delete of a sale in the period are refused; outside the period and other types are not
    const ins = await w.api.post('/vouchers/sale-bills', { date: '2026-08-12', partyId: w.customer.id, lines: [line] });
    expect(ins.status).toBe(423); expect(ins.body.error.message).toBe(MSG);
    const full = await w.api.ok(w.api.get('/vouchers/sale-bills/' + sb.id));
    const upd = await w.api.put('/vouchers/sale-bills/' + sb.id, { ...full, date: '2026-09-02', lines: [line] });
    expect(upd.status).toBe(423);
    expect((await w.api.del('/vouchers/sale-bills/' + sb.id)).status).toBe(423);
    const later = await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-09-02', partyId: w.customer.id, lines: [line] }));
    const moveIn = await w.api.put('/vouchers/sale-bills/' + later.id, { ...(await w.api.ok(w.api.get('/vouchers/sale-bills/' + later.id))), date: '2026-08-20', lines: [line] });
    expect(moveIn.status).toBe(423);
    await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-08-12', partyId: w.supplier.id, supplierBillNo: 'TL-1', lines: [{ ...line, rate: 120 }] }));

    // Delete opens the period again
    expect((await w.api.ok(w.api.del('/transaction-locks?start=2026-08-01&end=2026-08-31'))).message).toBe('Delete Successfully...');
    await w.api.ok(w.api.del('/vouchers/sale-bills/' + sb.id));
  });
});
