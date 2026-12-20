/**
 * The old order Show Record list (FrmPendingPurOrder): its columns from the order lines, Order Hold back to approval,
 * Cancel also after part dispatch, and the bottom panel "Delivery Details Agints Order No" (schedules of the order).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('OrderListOld'); });
afterAll(async () => (await getApp()).close());

describe('old order list', () => {
  it('holds, lists and cancels an order as the old list', async () => {
    const so = await w.api.ok(w.api.post('/vouchers/sales-orders', { date: '2026-10-01', partyId: w.customer.id, deliveryPartyId: w.smallCustomer.id, remark: 'R1', lines: [{ itemId: w.item.id, qty: 500, rate: 150, remark1: 'F1' }] }));
    if (so.status === 'PENDING_APPROVAL') await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/actions/approve', { reason: 'ok' }));
    const reg = await w.api.ok(w.api.get('/vouchers/sales-orders?view=lines&fields=id,number,deliveryPartyName,remark,remark1,collectionPersonName,freightPct,itemCode'));
    const row = reg.data.find((r: any) => r.id === so.id);
    expect(row).toMatchObject({ remark: 'R1', remark1: 'F1', freightPct: 0 });
    expect(row.deliveryPartyName).toBeTruthy();
    // Order Hold → back to approval; Order Approval → open again
    expect((await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/actions/hold'))).status).toBe('PENDING_APPROVAL');
    expect((await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/actions/approve', { reason: 'Order Approval' }))).status).toBe('OPEN');
    // a schedule against it shows in the bottom panel
    const full = await w.api.ok(w.api.get('/vouchers/sales-orders/' + so.id));
    const ds = await w.api.post('/vouchers/dispatch-schedules', { date: '2026-10-03', partyId: w.customer.id, refNo: so.number, lines: [{ itemId: w.item.id, qty: 100, rate: 150, pcs: 4, lotNo: 'L1', grade: 'A+', orderLineId: full.lines[0].id }] });
    const dd = await w.api.ok(w.api.get('/vouchers/sales-orders/' + so.id + '/delivery-details'));
    expect(dd.title).toBe('Delivery Details Agints Order No : ' + String(so.number).replace(/\/\d{2}-\d{2}$/, ''));
    expect(ds.status).toBeLessThan(300);
    expect(dd.rows.length).toBe(1);
    expect(dd.rows[0]).toMatchObject({ boxes: 4, qty: 100, lot: 'L1' });
    // Cancel after part dispatch: as the old list, the order goes to CANCEL
    expect((await w.api.ok(w.api.post('/vouchers/sales-orders/' + so.id + '/actions/cancel'))).status).toBe('CANCELLED');
  });
});
