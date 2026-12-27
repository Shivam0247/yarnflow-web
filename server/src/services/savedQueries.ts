/**
 * The old software's saved query reports (RegMaster + RegSubMaster): the Manage Desk / dashboard tabs
 * (Orders, Bills, Bank-Cash, Debit / Credit Note) and the report menus that run a saved SQL.
 * Each old query is ported to YarnFlow's tables and returns the same column names, so the old grid
 * definition (caption, order, visible, decimals, Sum / Count) in assets/saved-queries.json applies as before.
 * Filters are added the way the old screen added them: date range, selected companies, cost centres,
 * plus the query's fixed conditions.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql, type SQL } from 'drizzle-orm';
import { notFound, unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import { memo } from '../lib/cache.js';
import type { Ctx } from './context.js';
import * as rep from './reports.js';
import * as trading from './trading.js';
import { outstandingPrint } from './outstandingPrint.js';

type Row = Record<string, unknown>;
export interface SqCol { sel: string; cap: string; sum: string | null; filter: string | null; show: boolean; seq: number; dec: number | null; fmt: string | null }
export interface SqDef { regId: number; name: string; type: string | null; bookList: number; mode: string | null; cols: SqCol[] | null; conds: string[] | null }

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/saved-queries.json');
let defs: SqDef[] | null = null;
/** the grid layouts the team saved on the old Manage Desk (Creatives\\Layout\\TradingDashboard): visible columns, order, widths, grouping */
interface DeskLayout { cols: { field: string; width: number; caption: string | null }[]; group: string[]; sort: [string, string][]; groupSummary: string[] }
let layouts: Record<string, DeskLayout> | null = null;
const layoutOf = (key: string) => (layouts ??= JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/desk-layouts.json'), 'utf8')) as Record<string, DeskLayout>)[key] ?? null;
const all = () => (defs ??= JSON.parse(fs.readFileSync(FILE, 'utf8')) as SqDef[]);

export interface SqFilter { from: string; to: string; companies?: string; costCenters?: string; type?: string; status?: string }
type Port = (ctx: Ctx, f: SqFilter) => Promise<Row[]>;
const PORTS: Record<number, Port> = {};

/** field name the old grid bound to: the alias after the last dot */
export const fieldOf = (sel: string) => sel.replace(/[[\]]/g, '').split('.').pop()!.trim();

export function listSaved(type?: string, bookLists?: number[]) {
  return all()
    .filter((d) => (!type || d.type === type) && (!bookLists || bookLists.includes(d.bookList)))
    .map((d) => ({ regId: d.regId, name: d.name, type: d.type, bookList: d.bookList, mode: d.mode, available: !!PORTS[d.regId] }));
}

export async function runSaved(ctx: Ctx, regId: number, f: SqFilter) {
  const d = all().find((x) => x.regId === regId);
  if (!d) throw notFound('Report format');
  const port = PORTS[regId];
  if (!port) throw unprocessable(`"${d.name}" is not available yet`);
  const rows = await port(ctx, await safeFilter(ctx, f));
  const cols = (d.cols ?? []).map((c) => ({ ...c, field: fieldOf(c.sel) }));
  // no grid definition saved: the old grid showed every column of the query
  const shown = cols.some((c) => c.show) ? cols : Object.keys(rows[0] ?? {}).map((k, i) => ({ sel: k, cap: k, sum: null, filter: null, show: true, seq: i, dec: null, fmt: null, field: k }));
  return { regId, name: d.name, mode: d.mode, cols: shown, rows, layout: layoutOf(String(regId)) };
}

/* ------------------------------------------------------------------ filters */
/**
 * The filter as asked, limited to what this user's books may show: dates as dates, companies only of this group
 * (the company signed in to and its branches), cost centres only of those companies. Anything else is dropped, so a
 * report can never read another group's books.
 */
async function safeFilter(ctx: Ctx, f: SqFilter): Promise<SqFilter> {
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  if (!DAY.test(f.from) || !DAY.test(f.to)) throw unprocessable('Dates as YYYY-MM-DD');
  if (f.from > f.to) throw unprocessable('From date is after To date');
  const group = (await ctx.db.execute<{ id: number }>(sql`select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId}`)).rows.map((r) => Number(r.id));
  const co = ids(f.companies).filter((n) => group.includes(n));
  const ccIds = ids(f.costCenters);
  const cc = ccIds.length ? (await ctx.db.execute<{ id: number }>(sql`select id from cost_centers where company_id in ${sql.raw('(' + group.join(',') + ')')} and id in ${sql.raw('(' + ccIds.join(',') + ')')}`)).rows.map((r) => Number(r.id)) : [];
  return { ...f, companies: co.join(',') || undefined, costCenters: cc.join(',') || undefined };
}
const ids = (v?: string) => (v ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
/** company + cost centre + date range on a voucher alias */
function scope(ctx: Ctx, f: SqFilter, v = 'v', dateCol = 'date'): SQL {
  const co = ids(f.companies), cc = ids(f.costCenters);
  return sql.raw(
    (co.length ? ` and ${v}.company_id in (${co.join(',')})` : ` and ${v}.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`) +
      (cc.length ? ` and ${v}.cost_center_id in (${cc.join(',')})` : '') +
      ` and ${v}.${dateCol} between '${f.from.replace(/'/g, '')}' and '${f.to.replace(/'/g, '')}'`
  );
}
const N = (v: unknown) => Number(v ?? 0) || 0;

/** party-group outstanding as the old PartyGroupWiseOs view: amount and the largest overdue days per group */
/** both are sums over the whole ledger, the same for every report of one day: kept until the next save */
const groupOs = (ctx: Ctx, asOn: string) => memo(`sq-gos|${ctx.companyId}|${ctx.mcId}|${ctx.period}|${asOn}`, 600_000, () => groupOsNow(ctx, asOn));
const balances = (ctx: Ctx, asOn: string) => memo(`sq-bal|${ctx.period}|${asOn}`, 600_000, () => balancesNow(ctx, asOn));
async function groupOsNow(ctx: Ctx, asOn: string) {
  const os = await rep.outstandingAsOn(ctx, 'receivable', asOn);
  const pg = await ctx.db.execute<Row>(sql`select id, coalesce(party_group_id, id) as g from accounts where company_id = ${ctx.mcId}`);
  const groupOf = new Map(pg.rows.map((r) => [Number(r.id), Number(r.g)]));
  const m = new Map<number, { amt: number; days: number }>();
  for (const b of os.bills as unknown as { partyId: number; pending: number; days: number }[]) {
    const g = groupOf.get(b.partyId) ?? b.partyId;
    const t = m.get(g) ?? { amt: 0, days: 0 };
    t.amt += N(b.pending); if (N(b.pending) > 0) t.days = Math.max(t.days, N(b.days));
    m.set(g, t);
  }
  return m;
}
/** party balance in a company (PBALANCE): debit − credit up to the date */
async function balancesNow(ctx: Ctx, asOn: string) {
  const r = await ctx.db.execute<Row>(sql`select company_id as c, account_id as a, sum(debit - credit) as b from ledger_entries where ledger_period = ${ctx.period} and date <= ${asOn} group by 1, 2`);
  return new Map(r.rows.map((x) => [x.c + '|' + x.a, r2(N(x.b))]));
}

/* ------------------------------------------------------------------ bills (BookList 0–3): 237, 238, 239, 240 */
function saleBills(subtype: string): Port {
  return async (ctx, f) => {
    const bal = subtype === 'SAL' ? await balances(ctx, f.to) : null;
    const res = await ctx.db.execute<Row>(sql`
      select c.name as "CompanyName", cc.name as "CostCenter", v.date as "Sal_Date", v.number as "Sal_Id", it.name as "I_NAME", l.brand as "Desc_Name",
        l.qty as "SalS_Weight", l.rate as "SalS_Rate", v.company_id as "ComCode", v.cost_center_id as "CostcenterCode",
        coalesce((l.extra->>'grossAmt')::numeric, l.basic_amount) as "SalS_GrossAmt", p.name as "P_Name", v.remark as "Sal_Rmk",
        l.disc_pct as "DisPer", l.disc_amount as "DisAmt", 0 as "PalletDisPer", 0 as "PalletDisAmt", 0 as "Diskgs", 0 as "DiskgsAmt",
        pg.name as "Mistry", sp.name as "SalesPerson", v.party_id as pid
      from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join companies c on c.id = v.company_id
        left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id left join persons pg on pg.id = p.party_group_id
        left join persons sp on sp.id = coalesce(v.sales_person_id, p.sales_person_id)
      where v.subtype = ${subtype} and v.status <> 'CANCELLED' ${scope(ctx, f)}
      order by v.date, v.number, l.line_no`);
    return res.rows.map(({ pid, ...r }) => (bal ? { ...r, PartyBalance: bal.get(r.ComCode + '|' + pid) ?? 0 } : r));
  };
}
PORTS[237] = saleBills('SAL');
PORTS[239] = saleBills('SALRTN');

function purchaseBills(subtype: string): Port {
  return async (ctx, f) => {
    const res = await ctx.db.execute<Row>(sql`
      select c.name as "CompanyName", cc.name as "CostCenter", v.date as "Pur_Date", coalesce(nullif(v.ref_no, ''), v.number) as "Pur_Invno", it.name as "I_NAME", l.brand as "Desc_Name",
        round(l.qty, 3) as "PurS_Weight", round(l.rate, 3) as "PurS_Rate", v.company_id as "ComCode", v.cost_center_id as "CostcenterCode",
        coalesce((l.extra->>'grossAmt')::numeric, l.basic_amount) as "Pur_GrossAmt", p.name as "P_Name", v.remark as "Pur_Rmk"
      from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join companies c on c.id = v.company_id
        left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id
      where v.subtype = ${subtype} and v.status <> 'CANCELLED' ${scope(ctx, f)}
      order by v.date, v.number, l.line_no`);
    return res.rows;
  };
}
PORTS[238] = purchaseBills('PUR');
PORTS[240] = purchaseBills('PURRTN');

/* ------------------------------------------------------------------ orders (BookList 15 / 16): 235, 236, 252 */
const O_STATUS = sql.raw(`case when v.status = 'CANCELLED' then coalesce(l.extra->>'st24', 'CANCEL') when coalesce(v.extra->>'approvedQ', case when v.status = 'PENDING_APPROVAL' then '0' else '1' end) = '0' then 'HOLD'
  else coalesce(l.extra->>'st24', case when l.line_status = 'CLOSED' then 'CLOSE' else 'PENDING' end) end`);
const S_STATUS = sql.raw(`coalesce(l.extra->>'st24', case when v.status = 'CANCELLED' then 'CANCEL' when l.line_status = 'CLOSED' then 'CLOSE' else 'PENDING' end)`);

PORTS[235] = async (ctx, f) => {
  const [os, bal] = await Promise.all([groupOs(ctx, f.to), balances(ctx, f.to)]);
  const res = await ctx.db.execute<Row>(sql`
    select c.name as "CompanyName", cc.name as "CostCenter", v.date as "Sal_Date", v.number as "Sal_Id", it.name as "I_NAME", l.brand as "Desc_Name",
      l.qty as "SalS_Qty", l.rate as "SalS_Rate", ${S_STATUS} as "Sals_Status", v.company_id as "ComCode", v.cost_center_id as "Sal_CostCenter", p.name as "P_Name",
      sp.name as "SalesPerson", u.name as username, ${O_STATUS} as "O_Status", br.name as "Broker", coalesce((l.extra->>'lastRate')::numeric, 0) as "Pur_Rate",
      round(l.rate - coalesce((l.extra->>'lastRate')::numeric, 0), 2) as "DiffRate", pg.name as "Mistry", pg.phone as "MobileNo", pgc.contact as "ContactPerson",
      concat_ws(' ', p.address1, p.address2) as "P_OAdd", p.credit_days as "P_CrDay", coalesce(nullif(p.extra->>'P_LockDays', '')::numeric, 0) as "P_LockDays",
      coalesce(p.party_group_id, p.id) as g, p.id as pid
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join companies c on c.id = v.company_id
      left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id left join persons pg on pg.id = p.party_group_id
      left join lateral (select pg.extra->>'Brk_ContactPerson' as contact) pgc on true
      left join persons sp on sp.id = v.sales_person_id left join persons br on br.id = v.broker_id left join users u on u.id = v.created_by_id
    where v.type = 'SALES_ORDER' ${scope(ctx, f)}
    order by v.date, v.number, l.line_no`);
  return res.rows.map(({ g, pid, ...r }) => {
    const o = os.get(Number(g)) ?? { amt: 0, days: 0 };
    return { ...r, BALANCE: bal.get(r.ComCode + '|' + pid) ?? 0, OsAmount: r2(o.amt), DiffDays: Math.max(0, o.days - N(r.P_LockDays)) };
  });
};

PORTS[236] = async (ctx, f) => {
  const res = await ctx.db.execute<Row>(sql`
    select c.name as "CompanyName", cc.name as "CostCenter", v.date as "Sal_Date", v.number as "Sal_Id", it.name as "I_NAME", l.brand as "Desc_Name",
      l.qty as "SalS_Qty", l.rate as "SalS_Rate", v.company_id as "ComCode", v.cost_center_id as "Sal_CostCenter", p.name as "P_Name", sp.name as "SalesPerson",
      u.name as username, ${O_STATUS} as "O_Status", br.name as "Broker",
      (select string_agg(distinct l2.grade, ',') from voucher_lines l2 where l2.voucher_id = v.id and l2.grade is not null) as "Grade"
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join companies c on c.id = v.company_id
      left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id
      left join persons sp on sp.id = v.sales_person_id left join persons br on br.id = v.broker_id left join users u on u.id = v.created_by_id
    where v.type = 'PURCHASE_ORDER' ${scope(ctx, f)}
    order by v.date, v.number, l.line_no`);
  return res.rows;
};

/** Total Pending Booking: sales-order lines with what was dispatched, status as chosen (Pending by default) */
PORTS[252] = async (ctx, f) => {
  const status = (f.status || 'PENDING').toUpperCase();
  const os = await groupOs(ctx, f.to);
  const res = await ctx.db.execute<Row>(sql`
    select v.number as "Sal_Id", v.date as "Sal_Date", p.name as "P_Name", dp.name as "DelParty", su.name as "SuppName", it.name as "I_Name", l.brand as "Brand",
      l.lot_no as "Sals_LotNumber", l.lot_no as "Sals_LotNo", l.qty as "Ord_Qty", x."ordQty" - x.pending as "DispSchQty", x.pending as "PendingQty",
      round(l.rate, 2) as "SalS_Rate", br.name as "Architect", pg.name as "Mistry", ${S_STATUS} as "Sals_Status", v.remark as "Sal_Rmk", v.credit_days as "Ord_CrDays",
      v.brokerage_rate as "Sal_BrkPerRate", v.brokerage_rate as "Sal_BrkKgs", v.sales_person_id as "Sal_SalesPersonCode", sp.name as "Brk_Name",
      concat_ws(E'\\r\\n', p.name, concat_ws(' ', p.address1, p.address2)) as "PARTY_ADD", concat_ws(E'\\r\\n', dp.name, concat_ws(' ', dp.address1, dp.address2)) as "DELPARTY_ADD",
      l.grade as "Grade", p.mobile as "P_OMobile", v.company_id as "ComCode", v.cost_center_id as "Sal_CostCenter", p.id as "P_Code", dp.id as "Del_P_Code",
      it.id as "I_Code", coalesce(p.party_group_id, p.id) as "P_MtryCode", p.broker_id as "P_BrCode"
    from (${trading.pendingSalesOrderLinesSql(ctx, { companies: f.companies })}) x
      join vouchers v on v.id = x."voucherId" join voucher_lines l on l.id = x.id left join items it on it.id = x."itemId"
      left join accounts p on p.id = v.party_id left join accounts dp on dp.id = v.delivery_party_id left join accounts su on su.id = nullif(v.extra->>'supplierId', '')::int
      left join persons pg on pg.id = p.party_group_id left join persons br on br.id = v.broker_id left join persons sp on sp.id = v.sales_person_id
    where true ${scope(ctx, f)} and ${S_STATUS} = ${status}
    order by v.date, v.number, l.line_no`);
  const grpPending = new Map<number, number>();
  for (const r of res.rows) grpPending.set(Number(r.P_MtryCode), (grpPending.get(Number(r.P_MtryCode)) ?? 0) + N(r.PendingQty));
  return res.rows.map((r) => {
    const o = os.get(Number(r.P_MtryCode)) ?? { amt: 0, days: 0 };
    return { ...r, OsAmount: r2(o.amt), OsDueDays: o.days, PtyGrpPeningQty: Math.round((grpPending.get(Number(r.P_MtryCode)) ?? 0) * 1000) / 1000 };
  });
};

/** Dispatch Approval Report: approved dispatch-schedule lines */
PORTS[253] = async (ctx, f) => {
  const os = await groupOs(ctx, f.to);
  const res = await ctx.db.execute<Row>(sql`
    select row_number() over (order by v.id, l.line_no) as "AutoNo", cc.name as "CostCenter", b.name as "BookName", p.name as "Party_Name", dp.name as "Delivery_Party",
      br.name as "Broker", l.lot_no as "Lot_No", it.name as "ItemName", t.name as "Transporter", v.number as "Dspt_ChallNo", v.date as "Dspt_ChallDate",
      o.number as "Dspt_OrderNo", o.date as "Dspt_OrderDate", v.lr_no as "Dspt_Lrno", v.lr_date as "Dspt_LrDate", v.vehicle_no as "Dspt_VehicalNo",
      v.company_id as "CompCode", l.pcs as "Dspt_TotBoxes", l.qty as "Dspt_TotQty", l.cops as "Dspt_TotCops", l.rate as "Dspt_Rate", l.challan_no as "Dspt_Pchno",
      l.remark1 as "Dspt_Remarks", s.number as "Sal_Id", l.brand as "Brand", l.grade as "Grade", l.amount as "Dspt_FinalAmt", coalesce(p.party_group_id, p.id) as "P_MtryCode",
      pg.name as "Mistry", ua.name as "Dspt_IsApproved", v.approved_at as "Dspt_ApprovedDt", sp.name as "SalesPerson"
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join books b on b.id = v.book_id
      left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id left join accounts dp on dp.id = v.delivery_party_id
      left join persons pg on pg.id = p.party_group_id left join persons br on br.id = v.broker_id left join transporters t on t.id = v.transporter_id
      left join voucher_lines ol on ol.id = l.order_line_id left join vouchers o on o.id = ol.voucher_id left join persons sp on sp.id = o.sales_person_id
      left join users ua on ua.id = v.approved_by_id
      left join lateral (select s.number from voucher_lines sl join vouchers s on s.id = sl.voucher_id where sl.source_line_id = l.id and s.type = 'SALE_BILL' limit 1) s on true
    where v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' and v.approved_at is not null ${scope(ctx, f)}
    order by v.id, l.line_no`);
  return res.rows.map((r) => {
    const o = os.get(Number(r.P_MtryCode)) ?? { amt: 0, days: 0 };
    return { ...r, OsAmount: r2(o.amt), OsDueDays: o.days };
  });
};

/* ------------------------------------------------------------------ debit / credit note registers: 258, 257 */
function noteRegister(types: string[]): Port {
  return async (ctx, f) => {
    const res = await ctx.db.execute<Row>(sql`
      select b.name as "Book_Name", cc.name as "Cost_Name", v.id as "JV_Code", v.number as "JV_VchNo", v.date as "JV_VchDt", p.name as "P_Name",
        v.extra->>'billNo' as "Jv_BillNo", abs(v.amount) as "DebitAmount", abs(v.amount) as "CreditAmount", coalesce(v.narration, v.remark) as "Narr_Text",
        v.subtype as "Jv_Type", coalesce(v.extra->>'secondAccount', sa.name) as "ExpAcc", coalesce((v.extra->>'beforeTax')::numeric, v.taxable_amount) as "TaxableAmt",
        (v.extra->>'cgstPct')::numeric as "Jv_CGstPer", v.cgst_amount as "JV_CGST", v.sgst_amount as "JV_SGST", (v.extra->>'sgstPct')::numeric as "Jv_SGstPer",
        (v.extra->>'igstPct')::numeric as "Jv_IGstPer", v.igst_amount as "JV_IGST", v.extra->>'tdsAccount' as "TDS_ACCOUNT", coalesce((v.extra->>'tdsAmt')::numeric, v.tds_amount) as "Jv_TDSAmt",
        v.cost_center_id as "COSTCENTERCODE", v.company_id as "COMCODE", v.extra->>'hsn' as "JV_HSNCODE", pg.name as "Mistry", p.extra->>'P_LegName' as "P_LegName"
      from vouchers v left join books b on b.id = v.book_id left join cost_centers cc on cc.id = v.cost_center_id left join accounts p on p.id = v.party_id
        left join persons pg on pg.id = p.party_group_id left join accounts sa on sa.id = nullif(v.extra->>'secondAccountId', '')::int
      where v.type in ${sql.raw('(' + types.map((t) => `'${t}'`).join(',') + ')')} and v.status <> 'CANCELLED' ${scope(ctx, f)}
      order by v.date, v.number`);
    return res.rows;
  };
}
PORTS[258] = noteRegister(['DEBIT_NOTE']);
PORTS[257] = noteRegister(['CREDIT_NOTE']);

/* ------------------------------------------------------------------ bank / cash: 249 daily receipt, 248 daily payment (RecMst_SubView) */
const REC_TYPES: Record<string, string[]> = { BANKREC: ['BANKREC', 'BANKRECON'], CASHREC: ['CASHREC'], BANKPAY: ['BANKPAY', 'BANKPAYON'], CASHPAY: ['CASHPAY'] };
function daily(kind: 'RECEIPT' | 'PAYMENT'): Port {
  return async (ctx, f) => {
    const t = REC_TYPES[f.type || (kind === 'RECEIPT' ? 'BANKREC' : 'BANKPAY')] ?? REC_TYPES.BANKREC;
    const res = await ctx.db.execute<Row>(sql`
      select v.number as "Vouchar_No", v.extra->>'slipNo' as "Slip_No", v.date as "Rec_VchDt", v.instrument_no as "Cheque_No", p.name as "Party_Name",
        bk.name as "Bank_Name", p.mobile as "Mobile",
        coalesce(v.extra->>'billNo', (select string_agg(b.number, ',' order by b.date) from bill_allocations al join vouchers b on b.id = al.bill_id where al.voucher_id = v.id)) as "Bill_No",
        v.extra->>'partyBank' as "PBankName", abs(coalesce(v.amount, v.net_amount)) as "Amount", v.company_id as "COMCODE", u.name as username, v.created_at as "Udatetime",
        trim(to_char(v.date, 'Month')) || '-' || to_char(v.date, 'YYYY') as "MONTHYEAR", v.cost_center_id as "CostcenterCode"
      from vouchers v left join accounts p on p.id = v.party_id left join accounts bk on bk.id = v.bank_account_id left join users u on u.id = v.created_by_id
      where v.type = ${kind} and v.subtype in ${sql.raw('(' + t.map((x) => `'${x}'`).join(',') + ')')} and v.status <> 'CANCELLED' ${scope(ctx, f)}
      order by v.date, v.number`);
    return res.rows;
  };
}
PORTS[249] = daily('RECEIPT');
PORTS[248] = daily('PAYMENT');

/* ------------------------------------------------------------------ purchase → dispatch → sale chain: 241, 247, 255, 254 */
/** purchase lines (PUR / AUTPUR) with the sale lines billed from them (old link: purchase code + challan + item + brand + grade) */
function purchaseSaleChain(ctx: Ctx, f: SqFilter, by: 'purchase' | 'sale') {
  const dateOn = by === 'purchase' ? scope(ctx, f, 'pv') : scope(ctx, f, 'sv');
  return sql`
    select pv.legacy_code as "Pur_Code", pv.number as "Pur_Id", pv.date as "Pur_Date", it.name as "I_NAME", pv.total_pcs as "PurS_SqMt_Ft", pv.total_qty as "PurS_Weight",
      sl.challan_no as "Dspt_ChallNo", sl.challan_date as "Dspt_ChallDate", sv.number as "Dspt_SalId", sv.legacy_code as "Sal_Code", sv.date as "Sal_Date",
      sl.qty as "SalS_Weight", sl.pcs as "SalS_SqMt_Ft", pv.company_id as "ComCode", pv.cost_center_id as "CostcenterCode", pl.brand as "BrandName", pl.grade as "GradeName",
      round(pl.rate, 2) as "PurS_Rate", round(sl.rate, 2) as "SalS_Rate", round(coalesce(sl.rate, 0) - coalesce(pl.rate, 0), 2) as "DiffRate", sl.basic_amount as "SalS_Amt", sl.taxable_amount as "Sals_TaxableAmt",
      pv.net_amount as "PurS_TaxableAmt", pv.net_amount as "Pur_NetAmt", coalesce(nullif(pv.ref_no, ''), pv.number) as "Pur_invNo", pv.ref_date as "Pur_InvDt",
      sv.date - pv.date as "DiffDays", pv.id as pid, coalesce(nullif(regexp_replace(sv.number, '\\D', '', 'g'), '')::numeric, 0) as snum
    from vouchers pv join voucher_lines pl on pl.voucher_id = pv.id left join items it on it.id = pl.item_id
      ${by === 'purchase' ? sql`left` : sql``} join voucher_lines sl on sl.extra->>'purchaseCode' = pv.legacy_code and btrim(coalesce(sl.extra->>'purChallan', '')) = btrim(coalesce(pl.challan_no, ''))
        and sl.item_id = pl.item_id and coalesce(sl.grade, '') = coalesce(pl.grade, '') and coalesce(sl.brand, '') = coalesce(pl.brand, '')
      ${by === 'purchase' ? sql`left` : sql``} join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED'
    where pv.type = 'PURCHASE_BILL' and pv.subtype in ('PUR', 'AUTPUR') and pv.status <> 'CANCELLED' ${dateOn}`;
}
/** add the running balance of the purchase as the old window did (Pur_TotWeight − sales so far, by sale number) */
function withBalance(rows: Row[], profit: boolean) {
  const byPur = new Map<unknown, Row[]>();
  for (const r of rows) { const k = r.pid; if (!byPur.has(k)) byPur.set(k, []); byPur.get(k)!.push(r); }
  const out: Row[] = [];
  for (const list of byPur.values()) {
    list.sort((a, b) => N(a.snum) - N(b.snum));
    let w = 0, amt = 0;
    for (const { pid, snum, ...r } of list) {
      w += N(r.SalS_Weight); amt += N(r.SalS_Amt);
      const bal = Math.round((Math.round(N(r.PurS_Weight) * 100) / 100 - Math.round(w * 100) / 100) * 100) / 100;
      const extra: Row = { BalQty: r.Dspt_SalId ? bal : null };
      if (profit) { extra.Profit = r2(amt); extra.NetProfit = Math.abs(Math.round(w * 100) / 100 - Math.round(N(r.PurS_Weight) * 100) / 100) < 0.005 ? r2(amt - N(r.Pur_NetAmt)) : r2(w * N(r.DiffRate)); }
      out.push({ ...r, ...extra });
    }
  }
  return out.sort((a, b) => String(a.Pur_Id).localeCompare(String(b.Pur_Id)) || String(a.Dspt_SalId ?? '').localeCompare(String(b.Dspt_SalId ?? '')));
}
PORTS[241] = async (ctx, f) => withBalance((await ctx.db.execute<Row>(purchaseSaleChain(ctx, f, 'purchase'))).rows, false);
PORTS[247] = async (ctx, f) => withBalance((await ctx.db.execute<Row>(purchaseSaleChain(ctx, f, 'sale'))).rows, true);
PORTS[255] = async (ctx, f) => withBalance((await ctx.db.execute<Row>(purchaseSaleChain(ctx, f, 'sale'))).rows, true);

/** Sale VS Purchase Profit: each sale bill + item with the purchase line it was booked on */
PORTS[254] = async (ctx, f) => {
  const res = await ctx.db.execute<Row>(sql`
    select sv.legacy_code as "Sal_Code", sv.number as "Sal_Id", sv.date as "Sal_Date", sp.name as "SaleParty", it.name as "I_Name", sl.brand as "Brand", sl.grade as "Grade",
      sum(sl.pcs) as "SalS_SqMt_Ft", sum(sl.qty) as "SalS_Weight", max(sl.rate) as "SalS_Rate", round(sum(sl.taxable_amount), 2) as "SalS_TaxableAmt",
      round(sum(sl.taxable_amount) / nullif(sum(sl.qty), 0), 2) as "ActSalRate", round(sum(sl.qty) * round(sum(sl.taxable_amount) / nullif(sum(sl.qty), 0), 2), 2) as "SalS_Amt",
      pv.ref_date as "Pur_InvDt", pv.ref_no as "Pur_Invno", pv.number as "Pur_Id", pp.name as "PurParty", sum(sl.pcs) as "PurPcs", sum(sl.qty) as "PurQty",
      pl.qty as "Pur_TotWeight", pl.taxable_amount as "PurS_TaxableAmt", round(pl.taxable_amount / nullif(pl.qty, 0), 3) as "ActPurRate",
      round(round(pl.taxable_amount / nullif(pl.qty, 0), 3) * sum(sl.qty), 2) as "PurAmt",
      round(round(sum(sl.qty) * round(sum(sl.taxable_amount) / nullif(sum(sl.qty), 0), 3), 2) - round(pl.taxable_amount / nullif(pl.qty, 0), 3) * sum(sl.qty), 2) as "DiffRate",
      round((round(sum(sl.qty) * round(sum(sl.taxable_amount) / nullif(sum(sl.qty), 0), 3), 2) - round(pl.taxable_amount / nullif(pl.qty, 0), 3) * sum(sl.qty)) / nullif(sum(sl.qty), 0), 3) as "PerKgs",
      sv.company_id as "ComCode", sv.cost_center_id as "CostcenterCode"
    from vouchers sv join voucher_lines sl on sl.voucher_id = sv.id left join accounts sp on sp.id = sv.party_id left join items it on it.id = sl.item_id
      left join vouchers pv on pv.legacy_code = sl.extra->>'purchaseCode' and pv.type = 'PURCHASE_BILL'
      left join voucher_lines pl on pl.voucher_id = pv.id and btrim(coalesce(pl.challan_no, '')) = btrim(coalesce(sl.extra->>'purChallan', '')) and pl.item_id = sl.item_id and coalesce(pl.grade, '') = coalesce(sl.grade, '')
      left join accounts pp on pp.id = pv.party_id
    where sv.type = 'SALE_BILL' and sv.subtype = ${f.type || 'SAL'} and sv.status <> 'CANCELLED' ${scope(ctx, f, 'sv')}
    group by sv.legacy_code, sv.number, sv.date, sp.name, it.name, sl.brand, sl.grade, pv.ref_date, pv.ref_no, pv.number, pp.name, sv.company_id, sv.cost_center_id, pl.taxable_amount, pl.qty
    order by sv.date, sv.number, pv.number`);
  return res.rows;
};

/* ------------------------------------------------------------------ Manage Desk → Outstanding tab (OutStandingYarn grid) */
type DeskCol = { field: string; cap: string; sum?: 'Sum' | 'Count'; dec?: number };
const OS_LAYOUTS: Record<string, DeskCol[]> = {
  Datewise: [
    { field: 'BillDt', cap: 'Bill Date' }, { field: 'BillNo', cap: 'Bill No.', sum: 'Count' }, { field: 'Mistry', cap: 'Party Group' }, { field: 'P_Name', cap: 'Account Name' },
    { field: 'I_Name', cap: 'Item' }, { field: 'Brand', cap: 'Brand' }, { field: 'Qty', cap: 'Qty', sum: 'Sum' }, { field: 'PendingAmt', cap: 'Pending Amt', sum: 'Sum' },
    { field: 'Ftype', cap: 'Type' }, { field: 'Architect', cap: 'Broker' }, { field: 'CollectionName', cap: 'Collection Name' }, { field: 'DiffDays', cap: 'Diff Days', dec: 0 },
    { field: 'Sal_Crdays', cap: 'Cr days', dec: 0 }, { field: 'OverDueDays', cap: 'Over DueDays', dec: 0 }, { field: 'DueDt', cap: 'Due Date' }
  ],
  'PartyGroup+Party Wise Summary': [
    { field: 'Mistry', cap: 'Party Group' }, { field: 'P_Name', cap: 'Account Name' }, { field: 'I_Name', cap: 'Item' }, { field: 'Brand', cap: 'Brand' },
    { field: 'Qty', cap: 'Qty', sum: 'Sum' }, { field: 'PendingAmt', cap: 'Pending Amt', sum: 'Sum' }, { field: 'Ftype', cap: 'Type' }, { field: 'Architect', cap: 'Broker' }
  ],
  PartGroup_Broker_SalesPerone_Wise: [
    { field: 'Mistry', cap: 'Party Group' }, { field: 'Architect', cap: 'Broker' }, { field: 'SalesPersonName', cap: 'Sales Person Name' }, { field: 'PendingAmt', cap: 'Pending Amt', sum: 'Sum' },
    { field: 'DiffDays', cap: 'Diff Days', dec: 0 }, { field: 'Sal_Crdays', cap: 'Cr Days', dec: 0 }, { field: 'OverDueDays', cap: 'Over Due Days', dec: 0 }, { field: 'LockDays', cap: 'Lock Days', dec: 0 },
    { field: 'LockDaysWiseOverDueDy', cap: 'Lock Days Wise OverDue Days', dec: 0 }, { field: 'OsInPer', cap: 'O.S. In Per(%)', dec: 2 }
  ],
  Sales_Person_Wise: [
    { field: 'SalesPersonName', cap: 'Sales Person' }, { field: 'Mistry', cap: 'Party Group' }, { field: 'P_Name', cap: 'Account Name' }, { field: 'I_NAME', cap: 'Item' }, { field: 'Brand', cap: 'Brand' },
    { field: 'Qty', cap: 'Qty', sum: 'Sum' }, { field: 'Sal_NetAmt', cap: 'Bill Amt', sum: 'Sum' }, { field: 'ReceivedAmt', cap: 'Recieved Amt', sum: 'Sum' }, { field: 'PendingAmt', cap: 'Pending Amt', sum: 'Sum' },
    { field: 'Ftype', cap: 'Type' }, { field: 'Architect', cap: 'Broker' }
  ]
};
export const OS_TYPES: Record<string, { kind: string; subtypes: string[] }> = {
  SAL: { kind: 'sale', subtypes: ['SAL'] }, SALGEN: { kind: 'sale', subtypes: ['SAL', 'GENSAL', 'GENSALRTN'] }, DBNT: { kind: 'debit', subtypes: ['DBNT', 'AUTODBNT'] }
};
export async function deskOutstanding(ctx: Ctx, f: SqFilter & { layout?: string }) {
  const layout = OS_LAYOUTS[f.layout ?? ''] ? f.layout! : 'Datewise';
  const t = OS_TYPES[f.type ?? ''] ?? OS_TYPES.SAL;
  const d = await outstandingPrint(ctx, { kind: t.kind, from: f.from, to: f.to, by: 'party', companies: f.companies, costCenters: f.costCenters });
  const bills = (d.bills as unknown as Row[]).filter((b) => t.subtypes.includes(String(b.subtype)));
  const pids = [...new Set(bills.map((b) => Number(b.partyId)))];
  const lock = new Map<number, number>();
  if (pids.length) {
    const r = await ctx.db.execute<Row>(sql`select id, coalesce(nullif(extra->>'P_LockDays', '')::numeric, 0) as l from accounts where id in ${sql.raw('(' + pids.join(',') + ')')}`);
    for (const x of r.rows) lock.set(Number(x.id), N(x.l));
  }
  const parties = d.parties as unknown as Record<string, { name: string }>;
  const rows: Row[] = bills.map((b) => {
    const diff = N(b.days), cr = N(b.crDays), lk = lock.get(Number(b.partyId)) ?? 0;
    return {
      BillDt: b.date, BillNo: b.number, Mistry: b.partyGroup, P_Name: parties[String(b.partyId)]?.name ?? '', I_Name: b.itemName, I_NAME: b.itemName, Brand: b.brand,
      Qty: N(b.qty), Sal_NetAmt: N(b.net), ReceivedAmt: N(b.received), PendingAmt: N(b.pending), Ftype: b.subtype === 'AUTODBNT' ? 'DBNT' : b.subtype, Architect: b.brokerName,
      CollectionName: b.collector, SalesPersonName: b.salesPerson, DiffDays: diff, Sal_Crdays: cr, OverDueDays: diff > cr ? diff - cr : 0, DueDt: b.dueDate,
      LockDays: lk, LockDaysWiseOverDueDy: diff > lk ? diff - lk : 0
    };
  });
  let out = rows;
  if (layout === 'PartyGroup+Party Wise Summary') {
    // the old grid showed the bills grouped by party group (saved layout), not one line per party
    out = [...rows].sort((a, b) => String(a.Mistry).localeCompare(String(b.Mistry)) || String(a.P_Name).localeCompare(String(b.P_Name)));
  } else if (layout === 'PartGroup_Broker_SalesPerone_Wise') {
    const keyOf = (r: Row) => [r.Mistry, r.Architect, r.SalesPersonName].join('|');
    const m = new Map<string, Row>();
    for (const r of rows) {
      const k = keyOf(r); const g = m.get(k);
      if (!g) { m.set(k, { ...r }); continue; }
      g.Qty = N(g.Qty) + N(r.Qty); g.PendingAmt = r2(N(g.PendingAmt) + N(r.PendingAmt)); g.Sal_NetAmt = N(g.Sal_NetAmt) + N(r.Sal_NetAmt); g.ReceivedAmt = N(g.ReceivedAmt) + N(r.ReceivedAmt);
      if (N(r.DiffDays) > N(g.DiffDays)) Object.assign(g, { DiffDays: r.DiffDays, Sal_Crdays: r.Sal_Crdays, OverDueDays: r.OverDueDays, LockDaysWiseOverDueDy: r.LockDaysWiseOverDueDy });
    }
    out = [...m.values()];
    if (layout === 'PartGroup_Broker_SalesPerone_Wise') {
      const grp = new Map<string, number>();
      for (const r of out) grp.set(String(r.Mistry), (grp.get(String(r.Mistry)) ?? 0) + N(r.PendingAmt));
      out = out.map((r) => ({ ...r, OsInPer: grp.get(String(r.Mistry)) ? r2((N(r.PendingAmt) / grp.get(String(r.Mistry))!) * 100) : 0 }));
    }
    out.sort((a, b) => String(a.Mistry).localeCompare(String(b.Mistry)) || String(a.P_Name ?? a.Architect).localeCompare(String(b.P_Name ?? b.Architect)));
  }
  const cols = OS_LAYOUTS[layout].map((c, i) => ({ sel: c.field, cap: c.cap, sum: c.sum ?? null, filter: null, show: true, seq: i, dec: c.dec ?? null, fmt: null, field: c.field }));
  const lay = layoutOf('os:' + layout);
  if (lay) for (const c of lay.cols) if (!cols.some((x) => x.field === c.field)) { const d = OS_LAYOUTS.Datewise.find((x) => x.field === c.field); if (d) cols.push({ sel: d.field, cap: d.cap, sum: d.sum ?? null, filter: null, show: true, seq: cols.length, dec: d.dec ?? null, fmt: null, field: d.field }); }
  return { regId: 0, name: 'Outstanding - ' + layout, mode: 'DETAIL', cols, rows: out, layout: lay };
}
export const OS_LAYOUT_NAMES = Object.keys(OS_LAYOUTS);

/* ------------------------------------------------------------------ Manage Desk → Stock tab (ItemLedgerList on Tradding_ItemLedger) */
/** stock movements as the old item ledger counted them: purchases / general purchases / sale returns in; purchase returns,
 *  sale bills and dispatches not yet billed out. Before 01-04-2024 only the purchases UMIYA24 carried as stock. KGS lines count the weight. */
function itemLedgerSql(ctx: Ctx, f: SqFilter) {
  const co = ids(f.companies), cc = ids(f.costCenters);
  const scopeSql = sql.raw((co.length ? ` and v.company_id in (${co.join(',')})` : ` and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`) + (cc.length ? ` and v.cost_center_id in (${cc.join(',')})` : ''));
  return sql`
    select l.item_id, coalesce(l.brand, '') as brand, coalesce(l.grade, '') as grade, v.date,
      case when v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE', 'SALE_RETURN') then 1 else -1 end as dir, coalesce(l.pcs, 0) as box,
      case when v.type = 'DISPATCH_SCHEDULE' then l.qty when coalesce(upper(l.unit), 'KGS') = 'KGS' then coalesce((l.extra->>'stockQty')::numeric, l.weight, l.qty) else l.qty end as q
    from vouchers v join voucher_lines l on l.voucher_id = v.id join items it on it.id = l.item_id
    where v.status <> 'CANCELLED' and coalesce(it.extra->>'I_ISTOCK', 'YES') <> 'NO' and v.date <= ${f.to} ${scopeSql} and (
      (v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE', 'PURCHASE_RETURN') and (v.type <> 'PURCHASE_BILL' or v.subtype = 'PUR') and (v.date >= '2024-04-01' or l.extra->>'isStock24' = '1'))
      or (v.type in ('SALE_BILL', 'SALE_RETURN') and (v.type <> 'SALE_BILL' or v.subtype = 'SAL') and v.date >= '2024-04-01')
      or (v.type = 'DISPATCH_SCHEDULE' and v.date >= '2024-04-01' and coalesce(v.extra->>'saleBillNo', '') = '' and not exists (select 1 from voucher_lines s where s.source_line_id = l.id)))`;
}
const STOCK_COLS: DeskCol[] = [
  { field: 'ICODE', cap: 'Item Code' }, { field: 'INAME', cap: 'Item Name' }, { field: 'Brand', cap: 'Brand' }, { field: 'Grade', cap: 'Grade' },
  { field: 'OpnBox', cap: 'Opn Box', sum: 'Sum', dec: 0 }, { field: 'OpnQty', cap: 'Opn Qty', sum: 'Sum', dec: 3 }, { field: 'InBox', cap: 'In Box', sum: 'Sum', dec: 0 },
  { field: 'InQty', cap: 'In Qty', sum: 'Sum', dec: 3 }, { field: 'OutBox', cap: 'Out Box', sum: 'Sum', dec: 0 }, { field: 'OutQty', cap: 'Out Qty', sum: 'Sum', dec: 3 },
  { field: 'CloBox', cap: 'Clo Box', sum: 'Sum', dec: 0 }, { field: 'CloQty', cap: 'Clo Qty', sum: 'Sum', dec: 3 }, { field: 'BillDays', cap: 'Over Due Stock', dec: 0 }
];
export async function deskStock(ctx: Ctx, f: SqFilter & { days?: string }) {
  const res = await ctx.db.execute<Row>(sql`
    select it.legacy_code as "ICODE", it.name as "INAME", x.brand as "Brand", x.grade as "Grade",
      sum(case when x.date < ${f.from} then x.dir * x.box else 0 end) as "OpnBox", round(sum(case when x.date < ${f.from} then x.dir * x.q else 0 end), 3) as "OpnQty",
      sum(case when x.date >= ${f.from} and x.dir = 1 then x.box else 0 end) as "InBox", round(sum(case when x.date >= ${f.from} and x.dir = 1 then x.q else 0 end), 3) as "InQty",
      sum(case when x.date >= ${f.from} and x.dir = -1 then x.box else 0 end) as "OutBox", round(sum(case when x.date >= ${f.from} and x.dir = -1 then x.q else 0 end), 3) as "OutQty",
      sum(x.dir * x.box) as "CloBox", round(sum(x.dir * x.q), 3) as "CloQty", x.item_id as iid
    from (${itemLedgerSql(ctx, f)}) x join items it on it.id = x.item_id
    group by it.legacy_code, it.name, x.brand, x.grade, x.item_id having round(sum(x.dir * x.q), 3) <> 0
    order by it.name, x.brand, x.grade`);
  // Over Due Stock: days since the oldest purchase that still has stock (item + brand + grade)
  const age = await ctx.db.execute<Row>(sql`select x."itemId" as iid, upper(btrim(coalesce(x.brand, ''))) as b, x.gr as g, min(x.date) as d
    from (${trading.pendingPurchaseSql(ctx, { companies: f.companies })}) x where x."pendingQty" > 0.0005 group by 1, 2, 3`);
  const oldest = new Map(age.rows.map((r) => [r.iid + '|' + r.b + '|' + r.g, String(r.d).slice(0, 10)]));
  const toMs = Date.parse(f.to);
  let rows = res.rows.map(({ iid, ...r }) => {
    const d = oldest.get(iid + '|' + String(r.Brand).toUpperCase().trim() + '|' + r.Grade);
    return { ...r, BillDays: d ? Math.round((toMs - Date.parse(d)) / 86400000) : null };
  });
  const minDays = Number(f.days) || 0;
  if (minDays > 0) rows = rows.filter((r) => N(r.BillDays) >= minDays);
  const cols = STOCK_COLS.map((c, i) => ({ sel: c.field, cap: c.cap, sum: c.sum ?? null, filter: null, show: true, seq: i, dec: c.dec ?? null, fmt: null, field: c.field }));
  return { regId: 0, name: 'Stock Report', mode: 'DETAIL', cols, rows };
}

/* ------------------------------------------------------------------ Manage Desk → Monthly Report tab (day by day) */
const MONTH_COLS: DeskCol[] = [
  { field: 'CompanyName', cap: 'Company Name' }, { field: 'CostCenterName', cap: 'Costcenter Name' }, { field: 'Day_Month', cap: 'Month' }, { field: 'Day_date', cap: 'Date' },
  { field: 'Day_Name', cap: 'Week Day' }, { field: 'TotRecv', cap: 'Total Rec.', sum: 'Sum' }, { field: 'TotPay', cap: 'Total Pay.', sum: 'Sum' },
  { field: 'TotQty', cap: 'Dispatch KGS', sum: 'Sum', dec: 3 }, { field: 'TotPurQty', cap: 'Puchase Qty', sum: 'Sum', dec: 3 }, { field: 'TotSal', cap: 'Total Sal.', sum: 'Sum' },
  { field: 'TotPur', cap: 'Total Pur.', sum: 'Sum' }, { field: 'BL1', cap: 'Sale O/S' }, { field: 'BL2', cap: 'Debit Note (O/S)' }, { field: 'BL3', cap: 'Pur O/S' },
  { field: 'SaleOrd', cap: 'Sale Order Booked', sum: 'Sum', dec: 3 }, { field: 'PurOrd', cap: 'Purchase Order Booked', sum: 'Sum', dec: 3 },
  { field: 'TotQtySalRtn', cap: 'Sales Rtn Tot Qry', sum: 'Sum', dec: 3 }, { field: 'TotSalRTN', cap: 'Sales Rtn Tot Amt', sum: 'Sum' },
  { field: 'TotPurRtnQty', cap: 'Purchase Rtn Tot Qty', sum: 'Sum', dec: 3 }, { field: 'TotPurRtn', cap: 'Purchase Rtn Tot Amt', sum: 'Sum' },
  { field: 'TotGenPur', cap: 'General Pur Tot Amt', sum: 'Sum' }, { field: 'TotDNT', cap: 'Total Debit Note', sum: 'Sum' }, { field: 'TotCNT', cap: 'Total Credit Note', sum: 'Sum' }
];
export async function deskMonthly(ctx: Ctx, f: SqFilter) {
  const co = ids(f.companies), cc = ids(f.costCenters);
  const cos = sql.raw(co.length ? co.join(',') : `select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId}`);
  const ccs = sql.raw(cc.length ? ` and v.cost_center_id in (${cc.join(',')})` : '');
  const res = await ctx.db.execute<Row>(sql`
    with days as (select d::date as d from generate_series(${f.from}::date, ${f.to}::date, '1 day') d),
    day as (
      select v.company_id as c, v.date as d,
        sum(case when v.type = 'RECEIPT' then abs(coalesce(v.amount, v.net_amount)) else 0 end) as "TotRecv",
        sum(case when v.type = 'PAYMENT' then abs(coalesce(v.amount, v.net_amount)) else 0 end) as "TotPay",
        sum(case when v.type = 'DISPATCH_SCHEDULE' then v.total_qty else 0 end) as "TotQty",
        sum(case when v.type = 'PURCHASE_BILL' then v.total_qty else 0 end) as "TotPurQty",
        sum(case when v.type in ('SALE_BILL', 'GENERAL_SALE') then v.net_amount else 0 end) as "TotSal",
        sum(case when v.type = 'PURCHASE_BILL' then v.net_amount else 0 end) as "TotPur",
        sum(case when v.type = 'SALES_ORDER' then v.total_qty else 0 end) as "SaleOrd",
        sum(case when v.type = 'PURCHASE_ORDER' then v.total_qty else 0 end) as "PurOrd",
        sum(case when v.type = 'SALE_RETURN' then v.total_qty else 0 end) as "TotQtySalRtn", sum(case when v.type = 'SALE_RETURN' then v.net_amount else 0 end) as "TotSalRTN",
        sum(case when v.type = 'PURCHASE_RETURN' then v.total_qty else 0 end) as "TotPurRtnQty", sum(case when v.type = 'PURCHASE_RETURN' then v.net_amount else 0 end) as "TotPurRtn",
        sum(case when v.type = 'GENERAL_PURCHASE' then v.net_amount else 0 end) as "TotGenPur",
        sum(case when v.type in ('DEBIT_NOTE', 'INTEREST_DEBIT_NOTE') then abs(coalesce(v.amount, v.net_amount)) else 0 end) as "TotDNT",
        sum(case when v.type = 'CREDIT_NOTE' then abs(coalesce(v.amount, v.net_amount)) else 0 end) as "TotCNT"
      from vouchers v where v.status <> 'CANCELLED' and v.company_id in (${cos}) and v.date between ${f.from} and ${f.to} ${ccs}
      group by 1, 2),
    bills as (select v.company_id as c, v.id, v.date, v.net_amount, case when v.type in ('SALE_BILL', 'GENERAL_SALE') then 1 when v.type in ('DEBIT_NOTE', 'INTEREST_DEBIT_NOTE') then 2 when v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE') then 3 end as k
      from vouchers v where v.status <> 'CANCELLED' and v.company_id in (${cos}) and v.date <= ${f.to} ${ccs} and v.net_amount > 0
        and v.type in ('SALE_BILL', 'GENERAL_SALE', 'DEBIT_NOTE', 'INTEREST_DEBIT_NOTE', 'PURCHASE_BILL', 'GENERAL_PURCHASE')),
    alloc as (select b.c, b.k, a.date, sum(a.amount) as amt from bill_allocations a join bills b on b.id = a.bill_id
      where a.ledger_period = ${ctx.period} and a.kind is distinct from 'PENDING' and a.date <= ${f.to} group by 1, 2, 3),
    mv as (select c, k, date, sum(net_amount) as amt from bills group by 1, 2, 3 union all select c, k, date, -amt from alloc),
    opn as (select c, k, sum(amt) as amt from mv where date < ${f.from} group by 1, 2),
    dly as (select c, k, date as d, sum(amt) as amt from mv where date >= ${f.from} group by 1, 2, 3),
    bal as (select c.id as c, k.k, dd.d, coalesce((select amt from opn where opn.c = c.id and opn.k = k.k), 0)
        + sum(coalesce(dly.amt, 0)) over (partition by c.id, k.k order by dd.d) as amt
      from days dd cross join companies c cross join (values (1), (2), (3)) k(k) left join dly on dly.c = c.id and dly.k = k.k and dly.d = dd.d
      where c.id in (${cos}))
    select c.name as "CompanyName", '' as "CostCenterName", to_char(dd.d, 'Mon-YYYY') as "Day_Month", dd.d as "Day_date", trim(to_char(dd.d, 'Day')) as "Day_Name", day.*,
      b1.amt as "BL1", b2.amt as "BL2", b3.amt as "BL3"
    from days dd cross join companies c left join day on day.c = c.id and day.d = dd.d
      left join bal b1 on b1.c = c.id and b1.k = 1 and b1.d = dd.d left join bal b2 on b2.c = c.id and b2.k = 2 and b2.d = dd.d left join bal b3 on b3.c = c.id and b3.k = 3 and b3.d = dd.d
    where c.id in (${cos}) and (day.c is not null or b1.amt <> 0 or b2.amt <> 0 or b3.amt <> 0)
    order by c.name, dd.d`);
  const num = ['TotRecv', 'TotPay', 'TotQty', 'TotPurQty', 'TotSal', 'TotPur', 'SaleOrd', 'PurOrd', 'TotQtySalRtn', 'TotSalRTN', 'TotPurRtnQty', 'TotPurRtn', 'TotGenPur', 'TotDNT', 'TotCNT', 'BL1', 'BL2', 'BL3'];
  const rows = res.rows.map(({ c, d, ...r }) => { const o: Row = { ...r }; for (const k of num) o[k] = r2(N(r[k])); return o; });
  const cols = MONTH_COLS.map((c, i) => ({ sel: c.field, cap: c.cap, sum: c.sum ?? null, filter: null, show: true, seq: i, dec: c.dec ?? null, fmt: null, field: c.field }));
  return { regId: 0, name: 'Monthly Report', mode: 'DETAIL', cols, rows };
}

/* ------------------------------------------------------------------ Manage Desk → Order Status tab */
const OSTAT_COLS: DeskCol[] = [
  { field: 'Ord_Id', cap: 'Order No', sum: 'Count' }, { field: 'Ord_Date', cap: 'Order Date' }, { field: 'Mistry', cap: 'Party Group' }, { field: 'P_Name', cap: 'Party Name' },
  { field: 'I_Name', cap: 'Item' }, { field: 'Brand', cap: 'Brand' }, { field: 'Ord_Qty', cap: 'Ord. Qty', sum: 'Sum', dec: 3 }, { field: 'DispQty', cap: 'Disp. Qty', sum: 'Sum', dec: 3 },
  { field: 'PendingQty', cap: 'Pending Qty', sum: 'Sum', dec: 3 }, { field: 'SalS_Rate', cap: 'Rate', dec: 2 }, { field: 'Architect', cap: 'Broker' }, { field: 'SalesPerson', cap: 'Sales Person' },
  { field: 'O_Status', cap: 'Status' }, { field: 'LastDispDate', cap: 'Last Disp. Date' }
];
export async function deskOrderStatus(ctx: Ctx, f: SqFilter) {
  const res = await ctx.db.execute<Row>(sql`
    with d as materialized (
      select coalesce(ol.id, (select o2.id from voucher_lines o2 join vouchers ov on ov.id = o2.voucher_id where ov.type = 'SALES_ORDER' and ov.legacy_code = l.extra->>'orderCode' and o2.item_id = l.item_id order by o2.line_no limit 1)) as oid,
        sum(l.qty) as q, max(v.date) as last
      from vouchers v join voucher_lines l on l.voucher_id = v.id left join voucher_lines ol on ol.id = l.order_line_id
      where v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' and (l.order_line_id is not null or l.extra ? 'orderCode') and v.date >= ${f.from}
      group by 1)
    select v.number as "Ord_Id", v.date as "Ord_Date", pg.name as "Mistry", p.name as "P_Name", it.name as "I_Name", l.brand as "Brand", l.qty as "Ord_Qty",
      coalesce(d.q, 0) as "DispQty", case when ${O_STATUS} in ('CLOSE', 'CANCEL') then 0 else greatest(l.qty - coalesce(d.q, 0), 0) end as "PendingQty", l.rate as "SalS_Rate", br.name as "Architect", sp.name as "SalesPerson",
      ${O_STATUS} as "O_Status", d.last as "LastDispDate"
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id left join accounts p on p.id = v.party_id
      left join persons pg on pg.id = p.party_group_id left join persons br on br.id = v.broker_id left join persons sp on sp.id = v.sales_person_id
      left join d on d.oid = l.id
    where v.type = 'SALES_ORDER' ${scope(ctx, f)}
    order by v.date, v.number, l.line_no`);
  const cols = OSTAT_COLS.map((c, i) => ({ sel: c.field, cap: c.cap, sum: c.sum ?? null, filter: null, show: true, seq: i, dec: c.dec ?? null, fmt: null, field: c.field }));
  return { regId: 0, name: 'Order Status Report', mode: 'DETAIL', cols, rows: res.rows };
}

/* ------------------------------------------------------------------ Order History tab formats: 244 Required Stock, 245 Order History GradeWise, 246 PO History */
PORTS[244] = async (ctx, f) => {
  const rows = await trading.soldUnsoldByBrand(ctx, { companies: f.companies });
  return rows.map((r) => ({ I_Name: r.name, Brand: r.brand, SO_Qty: r.so, Stock: r.stock, PO_Qty: r.po, Bal_Qty: r2(r.stock + r.po - r.so), ItemCode: r.itemId, BrandCode: r.brand, SuppName: '' }));
};

/** order lines with each dispatch made against them (ord qty / pending shown on the order's first row, as the old LAG did) */
PORTS[245] = async (ctx, f) => {
  const status = (f.status || '').toUpperCase();
  const res = await ctx.db.execute<Row>(sql`
    select v.number as "Ord_No", v.date as "Sal_Date", v.credit_days as "Crdays", v.remark as "Remarks", p.name as "P_Name", dp.name as "DelParty", su.name as "SuppName",
      br.name as "Broker", sp.name as "SALEPERSON", pg.name as "Party_Group", it.name as "I_Name", l.brand as "Brand", coalesce(dl.grade, l.grade) as "Grade",
      l.qty as oq, round(l.rate, 2) as "SalS_Rate", round(dl.rate, 2) as "Dspt_Rate", dv.number as "Dspt_ChallNo", dv.date as "Dspt_ChallDate", dl.lot_no as "Lot_Number",
      coalesce(case when coalesce(v.extra->>'orderTypeNo', '0') = '1' then dl.pcs else dl.qty end, 0) as "DispSchQty", ${S_STATUS} as "Sals_Status",
      v.company_id as "ComCode", v.cost_center_id as "Sal_CostCenter", p.id as "P_Code", dv.extra->>'saleBillNo' as "Dspt_SalId", l.id as lid,
      coalesce(dl.grade, l.grade) as "Salss_Grade", l.brand as "Sals_Brand", it.legacy_code as "SalS_Icode", p.party_group_id as "P_MtryCode", v.sales_person_id as "Sal_SalesPersonCode", v.book_id as "Sal_Bkcode"
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id
      left join accounts p on p.id = v.party_id left join accounts su on su.id = nullif(v.extra->>'supplierId', '')::int
      left join persons pg on pg.id = p.party_group_id left join persons br on br.id = v.broker_id left join persons sp on sp.id = v.sales_person_id
      left join voucher_lines dl on (dl.order_line_id = l.id or (dl.extra->>'orderCode' = v.legacy_code and dl.item_id = l.item_id))
        and dl.voucher_id in (select id from vouchers where type = 'DISPATCH_SCHEDULE' and status <> 'CANCELLED')
      left join vouchers dv on dv.id = dl.voucher_id left join accounts dp on dp.id = dv.delivery_party_id
    where v.type = 'SALES_ORDER' ${scope(ctx, f)} ${status ? sql`and ${S_STATUS} = ${status}` : sql``}
    order by v.number, l.line_no, dv.date, dv.number`);
  const disp = new Map<unknown, number>();
  for (const r of res.rows) disp.set(r.lid, (disp.get(r.lid) ?? 0) + N(r.DispSchQty));
  let prev: unknown = null;
  return res.rows.map(({ oq, lid, ...r }) => {
    const first = r.Ord_No !== prev; prev = r.Ord_No;
    return { ...r, Ord_Qty: first ? N(oq) : null, PendingQty: first ? r2(N(oq) - (disp.get(lid) ?? 0)) : null };
  });
};

/** Purchase Order History: purchase-order lines with the purchases made against them */
PORTS[246] = async (ctx, f) => {
  const res = await ctx.db.execute<Row>(sql`
    select v.legacy_code as "Ord_Code", v.number as "Ord_Id", v.date as "Sal_Date", it.legacy_code as "I_Code", it.name as "I_Name", l.brand as "Brand", l.qty as "Ord_Qty",
      pv.number as "Pur_Id", coalesce(pl.qty, 0) as "Pur_Qty", v.cost_center_id as "Sal_CostCenter", v.company_id as "ComCode", round(l.rate, 2) as "POrdRate",
      round(pl.rate, 2) as "PurS_Rate", pl.challan_no as "PurS_Challano",
      null as "Sal_Id", null as "SaleOrderQty", null as "SalORate", null as "DisChallaNo", null as "DispatchQty", null as "SalBillNo", null as "SalS_Weight", null as "SalS_Rate"
    from vouchers v join voucher_lines l on l.voucher_id = v.id left join items it on it.id = l.item_id
      left join voucher_lines pl on ((pl.extra->>'poCode' = v.legacy_code and pl.item_id = l.item_id and coalesce(pl.brand, '') = coalesce(l.brand, '')) or pl.source_line_id = l.id)
        and pl.voucher_id in (select id from vouchers where type = 'PURCHASE_BILL' and status <> 'CANCELLED')
      left join vouchers pv on pv.id = pl.voucher_id
    where v.type = 'PURCHASE_ORDER' ${scope(ctx, f)}
    order by v.date, v.number, l.line_no, pv.date`);
  return res.rows;
};

/* ------------------------------------------------------------------ Order Report formats with grids: 221, 251, 261 */
async function gradations(ctx: Ctx) {
  const r = await ctx.db.execute<Row>(sql`select id, extra->>'P_Gradation' as g from accounts where company_id = ${ctx.mcId} and extra ? 'P_Gradation'`);
  return new Map(r.rows.map((x) => [Number(x.id), x.g]));
}
/** STOCK (order report): pending booking lines with party-group outstanding and gradation */
PORTS[221] = async (ctx, f) => {
  const [rows, grad] = await Promise.all([PORTS[252](ctx, f), gradations(ctx)]);
  return rows.map((r) => ({ ...r, P_Gradation: grad.get(Number(r.P_Code)) ?? '' }));
};
/** TOTAL SUMMARY N PENDING STOCK REPORT: Tradding_AllPendingSalesOrder with party-group outstanding and the group's pending qty */
PORTS[251] = async (ctx, f) => {
  const [rows, grad] = await Promise.all([PORTS[252](ctx, { ...f, status: f.status || 'PENDING' }), gradations(ctx)]);
  const pg = new Map<number, number>();
  for (const r of rows) if (r.Sals_Status === 'PENDING') pg.set(Number(r.P_MtryCode), (pg.get(Number(r.P_MtryCode)) ?? 0) + N(r.PendingQty));
  return rows.map((r) => ({ ...r, Ord_Id: r.Sal_Id, Ord_Date: r.Sal_Date, PtyGrpPeningQty: 0, PGQty: Math.round((pg.get(Number(r.P_MtryCode)) ?? 0) * 1000) / 1000, P_Gradation: grad.get(Number(r.P_Code)) ?? '' }));
};
/** REGISTER (order report): order lines grade-wise with what was scheduled against them */
PORTS[261] = async (ctx, f) => {
  const rows = await PORTS[245](ctx, f);
  return rows.map((r) => ({ ...r, BillParty: r.P_Name, DeliveryParty: r.DelParty, Ord_Qty: r.Ord_Qty ?? 0, PendingQty: r.PendingQty ?? 0 }));
};

/* ------------------------------------------------------------------ 256 Sales Person Wise Reciept / 260 REGISTER (BillAdjustmentDetails_All) */
/** each receipt adjusted against a sale / general sale / debit-note bill that is now fully received (NETAMT = 0) */
function receiptAdjustments(byEntryDate: boolean): Port {
  return async (ctx, f) => {
    const co = ids(f.companies), cc = ids(f.costCenters);
    const res = await ctx.db.execute<Row>(sql`
      with b as materialized (
        select v.id, v.company_id, v.cost_center_id, v.number, v.date, v.net_amount, v.credit_days, v.subtype, v.type, v.party_id, v.book_id, v.broker_id, v.sales_person_id
        from vouchers v
        where v.type in ('SALE_BILL', 'GENERAL_SALE', 'DEBIT_NOTE', 'INTEREST_DEBIT_NOTE') and v.status <> 'CANCELLED' and v.net_amount > 0
          ${sql.raw(co.length ? ` and v.company_id in (${co.join(',')})` : ` and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`)}
          ${sql.raw(cc.length ? ` and v.cost_center_id in (${cc.join(',')})` : '')}
          and v.net_amount - coalesce((select sum(a2.amount) from bill_allocations a2 where a2.bill_id = v.id and a2.ledger_period = ${ctx.period} and a2.kind is distinct from 'PENDING'), 0) <= 0.005)
      select b.number as "BillNo", case when b.type::text like '%DEBIT_NOTE' then 'DBNT' else b.subtype end as "Ftype", b.date as "BillDate", a.date as "RecSS_RecDate",
        coalesce(b.credit_days, p.credit_days, 0) as "CrDays", b.net_amount as "Ledamt", a.amount as "BIllPaidAmt", r.instrument_no as "ChkNo", 0 as "JvAmt",
        br.name as "Broker", br.name as "Architect", pg.name as "PartyGroup", cp.name as "CollectionName", c.name as "CompanyName", cc.name as "Cost_Center", r.subtype as "VTYPE",
        p.name as "PartyName", bk.name as "BOK_NAME", r.net_amount as "Rec_NetAmt", p.id as "Pcode", b.company_id as "ComCode", b.cost_center_id as "CostcenterCode", b.book_id as "Book_Code",
        p.party_group_id as "PGroupcode", c.short_name as "Com_Short", coalesce(b.sales_person_id, p.sales_person_id) as "SalesPersonCode", sp.name as "SalesPerson",
        greatest(a.date - b.date - coalesce(b.credit_days, p.credit_days, 0), 0) as "DiffDays", a.date - b.date as "TOTALDAYS", r.extra->>'partyBank' as "PartyBank",
        coalesce(r.narration, r.remark) as "Remarks", p.mobile as "P_OMobile", coalesce(b.credit_days, p.credit_days, 0) as "BillDays", 0 as "Balance",
        trim(to_char(a.date, 'YYYY')) || '-' || to_char(a.date, 'MM') || ' ' || trim(to_char(a.date, 'Month')) as "RecMonth", to_char(r.created_at, 'YYYY-MM-DD') as "UserDtTm",
        '(' || to_char(a.date, 'YYYY-MM') || ') ' || trim(to_char(a.date, 'Month')) as "BillMonth"
      from b join bill_allocations a on a.bill_id = b.id and a.ledger_period = ${ctx.period} and a.kind = 'RECEIPT'
        join vouchers r on r.id = a.voucher_id and r.type = 'RECEIPT'
        left join accounts p on p.id = b.party_id left join persons pg on pg.id = p.party_group_id left join persons br on br.id = coalesce(b.broker_id, p.broker_id)
        left join persons cp on cp.id = p.collection_person_id left join persons sp on sp.id = coalesce(b.sales_person_id, p.sales_person_id)
        left join companies c on c.id = b.company_id left join cost_centers cc on cc.id = b.cost_center_id left join books bk on bk.id = b.book_id
      where ${byEntryDate ? sql`r.created_at::date between ${f.from} and ${f.to}` : sql`a.date between ${f.from} and ${f.to}`}
      order by pg.name, p.name, b.date, b.number`);
    return res.rows;
  };
}
PORTS[256] = receiptAdjustments(false);
PORTS[260] = receiptAdjustments(true);

/* ------------------------------------------------------------------ 266 Purchase VS Sale With Opening */
/** purchases (PUR / AUTPUR, not stock-cleared) still open at From: opening qty, each sale in the period, and the balance left */
PORTS[266] = async (ctx, f) => {
  const co = ids(f.companies), cc = ids(f.costCenters);
  const sc = sql.raw((co.length ? ` and pv.company_id in (${co.join(',')})` : ` and pv.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`) + (cc.length ? ` and pv.cost_center_id in (${cc.join(',')})` : ''));
  const res = await ctx.db.execute<Row>(sql`
    with p as materialized (
      select pv.id as pid, pv.legacy_code as pc, pv.number, pv.date, pv.ref_no, pv.ref_date, pv.subtype, pv.total_qty as totw, pv.total_pcs as totp, pv.total_cops as totc,
        pv.company_id, pv.cost_center_id, pl.id as lid, pl.line_no, pl.item_id, coalesce(pl.brand, '') as brand, coalesce(pl.grade, '') as grade,
        btrim(coalesce(pl.challan_no, '')) as ch, pl.rate, coalesce((pl.extra->>'stockQty')::numeric, pl.qty) as lw, pl.pcs as lp, pl.cops as lc, pl.taxable_amount as ltax, pv.party_id
      from vouchers pv join voucher_lines pl on pl.voucher_id = pv.id
      where pv.type = 'PURCHASE_BILL' and pv.subtype in ('PUR', 'AUTPUR') and pv.status <> 'CANCELLED' and pv.date <= ${f.to} and round(pv.total_qty, 2) <> 0
        and coalesce(pl.extra->>'stockClear', '') not in ('1', 'OLDYEAR') ${sc}
    ), s as materialized (
      select p.pid, p.lid, sv.number, sv.date, sv.party_id, sl.qty, sl.pcs, sl.cops, sl.rate, sl.basic_amount as amt, sl.taxable_amount as tax
      from p join voucher_lines sl on sl.extra->>'purchaseCode' = p.pc and btrim(coalesce(sl.extra->>'purChallan', '')) = p.ch and sl.item_id = p.item_id
          and coalesce(sl.grade, '') = p.grade and coalesce(sl.brand, '') = p.brand
        join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.subtype = 'SAL' and sv.status <> 'CANCELLED' and sv.date <= ${f.to}
    ), ls as (select lid, sum(qty) as q from s group by 1),
    ps as (select pid, sum(qty) filter (where date < ${f.from}) as before, sum(pcs) as p, sum(cops) as c from s group by 1),
    opn as (select p.pid, max(p.totw) - coalesce(max(ps.before), 0) as opn from p left join ps on ps.pid = p.pid group by p.pid)
    select p.*, o.opn, it.name as item, sp.name as supplier, s.number as snum, s.date as sdate, s.qty as sw, s.pcs as sp_, s.cops as scops, s.rate as srate, s.amt as samt, s.tax as stax,
      cp.name as sparty, coalesce(ls.q, 0) as lsold, coalesce(ps.p, 0) as psoldp, coalesce(ps.c, 0) as psoldc
    from p join opn o on o.pid = p.pid and o.opn > 0
      left join ls on ls.lid = p.lid left join ps on ps.pid = p.pid
      left join s on s.lid = p.lid and s.date between ${f.from} and ${f.to}
      left join items it on it.id = p.item_id left join accounts sp on sp.id = p.party_id left join accounts cp on cp.id = s.party_id
    order by p.date, p.ref_no, p.number, p.line_no, s.number`);
  const out: Row[] = [];
  let lastPid: unknown = null, lastLid: unknown = null;
  for (const r of res.rows) {
    const firstOfPur = r.pid !== lastPid, firstOfLine = r.lid !== lastLid;
    lastPid = r.pid; lastLid = r.lid;
    const opnPur = N(r.date) && String(r.date) < f.from;
    const rate = Math.round(N(r.rate) * 1000) / 1000;
    const balQ = firstOfLine ? Math.round((N(r.lw) - N(r.lsold)) * 1000) / 1000 : 0;
    out.push({
      Pur_Code: r.pc, Pur_Id: r.number, Pur_Date: r.date, Pur_invNo: r.ref_no || r.number, Pur_InvDt: r.ref_date, SupplierName: r.supplier, I_NAME: r.item, BrandName: r.brand, GradeName: r.grade,
      PurS_Rate: rate, Ftype: (opnPur ? 'OPN' : r.subtype === 'AUTPUR' ? 'SALRTN' : 'PUR') + ' + ' + (r.snum ? 'SAL' : ''),
      PurS_Weight: firstOfPur ? Math.round(N(r.opn) * 1000) / 1000 : 0, PurS_SqMt_Ft: firstOfPur ? r2(N(r.totp) - (opnPur ? 0 : 0)) : 0, PurS_Cops: firstOfPur ? N(r.totc) : 0,
      PurS_TaxableAmt: firstOfPur ? r2(N(r.opn) * rate) : 0, ComCode: r.company_id, CostcenterCode: r.cost_center_id,
      Dspt_SalId: r.snum ?? '', Sal_Date: r.sdate ?? null, SalesPartyName: r.sparty ?? null, SalS_Rate: r.snum ? r2(N(r.srate)) : 0, SalS_Amt: r.snum ? r2(N(r.samt)) : 0,
      SalS_Weight: r.snum ? N(r.sw) : 0, SalS_SqMt_Ft: r.snum ? N(r.sp_) : 0, Sals_Cops: r.snum ? N(r.scops) : 0, Sals_TaxableAmt: r.snum ? N(r.stax) : 0,
      BalQty: balQ, BalQtyBox: firstOfPur ? Math.round(N(r.totp) - N(r.psoldp)) : 0, BalQtyCops: firstOfPur ? Math.round(N(r.totc) - N(r.psoldc)) : 0, BalQtyAmt: r2(balQ * N(r.rate))
    });
  }
  return out;
};
