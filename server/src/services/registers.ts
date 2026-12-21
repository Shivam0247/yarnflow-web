/**
 * The old Report Selection registers (Reports › Registers / Outstanding / Stock / Order & dispatch), as on-screen
 * grids with totals, grouping, Excel and print. Each register reads the same data the old views did:
 *  - Sales / purchase register (SaleRegister / PurReg): details (bill lines), summary (bills), daily, monthly, party-wise
 *  - Journals, Bank book / Cash book (CASH_BANK_LEDGER on the LEDGER view), TDS / TCS, Interest calculation
 *    (Outstanding_InterestBase), Bank CC/OD (daily balances), Monthly / yearly, All GST (GSTR-1 / purchases / HSN)
 *  - Outstanding bill wise, FIFO, FIFO monthly, party wise summary, aging wise
 *  - Stock ledger item wise, item group wise summary, stock pivot
 *  - Sales / purchase order register, dispatch register
 * Every register takes From / To and the companies of the group (the selected company by default).
 */
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { unprocessable } from '../lib/errors.js';
import { type Ctx } from './context.js';
import { listSaved } from './savedQueries.js';

type Row = Record<string, unknown>;
export interface Col { k: string; l: string; t?: 'n' | 'q' | 'd' | 'i' | 'p'; sum?: boolean }
interface Out { cols: Col[]; rows: Row[]; group?: string; note?: string }
interface F { booksFrom: string; from: string; to: string; cos: number[]; format: string; choice: string; partyId?: number; rate: number; ctx: Ctx }

const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const list = (a: number[]) => sql.raw('(' + a.join(',') + ')');
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : null);

/** old Choice (BookListMst) → document types */
const SP_TYPES: Record<string, [string, string[]]> = {
  SAL: ['Sale', ['SALE_BILL']], SALRTN: ['Sale return', ['SALE_RETURN']], GENSAL: ['General sale', ['GENERAL_SALE']], GENSALRTN: ['General sale return', ['GENERAL_SALE_RETURN']], GENPURRTN: ['General purchase return', ['GENERAL_PURCHASE_RETURN']],
  PUR: ['Purchase', ['PURCHASE_BILL']], AUTPUR: ['Auto purchase (sale return)', ['PURCHASE_BILL']], PURRTN: ['Purchase return', ['PURCHASE_RETURN']], GENPUR: ['General purchase', ['GENERAL_PURCHASE']]
};
const SALE_OS = ['SALE_BILL', 'GENERAL_SALE', 'DEBIT_NOTE', 'INTEREST_DEBIT_NOTE'];
const TYPE_L: Record<string, string> = { SALE_BILL: 'Sale', SALE_RETURN: 'Sale return', GENERAL_SALE: 'General sale', PURCHASE_BILL: 'Purchase', PURCHASE_RETURN: 'Purchase return', GENERAL_PURCHASE: 'General purchase', GENERAL_SALE_RETURN: 'General sale return', GENERAL_PURCHASE_RETURN: 'General purchase return',
  RECEIPT: 'Receipt', PAYMENT: 'Payment', RECEIPT_RETURN: 'Receipt return', PAYMENT_RETURN: 'Payment return', JOURNAL: 'Journal', DEBIT_NOTE: 'Debit note', CREDIT_NOTE: 'Credit note', INTEREST_DEBIT_NOTE: 'Interest debit note',
  CONTRA: 'Contra', SALES_ORDER: 'Sales order', PURCHASE_ORDER: 'Purchase order', DISPATCH_SCHEDULE: 'Dispatch schedule', OPENING_BALANCE: 'Opening', PENDING_ADJUSTMENT: 'Pending adjustment' };
const tl = (t: unknown) => TYPE_L[String(t)] ?? String(t ?? '');
const typesIn = (a: string[]) => sql.raw('(' + a.map((x) => `'${x}'`).join(',') + ')');

/** the registers: [key, name, formats, choices?, saved query types (old RegisterReportsMst formats)] */
export const REGISTERS: { key: string; name: string; formats: string[]; choices?: [string, string][]; saved?: string[]; rate?: boolean }[] = [
  { key: 'all', name: 'All register', formats: ['All Vouchers', 'Type Wise Summary'] },
  { key: 'salpur', name: 'Sales purchase register', formats: ['Details Register', 'Summary Register', 'Daily Register', 'Monthly Register', 'Party Wise Summary', 'Item Wise Summary'],
    choices: Object.entries(SP_TYPES).map(([k, v]) => [k, v[0]]), saved: ['SALES REPORT', 'PURCHASE REPORT', 'SALES RETURN REPORT', 'PURCHASE RETURN REPORT'] },
  { key: 'journal', name: 'Journals register', formats: ['Journal Register', 'Voucher Summary'], choices: [['ALL', 'All'], ['JOURNAL', 'Journal'], ['DEBIT_NOTE', 'Debit note'], ['CREDIT_NOTE', 'Credit note'], ['INTEREST_DEBIT_NOTE', 'Interest debit note'], ['CONTRA', 'Contra']],
    saved: ['JOURNAL REGISTER', 'DEBIT NOTE REGISTER', 'CREDIT NOTE REGISTER'] },
  { key: 'bank', name: 'Bank register', formats: ['Bank Book', 'Collection Report', 'Payment Report', 'Bank Summary'], saved: ['BANK REPORT'] },
  { key: 'cash', name: 'Cash register', formats: ['Cash Book', 'Cash Summary'], saved: ['CASH REPORT'] },
  { key: 'interest', name: 'Interest calculation register', formats: ['Interest Bill Wise', 'Interest Party Wise'], rate: true },
  { key: 'ccod', name: 'Bank CC/OD report', formats: ['Daily Balance With Interest', 'Monthly Interest'], rate: true },
  { key: 'tds', name: 'TDS/TCS register', formats: ['TDS Report', 'TDS PartyWise Register', 'TCS Report', 'TCS PartyWise Register'] },
  { key: 'monthly', name: 'Monthly/yearly register', formats: ['Monthly Register', 'Yearly Register'] },
  { key: 'gst', name: 'All GST register', formats: ['GSTR-1 B2B', 'GSTR-1 B2C Summary', 'GSTR-1 Credit/Debit Notes', 'HSN Summary (Sales)', 'Purchase (Inward) B2B', 'HSN Summary (Purchase)', 'GST Rate Wise Summary'] },
  { key: 'osbill', name: 'Outstanding bill wise', formats: ['Bill Wise Outstanding', 'Due Date Wise Outstanding'] },
  { key: 'osfifo', name: 'FIFO outstanding', formats: ['FIFO Outstanding'] },
  { key: 'osfifom', name: 'FIFO monthly outstanding', formats: ['FIFO Monthly Outstanding'] },
  { key: 'osparty', name: 'Party wise summary', formats: ['Outstanding Partywise Summary', 'PartyGroupwise Outstanding Summary', 'Broker Wise Outstanding Summary'] },
  { key: 'osaging', name: 'Aging Report (Outstanding)', formats: ['Party Wise', 'Broker Wise', 'Party Group Wise', 'Sales Person Wise', 'Collection Person Wise', 'Broker + Party Wise', 'Sales Person + Party Wise', 'Collection Person + Party Wise', 'Collection Person + Party Group Wise', 'Broker + Party Group Wise', 'Sales Person + Party Group Wise'] },
  { key: 'stkled', name: 'Stock ledger item wise', formats: ['Stock Ledger Item Wise', 'Stock Ledger Lot Wise'] },
  { key: 'stkgrp', name: 'Item group wise summary', formats: ['Item Group Wise Summary', 'Item Wise Summary'] },
  { key: 'trdstk', name: 'Trading stock', formats: ['Item + Brand + Grade Wise', 'Item Wise', 'Item + Brand + Grade + Lot Wise'] },
  { key: 'stkpivot', name: 'Stock pivot', formats: ['Item × Grade', 'Item × Godown', 'Item × Lot'] },
  { key: 'soreg', name: 'Sales order register', formats: ['Order Details Register', 'Order Summary Register', 'Pending Order Register'], saved: ['ORDER REPORT'] },
  { key: 'poreg', name: 'Purchase order register', formats: ['Order Details Register', 'Order Summary Register', 'Pending Order Register'], saved: ['ORDER REPORT'] },
  { key: 'dispreg', name: 'Dispatch register', formats: ['Dispatch Details Register', 'Dispatch Party Wise Summary', 'Pending Bill (Not Billed)'], saved: ['DISPATCH REPORT'] },
  { key: 'mis', name: 'MIS report', formats: [], saved: ['SALES REPORT', 'PURCHASE REPORT', 'ORDER REPORT', 'BANK REPORT', 'CASH REPORT', 'DISPATCH REPORT', 'SALES RETURN REPORT', 'PURCHASE RETURN REPORT', 'DEBIT NOTE REGISTER', 'CREDIT NOTE REGISTER', 'JOURNAL REGISTER', 'STOCK TRANSFER REPORT'] }
];

export async function meta(ctx: Ctx) {
  const cos = await ctx.db.execute<Row>(sql`select id, name, coalesce(short_name, '') as short from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId} order by id`);
  return {
    companies: cos.rows.map((c) => ({ id: Number(c.id), name: String(c.name), short: String(c.short) })),
    registers: REGISTERS.map((r) => ({ ...r, savedFormats: (r.saved ?? []).flatMap((t) => listSaved(t)).filter((s) => s.available).map((s) => ({ regId: s.regId, name: s.name, type: s.type })) }))
  };
}

