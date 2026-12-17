/**
 * Account ledger reports (Multiple / Group wise / Account confirmation): the same opening, entries, totals and
 * closing as the Ledger for the account; a group gives every account of it with entries; Transactional Party.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, makeWorld, type World } from './helpers.js';

let w: World;
beforeAll(async () => {
  w = await makeWorld('LedgerReports');
  await w.api.ok(w.api.post('/vouchers/sale-bills', { date: '2026-06-01', partyId: w.customer.id, lines: [{ itemId: w.item.id, lotNo: 'L1', grade: 'A+', qty: 100, rate: 180 }] }));
});
afterAll(async () => (await getApp()).close());
const q = (x: Record<string, unknown>) => new URLSearchParams(Object.entries(x).map(([k, v]) => [k, String(v)])).toString();

describe('ledger reports', () => {
  it('matches the ledger and selects by account or group', async () => {
    const led = await w.api.ok(w.api.get(`/reports/ledger/${w.customer.id}?from=2026-04-01&to=2027-03-31`));
    const meta = await w.api.ok(w.api.get('/ledger-reports/meta'));
    expect(meta.formats.confirm).toEqual(['Account Confirmation Ledger Details', 'Account Confirmation Ledger Summary', 'Account Confirmation TDS 194Q']);
    const d = await w.api.ok(w.api.get('/ledger-reports/data?' + q({ from: '2026-04-01', to: '2027-03-31', accounts: w.customer.id, companies: w.company.id })));
    const a = d.accounts[0];
    expect(a.debit).toBe(led.totalDebit); expect(a.credit).toBe(led.totalCredit);
    expect(Math.abs(a.closing)).toBe(led.closing);
    expect(a.entries.length).toBe(led.entries.filter((e: any) => e.debit !== e.credit).length);
    expect(a.entries.at(-1).balance).toBe(a.closing);
    const g = await w.api.ok(w.api.get('/ledger-reports/data?' + q({ from: '2026-04-01', to: '2027-03-31', groups: a.groupId, companies: w.company.id, detail: 0 })));
    expect(g.accounts.map((x: any) => x.id)).toContain(w.customer.id);
    const none = await w.api.ok(w.api.get('/ledger-reports/data?' + q({ from: '2026-07-01', to: '2027-03-31', accounts: w.customer.id, companies: w.company.id, onlyTxn: 1 })));
    expect(none.accounts).toEqual([]);
    expect((await w.api.get('/ledger-reports/data?' + q({ from: '2026-04-01', to: '2027-03-31', companies: w.company.id }))).status).toBe(422);
  });
});
