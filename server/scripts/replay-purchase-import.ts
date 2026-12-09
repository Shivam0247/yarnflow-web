/**
 * Replay test of Purchase Bill Import against the old software's own imports.
 *
 * Every purchase bill the old FrmImportExcelData left waiting for approval (UMIYA24 PurchaseMst.Pur_IsApporval = '0')
 * is turned back into the mill Excel rows it came from, and run through our Get Data and Save — inside a transaction
 * that is rolled back, so nothing is changed. Checked per bill:
 *   1. Get Data with the migrated copy in place marks every row YES (already in), and Save makes nothing;
 *   2. with the copy moved aside, Get Data marks every row NO, Save makes one bill, and every header and line field the
 *      old import wrote is the same (party, delivery party, broker, credit days, invoice no, dates, transporter, LR,
 *      vehicle, net amount, total weight / pcs; per line item, brand, grade, lot, cops, pcs, weight, rate, amount,
 *      challan no/date, billing document, order).
 *
 *   npx tsx scripts/replay-purchase-import.ts [limit]
 */
import { sql } from 'drizzle-orm';
import { createDb } from '../src/db/index.js';
import { checkPurchaseImport, savePurchaseImport } from '../src/services/importBills.js';
import type { Ctx } from '../src/services/context.js';

const { db, pool } = createDb();
const limit = Number(process.argv[2] ?? 100000);
class Rollback extends Error {}
const dmy = (d: string) => d.slice(0, 10).split('-').reverse().join('-');
const n = (v: unknown) => Math.round(Number(v ?? 0) * 1000) / 1000;
const s = (v: unknown) => (v == null ? '' : String(v).trim());

type Q = Record<string, any>;
const rowsOf = async (q: ReturnType<typeof sql>) => (await db.execute(q)).rows as Q[];

const old = await rowsOf(sql`
  select p."Pur_Code" code, p."Pur_Id" id, p."Pur_Invno" inv, p."Pur_NetAmt" net, p."Pur_TotWeight" wt, p."Pur_TotPCS" pcs,
         p."Pur_Crdays" cr, p."Pur_LrNo" lr, p."Pur_Date" dt, v.id vid
  from legacy_umiya24."PurchaseMst" p join vouchers v on v.legacy_code = p."Pur_Code" and v.type = 'PURCHASE_BILL'
  where p."Pur_IsApporval" = '0' and exists (select 1 from legacy_umiya24."PurchaseSubMst" s where s."PurS_Code" = p."Pur_Code" and coalesce(s."Purs_OrderId", '') <> '')
  order by p."Pur_Date", p."Pur_Code" limit ${limit}`);

const admin = (await rowsOf(sql`select id from users where role = 'ADMIN' order by id limit 1`))[0];
const tally: Record<string, number> = {};
const diffs: string[] = [];
const bump = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);