export async function run(ctx: Ctx, raw: unknown) {
  const q = z.object({
    key: z.string(), format: z.string().default(''), choice: z.string().default(''), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    companies: z.string().optional(), partyId: z.coerce.number().int().positive().optional(), rate: z.coerce.number().min(0).max(100).default(18)
  }).parse(raw ?? {});
  const reg = REGISTERS.find((r) => r.key === q.key);
  if (!reg || !reg.formats.length) throw unprocessable('Please Select Report');
  if (q.from > q.to) throw unprocessable('From date is after To date');
  const allowed = (await meta(ctx)).companies.map((c) => c.id);
  const want = (q.companies ?? '').split(',').map(Number).filter((x) => allowed.includes(x));
  const f: F = { ctx, booksFrom: ctx.period >= 24 ? '2024-04-01' : '2020-04-01', from: q.from, to: q.to, cos: want.length ? want : [ctx.companyId], format: reg.formats.includes(q.format) ? q.format : reg.formats[0], choice: q.choice || reg.choices?.[0]?.[0] || '', partyId: q.partyId, rate: q.rate };
  const fn = RUN[reg.key];
  const out = await fn(f);
  return { key: reg.key, name: reg.name, format: f.format, from: f.from, to: f.to, companies: f.cos, ...out };
}

const scopeBase = (f: F, v = 'v'): SQL => sql`${sql.raw(v)}.company_id in ${list(f.cos)} and ${sql.raw(v)}.status <> 'CANCELLED' and ${sql.raw(v)}.date between ${f.from} and ${f.to}${f.partyId ? sql` and ${sql.raw(v)}.party_id = ${f.partyId}` : sql``}`;
const scope = (f: F, v = 'v'): SQL => scopeBase(f, v);
const coShort = sql`(select coalesce(short_name, name) from companies c where c.id = v.company_id)`;
const ex = async (f: F, q: SQL) => (await f.ctx.db.execute<Row>(q)).rows;
const num = (rows: Row[], keys: string[]) => rows.map((r) => { const o = { ...r }; for (const k of keys) o[k] = r2(n(r[k])); return o; });

/* ---------------------------------------------------------------- outstanding helpers */
async function pendingBills(f: F, asOn: string) {
  return ex(f, sql`
    with b as (
      select v.id, v.company_id, v.type, v.number, v.date, v.party_id, v.net_amount, coalesce(v.credit_days, 0) as cr, v.broker_id
      from vouchers v where v.company_id in ${list(f.cos)} and v.type in ${typesIn(SALE_OS)} and v.status <> 'CANCELLED' and v.net_amount <> 0
        and (v.ledger_period = ${f.ctx.period} or v.carried_to_period = ${f.ctx.period}) and v.date <= ${asOn} ${f.partyId ? sql`and v.party_id = ${f.partyId}` : sql``}
    ), s as (select x.bill_id, sum(x.amount) as s from bill_allocations x join b on b.id = x.bill_id where x.ledger_period = ${f.ctx.period} and (x.date is null or x.date <= ${asOn}) group by 1)
    select b.id, b.type, b.number, b.date, b.party_id as "partyId", p.name as party, coalesce(pg.name, '') as "partyGroup", coalesce(br.name, '') as broker, coalesce(cp.name, '') as collector,
      coalesce(p.city, '') as city, (select coalesce(short_name, name) from companies c where c.id = b.company_id) as com,
      b.net_amount as net, coalesce(s.s, 0) as received, b.net_amount - coalesce(s.s, 0) as pending, b.cr as "crDays",
      ${asOn}::date - b.date as days, ${asOn}::date - (b.date + b.cr::int) as "dueDays", (b.date + b.cr::int) as "dueDate"
    from b left join s on s.bill_id = b.id join accounts p on p.id = b.party_id left join persons pg on pg.id = p.party_group_id
    left join persons br on br.id = coalesce(b.broker_id, p.broker_id) left join persons cp on cp.id = p.collection_person_id
    where round(b.net_amount - coalesce(s.s, 0), 2) <> 0
    order by p.name, b.date, b.number`);
}
const BUCKETS: [string, number, number][] = [['0-30', 0, 30], ['31-60', 31, 60], ['61-90', 61, 90], ['91-120', 91, 120], ['121-180', 121, 180], ['181-365', 181, 365], ['Above 365', 366, 1e9]];

/** FIFO: the party's ledger balance is made of its latest bills; the oldest are taken as paid first */
async function fifo(f: F) {
  const bal = await ex(f, sql`
    select e.account_id as id, sum(e.debit - e.credit) as b from ledger_entries e join accounts a on a.id = e.account_id
    where e.company_id in ${list(f.cos)} and e.ledger_period = ${f.ctx.period} and e.date <= ${f.to} and a.kind = 'CUSTOMER' ${f.partyId ? sql`and a.id = ${f.partyId}` : sql``}
    group by 1 having sum(e.debit - e.credit) > 0.004`);
  if (!bal.length) return [];
  const ids = bal.map((b) => Number(b.id));
  const bills = await ex(f, sql`
    select v.id, v.type, v.number, v.date, v.party_id as pid, v.net_amount as net, coalesce(v.credit_days, 0) as cr, (select coalesce(short_name, name) from companies c where c.id = v.company_id) as com
    from vouchers v where v.party_id in ${list(ids)} and v.company_id in ${list(f.cos)} and v.type in ${typesIn(SALE_OS)} and v.status <> 'CANCELLED' and v.net_amount > 0
      and (v.ledger_period = ${f.ctx.period} or v.carried_to_period = ${f.ctx.period}) and v.date <= ${f.to}
    order by v.party_id, v.date desc, v.id desc`);
  const names = new Map((await ex(f, sql`select a.id, a.name, coalesce(a.city, '') as city, coalesce(pg.name, '') as pg from accounts a left join persons pg on pg.id = a.party_group_id where a.id in ${list(ids)}`)).map((r) => [Number(r.id), r]));
  const left = new Map(bal.map((b) => [Number(b.id), r2(n(b.b))]));
  const out: Row[] = [];
  for (const b of bills) {
    const pid = Number(b.pid); const l = left.get(pid) ?? 0; if (l <= 0.004) continue;
    const take = Math.min(l, n(b.net)); left.set(pid, r2(l - take));
    const nm = names.get(pid)!;
    out.push({ party: nm.name, partyGroup: nm.pg, city: nm.city, com: b.com, type: tl(b.type), number: b.number, date: d10(b.date), net: r2(n(b.net)), pending: r2(take), crDays: n(b.cr),
      days: Math.round((Date.parse(f.to) - Date.parse(String(d10(b.date)))) / 864e5), month: String(d10(b.date)).slice(0, 7) });
  }
  // balance not covered by bills of this year (opening / on account)
  for (const [pid, l] of left) if (l > 0.004) { const nm = names.get(pid)!; out.push({ party: nm.name, partyGroup: nm.pg, city: nm.city, com: '', type: 'Opening / on account', number: '', date: null, net: 0, pending: r2(l), crDays: 0, days: null, month: 'Before' }); }
  return out.sort((a, b) => String(a.party).localeCompare(String(b.party)) || String(a.date ?? '').localeCompare(String(b.date ?? '')));
}


/** the old Tradding_ItemLedger: IN = purchases (PUR / GENPUR, stock items) and sale returns; OUT = purchase returns,
 *  sale bills and dispatch challans not billed yet. Last year's copies kept in these books are left out, as the old
 *  view did (sales: Sal_IsLastYearEntry; purchases: unless still in stock) */
const tlSql = (f: F) => sql`
  select v.id as vid, l.id as lid, v.date, v.type, v.number, v.party_id, v.company_id, l.item_id, coalesce(l.brand, '') as brand, coalesce(l.lot_no, '') as lot, coalesce(nullif(l.grade, ''), '-') as grade, l.godown_id,
    case when v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE', 'SALE_RETURN') then coalesce(l.pcs, 0) else 0 end as "inBox",
    case when v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE', 'SALE_RETURN') then ${qtyOf} else 0 end as "in",
    case when v.type in ('PURCHASE_RETURN', 'SALE_BILL', 'DISPATCH_SCHEDULE') then coalesce(l.pcs, 0) else 0 end as "outBox",
    case when v.type in ('PURCHASE_RETURN', 'SALE_BILL', 'DISPATCH_SCHEDULE') then ${qtyOf} else 0 end as "out"
  from vouchers v join voucher_lines l on l.voucher_id = v.id join items it on it.id = l.item_id
  where v.company_id in ${list(f.cos)} and v.status <> 'CANCELLED' and v.date <= ${f.to} and coalesce(it.extra->>'I_ISTOCK', 'YES') <> 'NO' and (
    (v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE', 'PURCHASE_RETURN') and (v.type <> 'PURCHASE_BILL' or v.subtype = 'PUR') and (v.date >= ${f.booksFrom} or l.extra->>'isStock24' = '1'))
    or (v.type in ('SALE_BILL', 'SALE_RETURN') and (v.type <> 'SALE_BILL' or v.subtype = 'SAL') and v.date >= ${f.booksFrom})
    or (v.type = 'DISPATCH_SCHEDULE' and v.date >= ${f.booksFrom} and coalesce(v.extra->>'saleBillNo', '') = ''
        and l.id not in (select s.source_line_id from voucher_lines s where s.source_line_id is not null)))`;
/** KGS lines count the weight (old iif(Unit_Name='KGS', Weight, Qty)) */
const qtyOf = sql`(case when v.type = 'DISPATCH_SCHEDULE' then l.qty when coalesce(upper(l.unit), 'KGS') = 'KGS' then coalesce((l.extra->>'stockQty')::numeric, l.weight, l.qty) else l.qty end)`;

