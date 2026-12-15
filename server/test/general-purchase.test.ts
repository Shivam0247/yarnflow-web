/**
 * General Purchase Bill as the old FrmPlyPurchaseBill (Ftype GENPUR): the transpoter's purchase bills not yet charged
 * ('Pending Purchase Bill List For Selected Transpoter'), the party's defaults (last debit account, the book's last
 * item, T.D.S. % / account), Qty. and Weight apart, TDS posted to the T.D.S. account.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, postingsOf, type World } from './helpers.js';

let w: World;
beforeAll(async () => { w = await makeWorld('GenPur'); });
afterAll(async () => (await getApp()).close());

describe('general purchase of a transpoter', () => {
  it('lists the transpoter purchase bills, charges them once, posts TDS to its account', async () => {
    const mk = (body: any) => w.api.ok(w.api.post('/masters/accounts', body));
    const tp = await mk({ name: 'Navkar Roadlines(TRANSPOTER)', groupId: w.g('Yarn Mills'), kind: 'SUPPLIER', transporterId: w.transporter.id });
    const tdsAcc = await mk({ name: 'TDS PAYABLE 94C', groupId: w.g('Indirect Expenses'), kind: 'EXPENSE' });
    const pb = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-09-20', partyId: w.localSupplier.id, refNo: 'TR/1', transporterId: w.transporter.id,
      lines: [{ itemId: w.item.id, lotNo: 'TR1', grade: 'A', brand: 'Reliance', qty: 1000, rate: 150, challanNo: 'CH-9', pcs: 16 }] }));
    const list = async () => (await w.api.ok(w.api.get(`/general-purchases/transporter-lines?partyId=${tp.id}&to=2026-09-30`))) as any[];
    const line = (await list()).find((l) => l.voucherId === pb.id);
    expect(line).toMatchObject({ number: pb.number, weight: 1000, challanNo: 'CH-9', lotNo: 'TR1', brand: 'Reliance', pcs: 16 });
    // not before the bill's date
    expect((await w.api.ok(w.api.get(`/general-purchases/transporter-lines?partyId=${tp.id}&to=2026-09-19`))).some((l: any) => l.voucherId === pb.id)).toBe(false);

    const gp = await w.api.ok(w.api.post('/vouchers/general-purchases', { date: '2026-09-25', partyId: tp.id, refNo: 'NR/55', refDate: '2026-09-25', tdsRate: 2,
      extra: { gstTranType: 'B2B', tdsAccountId: String(tdsAcc.id), tdsSection: '94C' },
      lines: [{ itemId: w.service.id, accountId: w.expense.id, qty: 1000, weight: 980, rate: 2, gstRate: 0, challanNo: 'CH-9', extra: { genPurLineId: String(line.lineId), genPurNo: pb.number } }] }));
    expect(gp.netAmount).toBe(2000);
    expect(gp.tdsAmount).toBe(40);
    expect(gp.lines[0].weight).toBe(980);
    const post = await postingsOf(w.db, gp.id);
    expect(post.find((e) => e.account === 'Office Rent')!.debit).toBe(2000);
    expect(post.find((e) => e.account === 'TDS PAYABLE 94C')!.credit).toBe(40);
    // charged: off the list, back when the general purchase goes
    expect((await list()).some((l) => l.lineId === line.lineId)).toBe(false);
    expect((await w.api.ok(w.api.get(`/general-purchases/transporter-lines?partyId=${tp.id}&to=2026-09-30&exceptId=${gp.id}`))).some((l: any) => l.lineId === line.lineId)).toBe(true);
    // the party's defaults on Enter
    const d = await w.api.ok(w.api.get(`/general-purchases/party-defaults?partyId=${tp.id}&bookId=${gp.bookId}`));
    expect(d).toMatchObject({ accountId: w.expense.id, itemId: w.service.id, tdsRate: 2, tdsAccountId: tdsAcc.id, tdsSection: '94C' });
    await w.api.ok(w.api.del(`/vouchers/general-purchases/${gp.id}`));
    expect((await list()).some((l) => l.lineId === line.lineId)).toBe(true);
  });
});