for (const b of old) {
  try {
    await db.transaction(async (tx) => {
      const [v] = (await tx.execute(sql`select v.*, t.name tname from vouchers v left join transporters t on t.id = v.transporter_id where v.id = ${b.vid}`)).rows as Q[];
      const lines = (await tx.execute(sql`
        select s."PurS_Auto" auto, s."Purs_OrderId" ord, s."PurS_Challano" ch, s."Purs_ChDate" chdt, s."PurS_Rmk" rmk, s."Purs_LrNo" lr,
               s."PurS_Cops" cops, s."PurS_SqMt_Ft" packs, s."Purs_Weight" wt, s."PurS_Rate" rate, s."PurS_Amt" amt, s."Purs_Brand" brand,
               l.lot_no, l.grade, l.brand mbrand, l.item_id, l.gst_rate, l.extra->>'orderRate' orate
        from legacy_umiya24."PurchaseSubMst" s
        left join voucher_lines l on l.voucher_id = ${b.vid} and l.legacy_code = s."PurS_Code" || '/' || s."PurS_Auto"
        where s."PurS_Code" = ${b.code} order by s."PurS_Auto"`)).rows as Q[];
      if (!lines.length) throw new Error('no lines');
      const [fy] = (await tx.execute(sql`select id from financial_years where company_id = ${v.company_id} and ${v.date}::date between start_date and end_date`)).rows as Q[];
      const [co] = (await tx.execute(sql`select coalesce(master_company_id, id) mc, (select start_date from financial_years where id = ${fy.id}) sd from companies where id = ${v.company_id}`)).rows as Q[];
      const ctx: Ctx = { db: tx, userId: admin.id, role: 'ADMIN', companyId: v.company_id, fyId: fy.id, mcId: co.mc, period: String(co.sd) < '2024-04-01' ? 20 : 24 };
      const sheet = lines.map((l) => ({
        Agent_Name: 'MILL', Int_Ref_Excise_Invoice_No: s(b.inv), Challan_ref: s(l.ch), Challan_date: l.chdt ? dmy(String(l.chdt)) : dmy(String(b.dt)),
        Order_ref: s(l.ord), Billing_document: s(l.rmk), LR_No: s(l.lr), Transporter_Name: s(v.tname), Vehicle_No: s(v.vehicle_no),
        Batch_Ref: s(l.lot_no), Grade: s(l.grade), Cops: n(l.cops), No_Of_Packs: n(l.packs), Quantity: n(l.wt), Rate: n(l.rate), Net_Amount: n(l.amt)
      }));

      // 1. the migrated copy in place: every row YES, Save makes nothing
      const c1 = await checkPurchaseImport(ctx, { rows: sheet });
      if (!c1.rows.every((r) => r.Yes_No === 'YES')) { diffs.push(`${b.id}: not all YES with the bill in`); bump('yes-mismatch'); }
      const s1 = await savePurchaseImport(ctx, { bookId: v.book_id, rows: sheet });
      if (s1.bills.length) { diffs.push(`${b.id}: saved again`); bump('saved-again'); }

      // 2. copy moved aside: NO, one bill, the same as the old import wrote
      await tx.execute(sql`update vouchers set ref_no = ref_no || '#replay' where id = ${b.vid}`);
      const c2 = await checkPurchaseImport(ctx, { rows: sheet });
      if (!c2.rows.every((r) => r.Yes_No === 'NO')) { diffs.push(`${b.id}: not all NO with the bill aside`); bump('no-mismatch'); }
      const s2 = await savePurchaseImport(ctx, { bookId: v.book_id, rows: sheet });
      if (s2.bills.length !== 1) { diffs.push(`${b.id}: ${s2.bills.length} bills made`); bump('bill-count'); throw new Rollback(); }
      const [nv] = (await tx.execute(sql`select * from vouchers where id = ${s2.bills[0].id}`)).rows as Q[];
      const nl = (await tx.execute(sql`select * from voucher_lines where voucher_id = ${nv.id} order by line_no, id`)).rows as Q[];
      const d: string[] = [];
      const eq = (what: string, a: unknown, e: unknown) => { if (s(a) !== s(e)) d.push(`${what}: ${s(a)} ≠ old ${s(e)}`); };
      eq('status', nv.status, 'PENDING_APPROVAL');
      for (const k of ['party_id', 'delivery_party_id', 'broker_id', 'transporter_id', 'vehicle_no', 'date', 'ref_date']) eq(k, nv[k], v[k]);
      eq('ref_no', nv.ref_no, b.inv); eq('credit_days', n(nv.credit_days), n(b.cr)); eq('lr_no', s(nv.lr_no), s(b.lr));
      eq('net_amount', n(nv.net_amount), n(b.net)); eq('total_weight', n(nv.total_weight), n(b.wt)); eq('total_pcs', n(nv.total_pcs), n(b.pcs));
      eq('tax', n(nv.cgst_amount) + n(nv.sgst_amount) + n(nv.igst_amount), 0);
      const led = (await tx.execute(sql`select count(*)::int c from ledger_entries where voucher_id = ${nv.id}`)).rows[0] as Q;
      eq('ledger rows', led.c, 0);
      eq('lines', nl.length, lines.length);
      nl.forEach((x, i) => {
        const o = lines[i]; if (!o) return;
        eq(`L${i + 1} item`, x.item_id, o.item_id); eq(`L${i + 1} brand`, s(x.brand), s(o.mbrand)); eq(`L${i + 1} grade`, x.grade, o.grade);
        eq(`L${i + 1} lot`, s(x.lot_no), s(o.lot_no)); eq(`L${i + 1} cops`, n(x.cops), n(o.cops)); eq(`L${i + 1} pcs`, n(x.pcs), n(o.packs));
        eq(`L${i + 1} weight`, n(x.weight), n(o.wt)); eq(`L${i + 1} rate`, n(x.rate), n(o.rate)); eq(`L${i + 1} amount`, n(x.amount), n(o.amt));
        eq(`L${i + 1} challan`, s(x.challan_no), s(o.ch)); eq(`L${i + 1} billing doc`, s(x.remark1), s(o.rmk)); eq(`L${i + 1} gst`, n(x.gst_rate), n(o.gst_rate));
        eq(`L${i + 1} order`, s(x.extra?.orderId), s(o.ord)); eq(`L${i + 1} order rate`, n(x.extra?.orderRate), n(o.orate));
      });
      if (d.length) { bump('field-diff'); diffs.push(`${b.id}: ${d.slice(0, 6).join('; ')}${d.length > 6 ? ` (+${d.length - 6})` : ''}`); }
      else bump('same');
      throw new Rollback();
    });
  } catch (e) {
    if (e instanceof Rollback) continue;
    const m = (e as Error).message.split('\n')[0];
    bump('error: ' + m.replace(/[:]\s.*$/, ''));
    diffs.push(`${b.id}: ERROR ${m}`);
  }
}
console.log(JSON.stringify({ bills: old.length, tally }, null, 1));
const byKind = new Map<string, string[]>();
for (const x of diffs) { const k = x.replace(/^[^:]*: /, '').replace(/[0-9.,/-]+/g, '#').slice(0, 70); byKind.set(k, [...(byKind.get(k) ?? []), x]); }
for (const [k, v] of [...byKind.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 25)) console.log(v.length, '×', v[0]);
await pool.end();
