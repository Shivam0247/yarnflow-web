/**
 * Replay test of the bank receipt / payment Add/Less against the old software's own entries.
 *
 * Every old receipt / payment that booked Add/Less (UMIYA24 RecJVMst) is entered again through our save — its party,
 * bank, amount, bill adjustments (RecSubBilladjustMst) and Add/Less rows (RecJVMst: account, amount, D / C, G.S.T. %,
 * Not On Account?) — inside a transaction that is rolled back, after the migrated copy and its notes are taken out.
 * Checked per receipt, against what the old software wrote:
 *   - one note per Add/Less row, a credit note for C and a debit note for D (old JVMst CRNT / DBNT);
 *   - each note's ledger postings, account by account, the same as the old note's (migrated ledger entries);
 *   - each note's adjustment on its bill the same as the old JVBillAdustMst (amount and sign);
 *   - the receipt's own postings and bill adjustments the same as the migrated receipt's;
 *   - every bill touched left with the same pending amount as before.
 *
 *   npx tsx scripts/replay-receipt-notes.ts [limit]
 */
import { sql } from 'drizzle-orm';
import { createDb } from '../src/db/index.js';
import { updateDoc } from '../src/services/documents.js';
import { TYPES } from '../src/services/types.js';
import type { Ctx } from '../src/services/context.js';

const { db, pool } = createDb();
const limit = Number(process.argv[2] ?? 100000);
class Rollback extends Error {}
type Q = Record<string, any>;
const n2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

const recs = (await db.execute(sql`
  select v.id, v.type, v.number, v.company_id, v.date, v.party_id, v.bank_account_id, v.amount, v.mode, v.instrument_no, v.book_id, v.extra
  from vouchers v
  where v.type in ('RECEIPT', 'PAYMENT') and jsonb_typeof(v.extra->'deductions') = 'array'
    ${process.env.ONLY ? sql`and v.number in ${sql.raw('(' + process.env.ONLY.split(',').map((x) => `'${x}'`).join(',') + ')')}` : sql``}
    and v.legacy_code in (select "RecJV_Code" from legacy_umiya24."RecJVMst")
  order by v.date desc, v.id desc limit ${limit}`)).rows as Q[];

const admin = (await db.execute(sql`select id from users where role = 'ADMIN' order by id limit 1`)).rows[0] as Q;
const tally: Record<string, number> = {};
const diffs: string[] = [];
const bump = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);

/** ledger postings of documents, net per account name */
async function net(tx: any, ids: number[], on?: string) {
  if (!ids.length) return {} as Record<string, number>;
  const r = (await tx.execute(sql`select a.name, sum(e.debit - e.credit) as n from ledger_entries e join accounts a on a.id = e.account_id
    where e.voucher_id in ${sql.raw('(' + ids.join(',') + ')')} ${on ? sql`and e.date = ${on}` : sql``} and coalesce(e.narration, '') <> 'From Year End Process' group by a.name`)).rows as Q[];
  return Object.fromEntries(r.filter((x) => Math.abs(Number(x.n)) > 0.004).map((x) => [x.name, n2(x.n)]));
}
const same = (a: Record<string, number>, b: Record<string, number>) => {
  const k = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...k].filter((x) => Math.abs((a[x] ?? 0) - (b[x] ?? 0)) > 0.011).map((x) => `${x} ${a[x] ?? 0} ≠ old ${b[x] ?? 0}`);
};