/* ---------------------------------------------------------------- the registers */
const RUN: Record<string, (f: F) => Promise<Out>> = {
  async all(f) {
    if (f.format === 'Type Wise Summary') {
      const rows = await ex(f, sql`select v.type, count(*) as count, sum(v.net_amount) as net from vouchers v where ${scope(f)} group by 1 order by 1`);
      return { cols: [{ k: 'type', l: 'Type' }, { k: 'count', l: 'Vouchers', t: 'i', sum: true }, { k: 'net', l: 'Amount', t: 'n', sum: true }], rows: rows.map((r) => ({ type: tl(r.type), count: n(r.count), net: r2(n(r.net)) })) };
    }
    const rows = await ex(f, sql`select v.date, v.type, v.number, coalesce(b.name, '') as book, coalesce(p.name, '') as party, ${coShort} as com, v.net_amount as net, coalesce(v.remark, v.narration, '') as remark
      from vouchers v left join books b on b.id = v.book_id left join accounts p on p.id = v.party_id where ${scope(f)} order by v.date, v.type, v.seq, v.id limit 50000`);
    return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Vch. no' }, { k: 'book', l: 'Book' }, { k: 'party', l: 'Party' }, { k: 'com', l: 'Company' }, { k: 'net', l: 'Amount', t: 'n', sum: true }, { k: 'remark', l: 'Remark' }],
      rows: rows.map((r) => ({ ...r, date: d10(r.date), type: tl(r.type), net: r2(n(r.net)) })) };
  },

  async salpur(f) {
    const types = (SP_TYPES[f.choice] ?? SP_TYPES.SAL)[1];
    // old Pur_Type: PUR and the auto purchases made from a sale return (AUTPUR) are separate registers
    const auto = sql`exists (select 1 from voucher_lines a where a.voucher_id = v.id and a.extra->>'purType' = 'AUTPUR')`;
    const pf = f.choice === 'PUR' ? sql` and not ${auto}` : f.choice === 'AUTPUR' ? sql` and ${auto}` : sql``;
    const scope = (ff: F, v = 'v'): SQL => sql`${scopeBase(ff, v)}${pf}`;
    if (f.format === 'Details Register') {
      const rows = await ex(f, sql`
        select v.date, v.number, coalesce(p.name, '') as party, coalesce(p.gstin, '') as gstin, coalesce(br.name, '') as broker, coalesce(i.name, l.description, '') as item, coalesce(l.hsn, '') as hsn,
          coalesce(l.lot_no, '') as lot, coalesce(l.grade, '') as grade, l.pcs, l.qty, l.rate, coalesce(l.basic_amount, l.amount) as amount, coalesce(l.disc_amount, 0) as disc,
          l.taxable_amount as taxable, l.gst_rate as gst, l.cgst_amount as cgst, l.sgst_amount as sgst, l.igst_amount as igst,
          coalesce(l.taxable_amount, 0) + coalesce(l.cgst_amount, 0) + coalesce(l.sgst_amount, 0) + coalesce(l.igst_amount, 0) as total, ${coShort} as com
        from vouchers v join voucher_lines l on l.voucher_id = v.id left join items i on i.id = l.item_id left join accounts p on p.id = v.party_id left join persons br on br.id = v.broker_id
        where ${scope(f)} and v.type in ${typesIn(types)} order by v.date, v.seq, v.id, l.line_no limit 100000`);
      return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Bill no' }, { k: 'party', l: 'Party' }, { k: 'gstin', l: 'GSTIN' }, { k: 'broker', l: 'Broker' }, { k: 'item', l: 'Item' }, { k: 'hsn', l: 'HSN' },
        { k: 'lot', l: 'Lot' }, { k: 'grade', l: 'Grade' }, { k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'rate', l: 'Rate', t: 'p' }, { k: 'amount', l: 'Amount', t: 'n', sum: true },
        { k: 'disc', l: 'Discount', t: 'n', sum: true }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'gst', l: 'GST %', t: 'p' }, { k: 'cgst', l: 'CGST', t: 'n', sum: true }, { k: 'sgst', l: 'SGST', t: 'n', sum: true },
        { k: 'igst', l: 'IGST', t: 'n', sum: true }, { k: 'total', l: 'Total', t: 'n', sum: true }, { k: 'com', l: 'Company' }],
        rows: num(rows, ['amount', 'disc', 'taxable', 'cgst', 'sgst', 'igst', 'total']).map((r) => ({ ...r, date: d10(r.date), qty: n(r.qty), pcs: n(r.pcs), rate: n(r.rate), gst: n(r.gst) })) };
    }
    const bills = sql`select v.date, v.number, coalesce(p.name, '') as party, coalesce(p.gstin, '') as gstin, coalesce(br.name, '') as broker, coalesce(p.city, '') as city, v.total_pcs as pcs, v.total_qty as qty,
        coalesce(nullif(v.gross_amount, 0), (select sum(coalesce(l.basic_amount, l.amount)) from voucher_lines l where l.voucher_id = v.id)) as gross,
        coalesce(nullif(v.discount_amount, 0), (select sum(coalesce(l.disc_amount, 0)) from voucher_lines l where l.voucher_id = v.id)) as disc, v.taxable_amount as taxable, v.cgst_amount as cgst, v.sgst_amount as sgst, v.igst_amount as igst, v.tcs_amount as tcs,
        coalesce(v.add_less, 0) as "addLess", coalesce(v.round_off, 0) as "roundOff", v.net_amount as net, ${coShort} as com
      from vouchers v left join accounts p on p.id = v.party_id left join persons br on br.id = v.broker_id where ${scope(f)} and v.type in ${typesIn(types)}`;
    const money = ['gross', 'disc', 'taxable', 'cgst', 'sgst', 'igst', 'tcs', 'addLess', 'roundOff', 'net'];
    const mcols: Col[] = [{ k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'cgst', l: 'CGST', t: 'n', sum: true }, { k: 'sgst', l: 'SGST', t: 'n', sum: true },
      { k: 'igst', l: 'IGST', t: 'n', sum: true }, { k: 'tcs', l: 'TCS', t: 'n', sum: true }, { k: 'net', l: 'Net amount', t: 'n', sum: true }];
    if (f.format === 'Summary Register') {
      const rows = await ex(f, sql`${bills} order by v.date, v.seq, v.id`);
      return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Bill no' }, { k: 'party', l: 'Party' }, { k: 'gstin', l: 'GSTIN' }, { k: 'city', l: 'City' }, { k: 'broker', l: 'Broker' }, { k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true },
        { k: 'gross', l: 'Gross', t: 'n', sum: true }, { k: 'disc', l: 'Discount', t: 'n', sum: true }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'cgst', l: 'CGST', t: 'n', sum: true }, { k: 'sgst', l: 'SGST', t: 'n', sum: true },
        { k: 'igst', l: 'IGST', t: 'n', sum: true }, { k: 'tcs', l: 'TCS', t: 'n', sum: true }, { k: 'addLess', l: 'Add/less', t: 'n', sum: true }, { k: 'roundOff', l: 'Round off', t: 'n', sum: true }, { k: 'net', l: 'Net amount', t: 'n', sum: true }, { k: 'com', l: 'Company' }],
        rows: num(rows, money).map((r) => ({ ...r, date: d10(r.date), qty: n(r.qty), pcs: n(r.pcs) })) };
    }
    if (f.format === 'Item Wise Summary') {
      const rows = await ex(f, sql`select coalesce(i.name, l.description, '') as item, sum(l.pcs) as pcs, sum(l.qty) as qty, sum(l.taxable_amount) as taxable, sum(coalesce(l.cgst_amount,0)+coalesce(l.sgst_amount,0)+coalesce(l.igst_amount,0)) as tax,
          case when sum(l.qty) <> 0 then sum(l.taxable_amount) / sum(l.qty) else 0 end as avg
        from vouchers v join voucher_lines l on l.voucher_id = v.id left join items i on i.id = l.item_id where ${scope(f)} and v.type in ${typesIn(types)} group by 1 order by 1`);
      return { cols: [{ k: 'item', l: 'Item' }, { k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'avg', l: 'Avg rate', t: 'p' }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'tax', l: 'GST', t: 'n', sum: true }],
        rows: num(rows, ['taxable', 'tax']).map((r) => ({ ...r, qty: n(r.qty), pcs: n(r.pcs), avg: r2(n(r.avg)) })) };
    }
    const key = f.format === 'Daily Register' ? sql`to_char(v.date, 'YYYY-MM-DD')` : f.format === 'Monthly Register' ? sql`to_char(v.date, 'YYYY-MM')` : sql`coalesce(p.name, '')`;
    const lab = f.format === 'Daily Register' ? 'Date' : f.format === 'Monthly Register' ? 'Month' : 'Party';
    const rows = await ex(f, sql`select ${key} as g, count(*) as bills, sum(v.total_pcs) as pcs, sum(v.total_qty) as qty, sum(v.taxable_amount) as taxable, sum(v.cgst_amount) as cgst, sum(v.sgst_amount) as sgst,
        sum(v.igst_amount) as igst, sum(v.tcs_amount) as tcs, sum(v.net_amount) as net
      from vouchers v left join accounts p on p.id = v.party_id where ${scope(f)} and v.type in ${typesIn(types)} group by 1 order by 1`);
    return { cols: [{ k: 'g', l: lab, t: lab === 'Date' ? 'd' : undefined }, { k: 'bills', l: 'Bills', t: 'i', sum: true }, ...mcols],
      rows: num(rows, ['taxable', 'cgst', 'sgst', 'igst', 'tcs', 'net']).map((r) => ({ ...r, bills: n(r.bills), qty: n(r.qty), pcs: n(r.pcs) })) };
  },

  async journal(f) {
    const types = f.choice && f.choice !== 'ALL' ? [f.choice] : ['JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'INTEREST_DEBIT_NOTE', 'CONTRA'];
    if (f.format === 'Voucher Summary') {
      const rows = await ex(f, sql`select v.date, v.type, v.number, coalesce(p.name, '') as party,
          coalesce((select sum(e.debit) from ledger_entries e where e.voucher_id = v.id), v.net_amount) as net, coalesce(v.narration, v.remark, '') as narration, ${coShort} as com
        from vouchers v left join accounts p on p.id = v.party_id where ${scope(f)} and v.type in ${typesIn(types)} order by v.date, v.seq, v.id`);
      return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Vch. no' }, { k: 'party', l: 'Party' }, { k: 'net', l: 'Amount', t: 'n', sum: true }, { k: 'narration', l: 'Narration' }, { k: 'com', l: 'Company' }],
        rows: num(rows, ['net']).map((r) => ({ ...r, date: d10(r.date), type: tl(r.type) })) };
    }
    const rows = await ex(f, sql`select v.date, v.type, v.number, a.name as account, e.debit, e.credit, coalesce(e.narration, v.narration, '') as narration, ${coShort} as com
      from vouchers v join ledger_entries e on e.voucher_id = v.id join accounts a on a.id = e.account_id where ${scope(f)} and v.type in ${typesIn(types)} and e.debit <> e.credit
      order by v.date, v.seq, v.id, e.debit desc, e.id limit 100000`);
    return { group: 'number', cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Vch. no' }, { k: 'account', l: 'Account' }, { k: 'debit', l: 'Debit', t: 'n', sum: true }, { k: 'credit', l: 'Credit', t: 'n', sum: true }, { k: 'narration', l: 'Narration' }, { k: 'com', l: 'Company' }],
      rows: num(rows, ['debit', 'credit']).map((r) => ({ ...r, date: d10(r.date), type: tl(r.type) })) };
  },

  bank: (f) => book(f, 'BANK'),
  cash: (f) => book(f, 'CASH'),

  async interest(f) {
    const bills = await pendingBills(f, f.to);
    const rows = bills.map((b) => {
      const over = Math.max(0, n(b.dueDays));
      const int = r2(n(b.pending) * f.rate / 100 * over / 365);
      return { party: b.party, partyGroup: b.partyGroup, number: b.number, date: d10(b.date), net: r2(n(b.net)), pending: r2(n(b.pending)), crDays: n(b.crDays), days: n(b.days), over, interest: int, com: b.com };
    }).filter((r) => r.pending > 0);
    if (f.format === 'Interest Party Wise') {
      const m = new Map<string, Row>();
      for (const r of rows) { const x = m.get(r.party as string) ?? { party: r.party, partyGroup: r.partyGroup, bills: 0, pending: 0, interest: 0 }; x.bills = n(x.bills) + 1; x.pending = r2(n(x.pending) + r.pending); x.interest = r2(n(x.interest) + r.interest); m.set(r.party as string, x); }
      return { note: `Interest @ ${f.rate}% a year on the days beyond the credit days, as on ${f.to}`, cols: [{ k: 'party', l: 'Party' }, { k: 'partyGroup', l: 'Party group' }, { k: 'bills', l: 'Bills', t: 'i', sum: true }, { k: 'pending', l: 'Pending', t: 'n', sum: true }, { k: 'interest', l: 'Interest', t: 'n', sum: true }], rows: [...m.values()] };
    }
    return { group: 'party', note: `Interest @ ${f.rate}% a year on the days beyond the credit days, as on ${f.to}`,
      cols: [{ k: 'party', l: 'Party' }, { k: 'number', l: 'Bill no' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'net', l: 'Bill amount', t: 'n', sum: true }, { k: 'pending', l: 'Pending', t: 'n', sum: true }, { k: 'crDays', l: 'Cr. days', t: 'i' }, { k: 'days', l: 'Days', t: 'i' }, { k: 'over', l: 'Int. days', t: 'i' }, { k: 'interest', l: 'Interest', t: 'n', sum: true }, { k: 'com', l: 'Company' }], rows };
  },

  async ccod(f) {
    const banks = await ex(f, sql`select a.id, a.name from accounts a where a.company_id = ${f.ctx.mcId} and a.kind = 'BANK' ${f.partyId ? sql`and a.id = ${f.partyId}` : sql``}
      and exists (select 1 from ledger_entries e where e.account_id = a.id and e.company_id in ${list(f.cos)} and e.ledger_period = ${f.ctx.period}) order by a.name`);
    if (!banks.length) return { cols: [], rows: [] };
    const ids = banks.map((b) => Number(b.id));
    const op = new Map((await ex(f, sql`select account_id as id, sum(debit - credit) as b from ledger_entries where account_id in ${list(ids)} and company_id in ${list(f.cos)} and ledger_period = ${f.ctx.period} and date < ${f.from} group by 1`)).map((r) => [Number(r.id), n(r.b)]));
    const mv = await ex(f, sql`select account_id as id, date, sum(debit) as dr, sum(credit) as cr from ledger_entries where account_id in ${list(ids)} and company_id in ${list(f.cos)} and ledger_period = ${f.ctx.period} and date between ${f.from} and ${f.to} group by 1, 2 order by 1, 2`);
    const byBank = new Map<number, Map<string, Row>>(); for (const r of mv) { const m = byBank.get(Number(r.id)) ?? new Map(); m.set(String(d10(r.date)), r); byBank.set(Number(r.id), m); }
    const rows: Row[] = [];
    for (const b of banks) {
      let bal = r2(op.get(Number(b.id)) ?? 0); const days = byBank.get(Number(b.id)) ?? new Map();
      const monthly = new Map<string, Row>();
      for (let d = new Date(f.from + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= f.to; d.setUTCDate(d.getUTCDate() + 1)) {
        const k = d.toISOString().slice(0, 10); const x = days.get(k); const opening = bal;
        bal = r2(bal + n(x?.dr) - n(x?.cr));
        // in the company's books a bank in credit is money owed to the bank (the CC / OD used)
        const od = bal < 0 ? -bal : 0; const int = r2(od * f.rate / 100 / 365);
        if (f.format === 'Monthly Interest') { const mk = k.slice(0, 7); const m = monthly.get(mk) ?? { bank: b.name, month: mk, debit: 0, credit: 0, maxOd: 0, interest: 0, closing: 0 }; m.debit = r2(n(m.debit) + n(x?.dr)); m.credit = r2(n(m.credit) + n(x?.cr)); m.maxOd = Math.max(n(m.maxOd), od); m.interest = r2(n(m.interest) + int); m.closing = bal; monthly.set(mk, m); }
        else if (x || k === f.from || k === f.to) rows.push({ bank: b.name, date: k, opening, debit: r2(n(x?.dr)), credit: r2(n(x?.cr)), closing: bal, od, interest: int });
        else rows.push({ bank: b.name, date: k, opening, debit: 0, credit: 0, closing: bal, od, interest: int });
      }
      rows.push(...monthly.values());
    }
    const note = `Interest @ ${f.rate}% a year on the day-end balance used (bank in credit in your books)`;
    if (f.format === 'Monthly Interest') return { group: 'bank', note, cols: [{ k: 'bank', l: 'Bank' }, { k: 'month', l: 'Month' }, { k: 'debit', l: 'Deposits', t: 'n', sum: true }, { k: 'credit', l: 'Withdrawals', t: 'n', sum: true }, { k: 'maxOd', l: 'Highest used', t: 'n' }, { k: 'closing', l: 'Closing (Dr +)', t: 'n' }, { k: 'interest', l: 'Interest', t: 'n', sum: true }], rows };
    return { group: 'bank', note, cols: [{ k: 'bank', l: 'Bank' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'opening', l: 'Opening (Dr +)', t: 'n' }, { k: 'debit', l: 'Deposits', t: 'n', sum: true }, { k: 'credit', l: 'Withdrawals', t: 'n', sum: true }, { k: 'closing', l: 'Closing (Dr +)', t: 'n' }, { k: 'od', l: 'CC/OD used', t: 'n' }, { k: 'interest', l: 'Interest', t: 'n', sum: true }], rows };
  },

  async tds(f) {
    const tcs = f.format.startsWith('TCS');
    const amt = tcs ? sql`v.tcs_amount` : sql`v.tds_amount`; const rate = tcs ? sql`v.tcs_rate` : sql`v.tds_rate`;
    const base = sql`from vouchers v left join accounts p on p.id = v.party_id where ${scope(f)} and coalesce(${amt}, 0) <> 0`;
    if (f.format.endsWith('PartyWise Register')) {
      const rows = await ex(f, sql`select coalesce(p.name, '') as party, coalesce(p.pan, '') as pan, count(*) as bills, sum(v.taxable_amount) as taxable, sum(v.net_amount) as net, sum(${amt}) as tax ${base} group by 1, 2 order by 1`);
      return { cols: [{ k: 'party', l: 'Party' }, { k: 'pan', l: 'PAN' }, { k: 'bills', l: 'Vouchers', t: 'i', sum: true }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'net', l: 'Bill amount', t: 'n', sum: true }, { k: 'tax', l: tcs ? 'TCS' : 'TDS', t: 'n', sum: true }],
        rows: num(rows, ['taxable', 'net', 'tax']).map((r) => ({ ...r, bills: n(r.bills) })) };
    }
    const rows = await ex(f, sql`select v.date, v.type, v.number, coalesce(p.name, '') as party, coalesce(p.pan, '') as pan, v.taxable_amount as taxable, v.net_amount as net, ${rate} as rate, ${amt} as tax, ${coShort} as com ${base} order by v.date, v.seq, v.id`);
    return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Vch. no' }, { k: 'party', l: 'Party' }, { k: 'pan', l: 'PAN' }, { k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'net', l: 'Bill amount', t: 'n', sum: true }, { k: 'rate', l: 'Rate %', t: 'p' }, { k: 'tax', l: tcs ? 'TCS' : 'TDS', t: 'n', sum: true }, { k: 'com', l: 'Company' }],
      rows: num(rows, ['taxable', 'net', 'tax']).map((r) => ({ ...r, date: d10(r.date), type: tl(r.type), rate: n(r.rate) })) };
  },

  async monthly(f) {
    const k = f.format === 'Yearly Register' ? sql`case when extract(month from v.date) >= 4 then extract(year from v.date)::int else extract(year from v.date)::int - 1 end::text` : sql`to_char(v.date, 'YYYY-MM')`;
    const rows = await ex(f, sql`select ${k} as g,
        sum(v.net_amount) filter (where v.type in ('SALE_BILL', 'GENERAL_SALE')) as sales, sum(v.net_amount) filter (where v.type = 'SALE_RETURN') as "saleRet",
        sum(v.net_amount) filter (where v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE')) as purchase, sum(v.net_amount) filter (where v.type = 'PURCHASE_RETURN') as "purRet",
        sum(v.net_amount) filter (where v.type = 'RECEIPT') as receipt, sum(v.net_amount) filter (where v.type = 'PAYMENT') as payment,
        sum(v.net_amount) filter (where v.type in ('DEBIT_NOTE', 'INTEREST_DEBIT_NOTE')) as dn, sum(v.net_amount) filter (where v.type = 'CREDIT_NOTE') as cn,
        sum(v.total_qty) filter (where v.type in ('SALE_BILL', 'GENERAL_SALE')) as "saleQty", sum(v.total_qty) filter (where v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE')) as "purQty"
      from vouchers v where ${scope(f)} group by 1 order by 1`);
    const ks = ['sales', 'saleRet', 'purchase', 'purRet', 'receipt', 'payment', 'dn', 'cn'];
    return { cols: [{ k: 'g', l: f.format === 'Yearly Register' ? 'Year (from April)' : 'Month' }, { k: 'saleQty', l: 'Sale qty', t: 'q', sum: true }, { k: 'sales', l: 'Sales', t: 'n', sum: true }, { k: 'saleRet', l: 'Sale return', t: 'n', sum: true },
      { k: 'purQty', l: 'Purchase qty', t: 'q', sum: true }, { k: 'purchase', l: 'Purchase', t: 'n', sum: true }, { k: 'purRet', l: 'Purchase return', t: 'n', sum: true }, { k: 'receipt', l: 'Receipts', t: 'n', sum: true }, { k: 'payment', l: 'Payments', t: 'n', sum: true },
      { k: 'dn', l: 'Debit notes', t: 'n', sum: true }, { k: 'cn', l: 'Credit notes', t: 'n', sum: true }],
      rows: num(rows, ks).map((r) => ({ ...r, saleQty: n(r.saleQty), purQty: n(r.purQty) })) };
  },

  async gst(f) {
    const sale = ['SALE_BILL', 'GENERAL_SALE'], pur = ['PURCHASE_BILL', 'GENERAL_PURCHASE'];
    const lines = (types: string[], extra: SQL) => sql`from vouchers v join voucher_lines l on l.voucher_id = v.id left join accounts p on p.id = v.party_id where ${scope(f)} and v.type in ${typesIn(types)} ${extra}`;
    const taxCols: Col[] = [{ k: 'taxable', l: 'Taxable', t: 'n', sum: true }, { k: 'igst', l: 'IGST', t: 'n', sum: true }, { k: 'cgst', l: 'CGST', t: 'n', sum: true }, { k: 'sgst', l: 'SGST', t: 'n', sum: true }];
    const taxSel = sql`sum(l.taxable_amount) as taxable, sum(l.igst_amount) as igst, sum(l.cgst_amount) as cgst, sum(l.sgst_amount) as sgst`;
    const fix = (rows: Row[]): Row[] => num(rows, ['taxable', 'igst', 'cgst', 'sgst', 'value']).map((r) => ({ ...r, date: d10(r.date), rate: n(r.rate), qty: n(r.qty) }));
    if (f.format === 'GSTR-1 B2B' || f.format === 'Purchase (Inward) B2B') {
      const types = f.format.startsWith('GSTR') ? sale : pur;
      const rows = await ex(f, sql`select coalesce(p.gstin, '') as gstin, coalesce(p.name, '') as party, v.number, v.date, v.net_amount as value, coalesce(v.place_of_supply, p.state, '') as pos, l.gst_rate as rate, ${taxSel}
        ${lines(types, sql`and coalesce(p.gstin, '') <> ''`)} group by v.id, p.gstin, p.name, v.number, v.date, v.net_amount, v.place_of_supply, p.state, l.gst_rate order by v.date, v.number`);
      return { cols: [{ k: 'gstin', l: 'GSTIN' }, { k: 'party', l: 'Party' }, { k: 'number', l: 'Invoice no' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'value', l: 'Invoice value', t: 'n' }, { k: 'pos', l: 'Place of supply' }, { k: 'rate', l: 'Rate %', t: 'p' }, ...taxCols], rows: fix(rows) };
    }
    if (f.format === 'GSTR-1 B2C Summary') {
      const rows = await ex(f, sql`select coalesce(v.place_of_supply, p.state, '') as pos, l.gst_rate as rate, ${taxSel} ${lines(sale, sql`and coalesce(p.gstin, '') = ''`)} group by 1, 2 order by 1, 2`);
      return { cols: [{ k: 'pos', l: 'Place of supply' }, { k: 'rate', l: 'Rate %', t: 'p' }, ...taxCols], rows: fix(rows) };
    }
    if (f.format === 'GSTR-1 Credit/Debit Notes') {
      const rows = await ex(f, sql`select coalesce(p.gstin, '') as gstin, coalesce(p.name, '') as party, v.type, v.number, v.date, v.net_amount as value,
          v.taxable_amount as taxable, v.igst_amount as igst, v.cgst_amount as cgst, v.sgst_amount as sgst
        from vouchers v left join accounts p on p.id = v.party_id where ${scope(f)} and v.type in ('SALE_RETURN', 'CREDIT_NOTE', 'DEBIT_NOTE') and (coalesce(v.cgst_amount,0) + coalesce(v.sgst_amount,0) + coalesce(v.igst_amount,0)) <> 0
        order by v.date, v.number`);
      return { cols: [{ k: 'gstin', l: 'GSTIN' }, { k: 'party', l: 'Party' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Note no' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'value', l: 'Note value', t: 'n' }, ...taxCols], rows: fix(rows).map((r) => ({ ...r, type: tl((r as Row).type) })) };
    }
    if (f.format.startsWith('HSN Summary')) {
      const types = f.format.includes('Sales') ? sale : pur;
      const rows = await ex(f, sql`select coalesce(l.hsn, '') as hsn, coalesce(l.unit, 'KGS') as unit, sum(l.qty) as qty, l.gst_rate as rate, ${taxSel}, sum(coalesce(l.taxable_amount,0)+coalesce(l.igst_amount,0)+coalesce(l.cgst_amount,0)+coalesce(l.sgst_amount,0)) as value
        ${lines(types, sql``)} group by 1, 2, 4 order by 1, 4`);
      return { cols: [{ k: 'hsn', l: 'HSN' }, { k: 'unit', l: 'UQC' }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'rate', l: 'Rate %', t: 'p' }, { k: 'value', l: 'Total value', t: 'n', sum: true }, ...taxCols], rows: fix(rows) };
    }
    const rows = await ex(f, sql`select case when v.type in ('SALE_BILL', 'GENERAL_SALE') then 'Outward' else 'Inward' end as side, l.gst_rate as rate, ${taxSel}
      ${lines([...sale, ...pur], sql``)} group by 1, 2 order by 1 desc, 2`);
    return { group: 'side', cols: [{ k: 'side', l: 'Supply' }, { k: 'rate', l: 'Rate %', t: 'p' }, ...taxCols], rows: fix(rows) };
  },

  async osbill(f) {
    const rows = (await pendingBills(f, f.to)).map((b) => ({ party: b.party, partyGroup: b.partyGroup, city: b.city, broker: b.broker, collector: b.collector, com: b.com, type: tl(b.type), number: b.number, date: d10(b.date),
      net: r2(n(b.net)), received: r2(n(b.received)), pending: r2(n(b.pending)), crDays: n(b.crDays), days: n(b.days), dueDate: d10(b.dueDate), dueDays: n(b.dueDays) }));
    if (f.format === 'Due Date Wise Outstanding') rows.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    return { group: f.format === 'Due Date Wise Outstanding' ? undefined : 'party', cols: [{ k: 'party', l: 'Party' }, { k: 'partyGroup', l: 'Party group' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Bill no' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'net', l: 'Bill amount', t: 'n', sum: true },
      { k: 'received', l: 'Received', t: 'n', sum: true }, { k: 'pending', l: 'Pending', t: 'n', sum: true }, { k: 'crDays', l: 'Cr. days', t: 'i' }, { k: 'days', l: 'Days', t: 'i' }, { k: 'dueDate', l: 'Due date', t: 'd' }, { k: 'dueDays', l: 'Over due', t: 'i' }, { k: 'broker', l: 'Broker' }, { k: 'collector', l: 'Coll. person' }, { k: 'com', l: 'Company' }], rows };
  },

  async osfifo(f) {
    const rows = await fifo(f);
    return { group: 'party', note: 'The party balance is taken as its latest bills; older bills are counted as paid first (FIFO)',
      cols: [{ k: 'party', l: 'Party' }, { k: 'partyGroup', l: 'Party group' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Bill no' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'net', l: 'Bill amount', t: 'n', sum: true }, { k: 'pending', l: 'Pending (FIFO)', t: 'n', sum: true }, { k: 'crDays', l: 'Cr. days', t: 'i' }, { k: 'days', l: 'Days', t: 'i' }, { k: 'com', l: 'Company' }], rows };
  },

  async osfifom(f) {
    const bills = await fifo(f);
    const months = [...new Set(bills.map((b) => String(b.month)))].sort((a, b) => (a === 'Before' ? -1 : b === 'Before' ? 1 : a.localeCompare(b)));
    const m = new Map<string, Row>();
    for (const b of bills) { const x = m.get(String(b.party)) ?? { party: b.party, partyGroup: b.partyGroup, total: 0 }; x[String(b.month)] = r2(n(x[String(b.month)]) + n(b.pending)); x.total = r2(n(x.total) + n(b.pending)); m.set(String(b.party), x); }
    return { cols: [{ k: 'party', l: 'Party' }, { k: 'partyGroup', l: 'Party group' }, ...months.map((k) => ({ k, l: k === 'Before' ? 'Opening' : k, t: 'n' as const, sum: true })), { k: 'total', l: 'Total', t: 'n', sum: true }], rows: [...m.values()] };
  },

  async osparty(f) {
    const bills = await pendingBills(f, f.to);
    const key = f.format.startsWith('PartyGroup') ? 'partyGroup' : f.format.startsWith('Broker') ? 'broker' : 'party';
    const m = new Map<string, Row>();
    for (const b of bills) { const k = String(b[key] || '(none)'); const x = m.get(k) ?? { name: k, bills: 0, net: 0, received: 0, pending: 0, maxDays: 0 }; x.bills = n(x.bills) + 1; x.net = r2(n(x.net) + n(b.net)); x.received = r2(n(x.received) + n(b.received)); x.pending = r2(n(x.pending) + n(b.pending)); x.maxDays = Math.max(n(x.maxDays), n(b.days)); m.set(k, x); }
    const lab = key === 'partyGroup' ? 'Party group' : key === 'broker' ? 'Broker' : 'Party';
    return { cols: [{ k: 'name', l: lab }, { k: 'bills', l: 'Bills', t: 'i', sum: true }, { k: 'net', l: 'Bill amount', t: 'n', sum: true }, { k: 'received', l: 'Received', t: 'n', sum: true }, { k: 'pending', l: 'Pending', t: 'n', sum: true }, { k: 'maxDays', l: 'Oldest (days)', t: 'i' }],
      rows: [...m.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))) };
  },

  async osaging(f) {
    // old FrmAgingReport (Ftype OS) over the party ledger: debits put in 0–30 / 31–60 / 61–90 / 91–120 / above 120 days by
    // their date (as on To), the credits taken off the oldest first; debtors only (group like %DEB%); one row per
    // party (or broker / party group / sales or collection person) and company, in the old columns
    const T = f.format;
    const by = T.startsWith('Broker') ? 'broker' : T.startsWith('Party Group') ? 'pg' : T.startsWith('Sales Person') ? 'sp' : T.startsWith('Collection Person') ? 'cp' : 'party';
    const sub = T.endsWith('+ Party Wise') ? 'party' : T.endsWith('+ Party Group Wise') ? 'pg' : '';
    const nameOf = { party: sql`p.name`, broker: sql`coalesce(br.name, '')`, pg: sql`coalesce(pg.name, '')`, sp: sql`coalesce(sp.name, '')`, cp: sql`coalesce(cp.name, '')` } as const;
    const main = sub === 'pg' ? nameOf[by] : sub === 'party' ? sql`p.name` : nameOf[by];
    const second = sub === 'pg' ? nameOf.pg : sub === 'party' ? nameOf[by] : sql`''`;
    const partyRow = by === 'party' || sub === 'party';
    const rows = await ex(f, sql`
      with e as (select e.account_id as pid, e.company_id as co, e.date, e.debit - e.credit as amt from ledger_entries e
                 where e.company_id in ${list(f.cos)} and e.ledger_period = ${f.ctx.period} and e.date <= ${f.to})
      select ${main} as name, ${second} as brk, max(p.address1) as addr, max(p.mobile) as mobile, max(coalesce(pg.name, '')) as pg, max(g.name) as gname,
             max(coalesce(p.extra->>'P_InvType', '')) as msme, max(coalesce(p.area, '')) as area, max(coalesce(p.city, '')) as city, max(coalesce(p.state, '')) as state,
             c.name as company, sum(e.amt) as led,
             sum(case when e.amt > 0 and ${f.to}::date - e.date <= 30 then e.amt else 0 end) as d30,
             sum(case when e.amt > 0 and ${f.to}::date - e.date > 30 and ${f.to}::date - e.date <= 60 then e.amt else 0 end) as d31,
             sum(case when e.amt > 0 and ${f.to}::date - e.date > 60 and ${f.to}::date - e.date <= 90 then e.amt else 0 end) as d61,
             sum(case when e.amt > 0 and ${f.to}::date - e.date > 90 and ${f.to}::date - e.date <= 120 then e.amt else 0 end) as d91,
             sum(case when e.amt > 0 and ${f.to}::date - e.date > 120 then e.amt else 0 end) as d120,
             sum(case when e.amt < 0 then e.amt else 0 end) as paid
      from e join accounts p on p.id = e.pid join account_groups g on g.id = p.group_id join companies c on c.id = e.co
        left join persons pg on pg.id = p.party_group_id left join persons br on br.id = p.broker_id
        left join persons sp on sp.id = p.sales_person_id left join persons cp on cp.id = p.collection_person_id
      where upper(g.name) like '%DEB%' ${f.partyId ? sql`and p.id = ${f.partyId}` : sql``}
      group by 1, 2, c.name having round(sum(e.amt), 2) <> 0 order by 1, 2, c.name`);
    const out = rows.map((r) => {
      const b = [n(r.d120), n(r.d91), n(r.d61), n(r.d31), n(r.d30)]; let paid = Math.abs(n(r.paid));
      for (let i = 0; i < b.length && paid > 0; i++) { const t = Math.min(b[i], paid); b[i] -= t; paid -= t; }
      if (paid > 0) b[4] -= paid; // more paid than billed: an advance, shown in 0 To 30 Days
      const led = r2(n(r.led));
      return { name: r.name, addr: partyRow ? r.addr ?? '' : '', mobile: partyRow ? r.mobile ?? '' : '', pg: partyRow ? r.pg : '', led, pending: led, diff: 0,
        d30: r2(b[4]), d31: r2(b[3]), d61: r2(b[2]), d91: r2(b[1]), d120: r2(b[0]), company: r.company, gname: partyRow ? r.gname : '', msme: partyRow ? r.msme : '',
        area: partyRow ? r.area : '', city: partyRow ? r.city : '', state: partyRow ? r.state : '', brk: r.brk };
    });
    const first = by === 'party' || sub === 'party' ? 'Party Name' : by === 'broker' ? 'Broker Name' : by === 'pg' ? 'Party Group Name' : by === 'sp' ? 'Sales Person Name' : 'Collection Person Name';
    const secondL = sub === 'party' ? (by === 'broker' ? 'Broker Name' : by === 'sp' ? 'Sales Person' : 'Collection Person') : sub === 'pg' ? 'Party Group Name' : '';
    const cols: Col[] = [{ k: 'name', l: first }, ...(secondL ? [{ k: 'brk', l: secondL }] : []), { k: 'addr', l: 'Address Details' }, { k: 'mobile', l: 'Mobile No' }, { k: 'pg', l: 'Party Group' },
      { k: 'led', l: 'Ledger Balance', t: 'n', sum: true }, { k: 'pending', l: 'Outstanding Balance', t: 'n', sum: true }, { k: 'diff', l: 'DiffAmt', t: 'n', sum: true },
      { k: 'd30', l: '0 To 30 Days', t: 'n', sum: true }, { k: 'd31', l: '31 To 60 Days', t: 'n', sum: true }, { k: 'd61', l: '61 To 90 Days', t: 'n', sum: true }, { k: 'd91', l: '91 To 120 Days', t: 'n', sum: true },
      { k: 'd120', l: 'Above 120 Days', t: 'n', sum: true }, { k: 'company', l: 'Company Name' }, { k: 'gname', l: 'Group Name' }, { k: 'msme', l: 'Msme Type' }, { k: 'area', l: 'Area' }, { k: 'city', l: 'City' }, { k: 'state', l: 'State' }];
    return { cols, rows: out };
  },

  async stkled(f) {
    const lot = f.format === 'Stock Ledger Lot Wise';
    const k = lot ? sql`s.item_id, s.lot` : sql`s.item_id`;
    const op = await ex(f, sql`with s as (${tlSql(f)}) select s.item_id as id, ${lot ? sql`s.lot` : sql`''`} as lot, sum(s."in" - s."out") as q, sum(s."inBox" - s."outBox") as b from s where s.date < ${f.from} group by ${k}`);
    const ent = await ex(f, sql`with s as (${tlSql(f)}) select s.item_id as id, i.name as item, s.date, s.type, s.number, coalesce(p.name, '') as party, s.lot, s.grade, s."in", s."out", s."inBox", s."outBox"
      from s join items i on i.id = s.item_id left join accounts p on p.id = s.party_id where s.date >= ${f.from} ${f.partyId ? sql`and s.party_id = ${f.partyId}` : sql``}
      order by i.name, ${lot ? sql`s.lot,` : sql``} s.date, s.vid, s.lid limit 150000`);
    const om = new Map(op.map((r) => [`${r.id}|${r.lot}`, r]));
    const names = new Map(ent.map((e) => [Number(e.id), e.item]));
    const q3 = (x: number) => Math.round(x * 1000) / 1000;
    const bal = new Map<string, [number, number]>(); const rows: Row[] = [];
    const openRow = (id: number, l: string) => { const o = om.get(`${id}|${l}`); const v: [number, number] = [n(o?.q), n(o?.b)]; bal.set(`${id}|${l}`, v); rows.push({ item: names.get(id), lot: l, date: null, type: 'Opening', number: '', party: '', grade: '', inBox: 0, in: 0, outBox: 0, out: 0, boxes: v[1], balance: q3(v[0]) }); };
    for (const e of ent) {
      const l = lot ? String(e.lot) : ''; const key = `${e.id}|${l}`;
      if (!bal.has(key)) openRow(Number(e.id), l);
      const b = bal.get(key)!; b[0] += n(e.in) - n(e.out); b[1] += n(e.inBox) - n(e.outBox);
      rows.push({ item: e.item, lot: e.lot, date: d10(e.date), type: tl(e.type), number: e.number, party: e.party, grade: e.grade, inBox: n(e.inBox), in: n(e.in), outBox: n(e.outBox), out: n(e.out), boxes: b[1], balance: q3(b[0]) });
    }
    // items with an opening and no movement in the period
    const itemNames = new Map((await ex(f, sql`select id, name from items where id in ${list([0, ...op.map((r) => Number(r.id))])}`)).map((r) => [Number(r.id), r.name]));
    for (const o of op) { const key = `${o.id}|${o.lot}`; if (!bal.has(key) && Math.abs(n(o.q)) > 0.0005) { names.set(Number(o.id), itemNames.get(Number(o.id))); openRow(Number(o.id), String(o.lot)); } }
    rows.sort((a, b) => String(a.item).localeCompare(String(b.item)) || String(a.lot).localeCompare(String(b.lot)) || (a.type === 'Opening' ? -1 : b.type === 'Opening' ? 1 : String(a.date).localeCompare(String(b.date))));
    return { group: lot ? 'lot' : 'item', note: 'Trading stock as the old Tradding_ItemLedger: purchases and sale returns in; purchase returns, sale bills and unbilled dispatch challans out',
      cols: [{ k: 'item', l: 'Item' }, { k: 'lot', l: 'Lot' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'type', l: 'Type' }, { k: 'number', l: 'Vch. no' }, { k: 'party', l: 'Party' }, { k: 'grade', l: 'Grade' },
        { k: 'inBox', l: 'In box', t: 'i', sum: true }, { k: 'in', l: 'In qty', t: 'q', sum: true }, { k: 'outBox', l: 'Out box', t: 'i', sum: true }, { k: 'out', l: 'Out qty', t: 'q', sum: true }, { k: 'boxes', l: 'Bal. box', t: 'i' }, { k: 'balance', l: 'Balance', t: 'q' }], rows };
  },

  async stkgrp(f) {
    const byItem = f.format === 'Item Wise Summary';
    const rows = await ex(f, sql`with s as (${tlSql(f)}) select ${byItem ? sql`i.name` : sql`coalesce(ig.name, '(no group)')`} as name,
        sum(case when s.date < ${f.from} then s."in" - s."out" else 0 end) as opening, sum(case when s.date >= ${f.from} then s."in" else 0 end) as "in",
        sum(case when s.date >= ${f.from} then s."out" else 0 end) as out, sum(s."in" - s."out") as closing, sum(s."inBox" - s."outBox") as boxes
      from s join items i on i.id = s.item_id left join item_groups ig on ig.id = i.group_id
      group by 1 having abs(sum(s."in" - s."out")) > 0.0005 or sum(case when s.date >= ${f.from} then s."in" + s."out" else 0 end) <> 0 order by 1`);
    const q3 = (x: unknown) => Math.round(n(x) * 1000) / 1000;
    return { cols: [{ k: 'name', l: byItem ? 'Item' : 'Item group' }, { k: 'opening', l: 'Opening', t: 'q', sum: true }, { k: 'in', l: 'In', t: 'q', sum: true }, { k: 'out', l: 'Out', t: 'q', sum: true }, { k: 'boxes', l: 'Closing box', t: 'i', sum: true }, { k: 'closing', l: 'Closing', t: 'q', sum: true }],
      rows: rows.map((r) => ({ name: r.name, opening: q3(r.opening), in: q3(r.in), out: q3(r.out), boxes: q3(r.boxes), closing: q3(r.closing) })) };
  },

  async trdstk(f) {
    // old sp_TreadingStockLedger @ReportIndex 0 / 1 / 2
    const lvl = f.format === 'Item Wise' ? 1 : f.format.endsWith('Lot Wise') ? 2 : 0;
    const keys = lvl === 1 ? sql`i.name, ''::text, ''::text, ''::text` : lvl === 2 ? sql`i.name, s.brand, s.grade, s.lot` : sql`i.name, s.brand, s.grade, ''::text`;
    const rows = await ex(f, sql`with s as (${tlSql(f)}) select ${keys}, 
        sum(case when s.date < ${f.from} then s."inBox" - s."outBox" else 0 end) as "opnBox", sum(case when s.date < ${f.from} then s."in" - s."out" else 0 end) as opening,
        sum(case when s.date >= ${f.from} then s."inBox" else 0 end) as "inBox", sum(case when s.date >= ${f.from} then s."in" else 0 end) as "in",
        sum(case when s.date >= ${f.from} then s."outBox" else 0 end) as "outBox", sum(case when s.date >= ${f.from} then s."out" else 0 end) as out,
        sum(s."inBox" - s."outBox") as "cloBox", sum(s."in" - s."out") as closing
      from s join items i on i.id = s.item_id group by 1, 2, 3, 4 having round(sum(s."in" - s."out"), 3) <> 0 or sum(case when s.date >= ${f.from} then s."in" + s."out" else 0 end) <> 0 order by 1, 2, 3, 4`);
    const q3 = (x: unknown) => Math.round(n(x) * 1000) / 1000;
    const vals = rows.map((r) => { const v = Object.values(r); return { item: v[0], brand: v[1], grade: v[2], lot: v[3], opnBox: n(r.opnBox), opening: q3(r.opening), inBox: n(r.inBox), in: q3(r.in), outBox: n(r.outBox), out: q3(r.out), cloBox: n(r.cloBox), closing: q3(r.closing) }; });
    const keyCols: Col[] = [{ k: 'item', l: 'Item' }, ...(lvl === 1 ? [] : [{ k: 'brand', l: 'Brand' }, { k: 'grade', l: 'Grade' }]), ...(lvl === 2 ? [{ k: 'lot', l: 'Lot' }] : [])];
    return { group: lvl === 1 ? undefined : 'item', cols: [...keyCols, { k: 'opnBox', l: 'Opn box', t: 'i', sum: true }, { k: 'opening', l: 'Opn qty', t: 'q', sum: true }, { k: 'inBox', l: 'In box', t: 'i', sum: true }, { k: 'in', l: 'In qty', t: 'q', sum: true },
      { k: 'outBox', l: 'Out box', t: 'i', sum: true }, { k: 'out', l: 'Out qty', t: 'q', sum: true }, { k: 'cloBox', l: 'Clo box', t: 'i', sum: true }, { k: 'closing', l: 'Clo qty', t: 'q', sum: true }], rows: vals };
  },

  async stkpivot(f) {
    const dim = f.format === 'Item × Godown' ? sql`coalesce(g.name, '-')` : f.format === 'Item × Lot' ? sql`coalesce(nullif(s.lot, ''), '-')` : sql`s.grade`;
    const rows = await ex(f, sql`with s as (${tlSql(f)}) select i.name as item, ${dim} as d, sum(s."in" - s."out") as q from s join items i on i.id = s.item_id left join godowns g on g.id = s.godown_id
      group by 1, 2 having abs(sum(s."in" - s."out")) > 0.0005 order by 1, 2`);
    const ds = [...new Set(rows.map((r) => String(r.d)))].sort();
    if (ds.length > 80) throw unprocessable(`${ds.length} columns — choose Item × Grade or Item × Godown`);
    const m = new Map<string, Row>();
    for (const r of rows) { const x = m.get(String(r.item)) ?? { item: r.item, total: 0 }; x[String(r.d)] = Math.round(n(r.q) * 1000) / 1000; x.total = Math.round((n(x.total) + n(r.q)) * 1000) / 1000; m.set(String(r.item), x); }
    return { note: `Closing stock as on ${f.to}`, cols: [{ k: 'item', l: 'Item' }, ...ds.map((d) => ({ k: d, l: d, t: 'q' as const, sum: true })), { k: 'total', l: 'Total', t: 'q', sum: true }], rows: [...m.values()] };
  },

  soreg: (f) => orders(f, 'SALES_ORDER'),
  poreg: (f) => orders(f, 'PURCHASE_ORDER'),

  async dispreg(f) {
    const base = sql`from vouchers v join voucher_lines l on l.voucher_id = v.id left join items i on i.id = l.item_id left join accounts p on p.id = v.party_id
      where ${scope(f)} and v.type = 'DISPATCH_SCHEDULE'`;
    const billed = sql`(coalesce(v.extra->>'saleBillNo', '') <> '' or exists (select 1 from voucher_lines c join vouchers cv on cv.id = c.voucher_id where c.source_line_id = l.id and cv.type = 'SALE_BILL' and cv.status <> 'CANCELLED'))`;
    if (f.format === 'Dispatch Party Wise Summary') {
      const rows = await ex(f, sql`select coalesce(p.name, '') as party, count(distinct v.id) as challans, sum(l.pcs) as pcs, sum(l.qty) as qty, sum(l.qty * l.rate) as amount ${base} group by 1 order by 1`);
      return { cols: [{ k: 'party', l: 'Party' }, { k: 'challans', l: 'Challans', t: 'i', sum: true }, { k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'amount', l: 'Amount', t: 'n', sum: true }],
        rows: num(rows, ['amount']).map((r) => ({ ...r, challans: n(r.challans), pcs: n(r.pcs), qty: n(r.qty) })) };
    }
    const rows = await ex(f, sql`select v.date, v.number, coalesce(p.name, '') as party, coalesce(i.name, '') as item, coalesce(l.lot_no, '') as lot, coalesce(l.grade, '') as grade, l.pcs, l.qty, l.rate, l.qty * l.rate as amount,
        coalesce(v.extra->>'saleBillNo', '') as bill, coalesce(v.vehicle_no, '') as vehicle, ${billed} as billed, ${coShort} as com
      ${base} ${f.format === 'Pending Bill (Not Billed)' ? sql`and not ${billed}` : sql``} order by v.date, v.seq, v.id, l.line_no limit 100000`);
    return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Challan no' }, { k: 'party', l: 'Party' }, { k: 'item', l: 'Item' }, { k: 'lot', l: 'Lot' }, { k: 'grade', l: 'Grade' }, { k: 'pcs', l: 'Boxes', t: 'i', sum: true }, { k: 'qty', l: 'Qty', t: 'q', sum: true },
      { k: 'rate', l: 'Rate', t: 'p' }, { k: 'amount', l: 'Amount', t: 'n', sum: true }, { k: 'bill', l: 'Sale bill' }, { k: 'vehicle', l: 'Vehicle' }, { k: 'com', l: 'Company' }],
      rows: num(rows, ['amount']).map((r) => ({ ...r, date: d10(r.date), pcs: n(r.pcs), qty: n(r.qty), rate: n(r.rate) })) };
  }
};

/** Bank book / Cash book (old CASH_BANK_LEDGER on the LEDGER view) and the collection / payment reports */
async function book(f: F, kind: 'BANK' | 'CASH'): Promise<Out> {
  const accs = await ex(f, sql`select a.id, a.name from accounts a where a.company_id = ${f.ctx.mcId} and a.kind = ${kind}
    and exists (select 1 from ledger_entries e where e.account_id = a.id and e.company_id in ${list(f.cos)} and e.ledger_period = ${f.ctx.period} and e.date <= ${f.to}) order by a.name`);
  if (!accs.length) return { cols: [], rows: [] };
  const ids = accs.map((a) => Number(a.id));
  if (f.format === 'Collection Report' || f.format === 'Payment Report') {
    const t = f.format === 'Collection Report' ? 'RECEIPT' : 'PAYMENT';
    const rows = await ex(f, sql`select v.date, v.number, coalesce(p.name, '') as party, coalesce(b.name, '') as bank, coalesce(v.instrument_no, '') as chq, v.net_amount as amount, coalesce(v.narration, v.remark, '') as narration, ${coShort} as com
      from vouchers v left join accounts p on p.id = v.party_id left join accounts b on b.id = v.bank_account_id where ${scope(f)} and v.type = ${t} and coalesce(v.bank_account_id, 0) in ${list(ids)} order by v.date, v.seq, v.id`);
    return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Vch. no' }, { k: 'party', l: 'Party' }, { k: 'bank', l: kind === 'BANK' ? 'Bank' : 'Cash' }, { k: 'chq', l: 'Chq no' }, { k: 'amount', l: 'Amount', t: 'n', sum: true }, { k: 'narration', l: 'Narration' }, { k: 'com', l: 'Company' }],
      rows: num(rows, ['amount']).map((r) => ({ ...r, date: d10(r.date) })) };
  }
  const op = new Map((await ex(f, sql`select account_id as id, sum(debit - credit) as b from ledger_entries where account_id in ${list(ids)} and company_id in ${list(f.cos)} and ledger_period = ${f.ctx.period} and date < ${f.from} group by 1`)).map((r) => [Number(r.id), r2(n(r.b))]));
  if (f.format.endsWith('Summary')) {
    const mv = new Map((await ex(f, sql`select account_id as id, sum(debit) as dr, sum(credit) as cr from ledger_entries where account_id in ${list(ids)} and company_id in ${list(f.cos)} and ledger_period = ${f.ctx.period} and date between ${f.from} and ${f.to} group by 1`)).map((r) => [Number(r.id), r]));
    return { cols: [{ k: 'name', l: kind === 'BANK' ? 'Bank' : 'Cash' }, { k: 'opening', l: 'Opening (Dr +)', t: 'n', sum: true }, { k: 'debit', l: 'Receipts', t: 'n', sum: true }, { k: 'credit', l: 'Payments', t: 'n', sum: true }, { k: 'closing', l: 'Closing (Dr +)', t: 'n', sum: true }],
      rows: accs.map((a) => { const o = op.get(Number(a.id)) ?? 0; const m = mv.get(Number(a.id)); return { name: a.name, opening: o, debit: r2(n(m?.dr)), credit: r2(n(m?.cr)), closing: r2(o + n(m?.dr) - n(m?.cr)) }; }) };
  }
  const ent = await ex(f, sql`select e.account_id as id, e.date, v.number, v.type, coalesce(ca.name, '') as particulars, coalesce(v.instrument_no, '') as chq, coalesce(e.narration, '') as narration, e.debit, e.credit
    from ledger_entries e left join vouchers v on v.id = e.voucher_id left join accounts ca on ca.id = e.contra_account_id
    where e.account_id in ${list(ids)} and e.company_id in ${list(f.cos)} and e.ledger_period = ${f.ctx.period} and e.date between ${f.from} and ${f.to} and e.debit <> e.credit and coalesce(e.subtype, '') <> 'OPENING'
    order by e.account_id, e.date, v.id, e.id limit 100000`);
  const name = new Map(accs.map((a) => [Number(a.id), String(a.name)]));
  const bal = new Map<number, number>(); const rows: Row[] = [];
  for (const e of ent) {
    const id = Number(e.id);
    if (!bal.has(id)) { const o = op.get(id) ?? 0; bal.set(id, o); rows.push({ book: name.get(id), date: null, number: '', type: '', particulars: 'Opening balance', chq: '', narration: '', debit: 0, credit: 0, balance: o }); }
    const b = r2((bal.get(id) ?? 0) + n(e.debit) - n(e.credit)); bal.set(id, b);
    rows.push({ book: name.get(id), date: d10(e.date), number: e.number, type: tl(e.type), particulars: e.particulars, chq: e.chq, narration: e.narration, debit: r2(n(e.debit)), credit: r2(n(e.credit)), balance: b });
  }
  return { group: 'book', cols: [{ k: 'book', l: kind === 'BANK' ? 'Bank' : 'Cash' }, { k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Vch. no' }, { k: 'type', l: 'Type' }, { k: 'particulars', l: 'Particulars' }, { k: 'chq', l: 'Chq no' },
    { k: 'narration', l: 'Narration' }, { k: 'debit', l: 'Receipt (Dr)', t: 'n', sum: true }, { k: 'credit', l: 'Payment (Cr)', t: 'n', sum: true }, { k: 'balance', l: 'Balance (Dr +)', t: 'n' }], rows };
}

/** sales / purchase order register: order lines with what was dispatched / purchased against them */
async function orders(f: F, type: 'SALES_ORDER' | 'PURCHASE_ORDER'): Promise<Out> {
  const against = type === 'SALES_ORDER' ? `'DISPATCH_SCHEDULE', 'SALE_BILL'` : `'PURCHASE_BILL'`;
  const base = sql`from vouchers v join voucher_lines l on l.voucher_id = v.id left join items i on i.id = l.item_id left join accounts p on p.id = v.party_id left join persons br on br.id = v.broker_id
    where ${scope(f)} and v.type = ${type}`;
  const done = sql`coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id where c.order_line_id = l.id and cv.type in (${sql.raw(against)}) and cv.status <> 'CANCELLED'), 0)`;
  if (f.format === 'Order Summary Register') {
    const rows = await ex(f, sql`select v.date, v.number, coalesce(p.name, '') as party, coalesce(br.name, '') as broker, sum(l.qty) as qty, v.net_amount as net, v.status, ${coShort} as com ${base}
      group by v.id, p.name, br.name order by v.date, v.seq, v.id`);
    return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Order no' }, { k: 'party', l: 'Party' }, { k: 'broker', l: 'Broker' }, { k: 'qty', l: 'Qty', t: 'q', sum: true }, { k: 'net', l: 'Net amount', t: 'n', sum: true }, { k: 'status', l: 'Status' }, { k: 'com', l: 'Company' }],
      rows: num(rows, ['net']).map((r) => ({ ...r, date: d10(r.date), qty: n(r.qty) })) };
  }
  const rows = await ex(f, sql`select v.date, v.number, coalesce(p.name, '') as party, coalesce(br.name, '') as broker, coalesce(i.name, '') as item, coalesce(l.lot_no, '') as lot, coalesce(l.grade, '') as grade,
      l.qty, l.rate, l.qty * l.rate as amount, ${done} as done, l.qty - ${done} as pending, coalesce(l.line_status, v.status::text) as status, ${coShort} as com ${base}
    ${f.format === 'Pending Order Register' ? sql`and l.qty - ${done} > 0.0005 and coalesce(l.line_status, '') not in ('CLOSED', 'CANCELLED') and v.status::text not in ('CLOSED')` : sql``}
    order by v.date, v.seq, v.id, l.line_no limit 100000`);
  const q3 = (x: unknown) => Math.round(n(x) * 1000) / 1000;
  return { cols: [{ k: 'date', l: 'Date', t: 'd' }, { k: 'number', l: 'Order no' }, { k: 'party', l: 'Party' }, { k: 'broker', l: 'Broker' }, { k: 'item', l: 'Item' }, { k: 'lot', l: 'Lot' }, { k: 'grade', l: 'Grade' }, { k: 'qty', l: 'Order qty', t: 'q', sum: true },
    { k: 'rate', l: 'Rate', t: 'p' }, { k: 'amount', l: 'Amount', t: 'n', sum: true }, { k: 'done', l: type === 'SALES_ORDER' ? 'Dispatched' : 'Purchased', t: 'q', sum: true }, { k: 'pending', l: 'Pending', t: 'q', sum: true }, { k: 'status', l: 'Status' }, { k: 'com', l: 'Company' }],
    rows: num(rows, ['amount']).map((r) => ({ ...r, date: d10(r.date), qty: q3(r.qty), rate: n(r.rate), done: q3(r.done), pending: q3(r.pending) })) };
}