let done = 0;
for (const r of recs) {
  if (++done % 100 === 0) console.error(`… ${done} / ${recs.length}`, JSON.stringify(tally));
  try {
    await db.transaction(async (tx) => {
      const [fy] = (await tx.execute(sql`select id from financial_years where company_id = ${r.company_id} and ${r.date}::date between start_date and end_date`)).rows as Q[];
      const [co] = (await tx.execute(sql`select coalesce(master_company_id, id) mc from companies where id = ${r.company_id}`)).rows as Q[];
      const per = (await tx.execute(sql`select ledger_period p from vouchers where id = ${r.id}`)).rows[0] as Q;
      const ctx: Ctx = { db: tx as never, userId: admin.id, role: 'ADMIN', companyId: r.company_id, fyId: fy.id, mcId: co.mc, period: Number(per.p) };
      const def = r.type === 'RECEIPT' ? TYPES.RECEIPT : TYPES.PAYMENT;
      const old = (r.extra?.deductions ?? []) as Q[];
      const jvCodes = [...new Set(old.map((d) => String(d.Rec_JV)))];
      // the migrated notes (old JVMst rows of the receipt) and their postings / bill adjustments
      const oldNotes = (await tx.execute(sql`select id, type, split_part(legacy_code, '/', 1) as code from vouchers
        where company_id = ${r.company_id} and type in ('CREDIT_NOTE', 'DEBIT_NOTE') and split_part(legacy_code, '/', 1) in ${sql.raw('(' + jvCodes.map((c) => `'${c}'`).join(',') + ')')}`)).rows as Q[];
      const oldNoteIds = oldNotes.map((x) => Number(x.id));
      const oldNet = await net(tx, oldNoteIds, String(r.date).slice(0, 10));
      const oldRecNet = await net(tx, [r.id]);
      const oldAlloc = (await tx.execute(sql`select bill_id, sum(amount) a from bill_allocations where voucher_id in ${sql.raw('(' + [r.id, ...oldNoteIds].join(',') + ')')} group by bill_id`)).rows as Q[];
      const bills = (await tx.execute(sql`select bill_id, amount from bill_allocations where voucher_id = ${r.id}`)).rows as Q[];
      const billIds = [...new Set([...bills.map((b) => Number(b.bill_id)), ...oldAlloc.map((b) => Number(b.bill_id))])];
      const pendBefore = billIds.length ? (await tx.execute(sql`select v.id, v.net_amount - coalesce((select sum(a.amount) from bill_allocations a where a.bill_id = v.id and a.ledger_period = ${ctx.period} and a.kind is distinct from 'PENDING'), 0) p from vouchers v where v.id in ${sql.raw('(' + billIds.join(',') + ')')}`)).rows as Q[] : [];
      // the Add/Less rows in our terms
      const billOf = async (code: string, no: string) => ((await tx.execute(sql`select id from vouchers where company_id = ${r.company_id} and split_part(legacy_code, '/', 1) = ${code} and type not in ('RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL')
        order by (id in (select bill_id from bill_allocations where voucher_id = ${r.id})) desc, (number = ${no}) desc, (ledger_period = ${ctx.period}) desc, (net_amount <> 0) desc, id desc limit 1`)).rows[0] as Q)?.id;
      const accOf = async (code: string) => ((await tx.execute(sql`select id from accounts where company_id = ${ctx.mcId} and legacy_code = ${code} limit 1`)).rows[0] as Q)?.id;
      const deductions = [];
      for (const d of old) {
        const billId = await billOf(String(d.RecJV_BillCode), String(d.Rec_Bill ?? ''));
        const accountId = await accOf(String(d.RecJV_AcCode));
        if (!billId || !accountId) throw new Error(`unresolved ${!billId ? 'bill ' + d.RecJV_BillCode : 'account ' + d.RecJV_AcCode}`);
        deductions.push({ billId: Number(billId), accountId: Number(accountId), amount: Number(d.RecJV_Amt), dc: String(d.RecJV_DCType) as 'C' | 'D', gstRate: Number(d.RecJV_GstSlab) || 0, notOnAccount: String(d.RecJv_IsOnAccount) !== '0', per: Number(d.RecJV_Per) || null, qty: Number(d.RecJV_Qty) || null });
      }
      // open the migrated receipt and save it again, as a user would (its old notes go and are made again)
      const out = (await updateDoc(ctx, def, r.id, {
        bookId: r.book_id, date: String(r.date).slice(0, 10), partyId: r.party_id, bankAccountId: r.bank_account_id, mode: r.mode, instrumentNo: r.instrument_no,
        amount: Number(r.amount), allocations: bills.filter((b) => Number(b.amount) > 0).map((b) => ({ billId: Number(b.bill_id), amount: Number(b.amount) })), deductions
      })) as Q;
      const made = (await tx.execute(sql`select id, type from vouchers where extra->>'fromVoucherId' = ${String(out.id)} order by id`)).rows as Q[];
      const d: string[] = [];
      if (made.length !== old.length) d.push(`${made.length} notes ≠ old ${old.length}`);
      const types = (xs: Q[]) => xs.map((x) => x.type).sort().join(',');
      if (types(made) !== types(oldNotes.filter((x) => true))) d.push(`note types ${types(made)} ≠ old ${types(oldNotes)}`);
      // an old note the old software never posted (no AccountLedger rows; "Ledger Details not save") is compared on
      // its bill adjustment only
      if (made.some((x) => oldNoteIds.includes(Number(x.id)))) d.push('old note kept');
      const unposted = (await tx.execute(sql`select count(*)::int c from legacy_umiya24."AccountLedger" where "Code" in ${sql.raw('(' + jvCodes.map((c) => `'${c}'`).join(',') + ')')}`)).rows[0] as Q;
      if (Number(unposted.c) === 0) bump('old note never posted');
      else d.push(...same(await net(tx, made.map((x) => Number(x.id)), String(r.date).slice(0, 10)), oldNet).map((x) => 'note ' + x));
      d.push(...same(await net(tx, [out.id]), oldRecNet).map((x) => 'receipt ' + x));
      const newAlloc = (await tx.execute(sql`select bill_id, sum(amount) a from bill_allocations where voucher_id in ${sql.raw('(' + [out.id, ...made.map((x) => Number(x.id))].join(',') + ')')} group by bill_id`)).rows as Q[];
      for (const b of billIds) {
        const a = n2(newAlloc.find((x) => Number(x.bill_id) === b)?.a), e = n2(oldAlloc.find((x) => Number(x.bill_id) === b)?.a);
        if (Math.abs(a - e) > 0.011) d.push(`bill ${b} settled ${a} ≠ old ${e}`);
      }
      const pendAfter = billIds.length ? (await tx.execute(sql`select v.id, v.net_amount - coalesce((select sum(a.amount) from bill_allocations a where a.bill_id = v.id and a.ledger_period = ${ctx.period} and a.kind is distinct from 'PENDING'), 0) p from vouchers v where v.id in ${sql.raw('(' + billIds.join(',') + ')')}`)).rows as Q[] : [];
      for (const p of pendBefore) { const q = pendAfter.find((x) => Number(x.id) === Number(p.id)); if (!q || Math.abs(n2(q.p) - n2(p.p)) > 0.011) d.push(`bill ${p.id} pending ${n2(q?.p)} ≠ ${n2(p.p)}`); }
      if (d.length) { bump('diff'); diffs.push(`${r.number}: ${d.slice(0, 5).join('; ')}`); } else bump('same');
      throw new Rollback();
    });
  } catch (e) {
    if (e instanceof Rollback) continue;
    const m = (e as Error).message.split('\n')[0];
    bump('error: ' + m.replace(/[0-9₹.,/-]+/g, '#').slice(0, 80));
    diffs.push(`${r.number}: ERROR ${m}`);
  }
}
console.log(JSON.stringify({ receipts: recs.length, tally }, null, 1));
const byKind = new Map<string, string[]>();
for (const x of diffs) { const k = x.replace(/^[^:]*: /, '').replace(/[0-9.,/-]+/g, '#').slice(0, 60); byKind.set(k, [...(byKind.get(k) ?? []), x]); }
for (const [, v] of [...byKind.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 25)) console.log(v.length, '×', v[0]);
await pool.end();
