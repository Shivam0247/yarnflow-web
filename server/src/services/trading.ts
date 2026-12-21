/**
 * Trading stock as the old software counts it (SQL Server views Tradding_PendingPurChase,
 * Tradding_AllPendingSalesOrder, Tradding_AllPendingView), checked item by item against the old data:
 *  - stock     = each purchase line's weight − what was dispatched against it − what was returned from it
 *  - sale order pending     = approved, pending sales-order lines − dispatched / billed against the order
 *  - purchase order pending = approved, pending purchase-order lines − purchased against the order
 * Old documents are linked by the old codes kept on the lines; new ones by the line they were made from.
 */
import { sql } from 'drizzle-orm';
import { r2, r3 } from '../lib/money.js';
import { memoChan } from '../lib/cache.js';
import type { Ctx } from './context.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const idList = (v?: string) => (v ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);

interface Filters { companies?: string; costCenters?: string; items?: string; /** purchase parties (comma list) */ parties?: string }

function scope(ctx: Ctx, f: Filters, alias = 'v') {
  const co = idList(f.companies);
  const cc = idList(f.costCenters);
  return sql.raw(
    (co.length ? ` and ${alias}.company_id in (${co.join(',')})` : ` and ${alias}.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`) +
      (cc.length ? ` and ${alias}.cost_center_id in (${cc.join(',')})` : '')
  );
}

/** pending purchase lines (Tradding_PendingPurChase) with what was dispatched / returned against each */
export function pendingPurchaseSql(ctx: Ctx, f: Filters, mode: 'stock' | 'pending' | 'clear' | 'lock' | 'all' = 'stock') {
  const flag =
    mode === 'stock' ? `l.extra->>'lock' is null and l.extra->>'stockClear' is null`
    : mode === 'lock' ? `l.extra->>'lock' is not null and l.extra->>'stockClear' is null`
    : `coalesce(l.extra->>'stockClear', '') <> 'OLDYEAR'`;
  return sql`
    with p as materialized (
      select l.id, v.id as "voucherId", v.legacy_code as pc, v.company_id as "companyId", v.number, v.date, v.party_id as "partyId", l.item_id as "itemId",
        coalesce(l.grade, '') as gr, btrim(coalesce(l.challan_no, '')) as ch, coalesce((l.extra->>'stockQty')::numeric, l.qty) as w, l.pcs, l.lot_no as lot,
        l.brand, l.rate, l.extra->>'lock' as lock, l.extra->>'stockClear' as clear, coalesce(l.cops, 0) as cops
      from voucher_lines l join vouchers v on v.id = l.voucher_id join items it on it.id = l.item_id
      where v.type = 'PURCHASE_BILL' and v.status <> 'CANCELLED' and coalesce(l.extra->>'purType', 'PUR') in ('PUR', 'AUTPUR') and l.extra->>'grnCode' is null
        and coalesce(it.extra->>'I_ISTOCK', 'YES') <> 'NO' and ${sql.raw(flag)} ${scope(ctx, f)}
        ${idList(f.items).length ? sql.raw(` and l.item_id in (${idList(f.items).join(',')})`) : sql``}
        ${idList(f.parties).length ? sql.raw(` and v.party_id in (${idList(f.parties).join(',')})`) : sql``}
    ), d as materialized (
      select l.extra->>'purCode' as pc, btrim(coalesce(l.extra->>'purChNo', '')) as ch, l.item_id, coalesce(l.grade, '') as gr, sum(l.qty) as q, sum(l.pcs) as b, count(*) as n, sum(coalesce(l.cops, 0)) as c
      from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.extra ? 'purCode' and l.extra->>'purCode' in (select pc from p) and v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' group by 1, 2, 3, 4
    ), dn as materialized (  -- new dispatches taking stock of a purchase line
      select l.stock_line_id as pid, sum(l.qty) as q, sum(l.pcs) as b, sum(coalesce(l.cops, 0)) as c from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.stock_line_id in (select id from p) and v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' and not coalesce(l.extra, '{}'::jsonb) ? 'purCode' group by 1
    ), r as materialized (
      select l.extra->>'stkPurCode' as pc, l.item_id, coalesce(l.grade, '') as gr, sum(l.qty) as q, sum(l.pcs) as b, count(*) as n
      from voucher_lines l where l.extra ? 'stkPurCode' and l.extra->>'stkPurCode' in (select pc from p) group by 1, 2, 3
    ), rn as materialized (  -- new purchase returns made from a purchase line
      select l.source_line_id as pid, sum(l.qty) as q, sum(l.pcs) as b from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.source_line_id in (select id from p) and v.type = 'PURCHASE_RETURN' and v.status <> 'CANCELLED' and not coalesce(l.extra, '{}'::jsonb) ? 'stkPurCode' group by 1
    )
    select p.*,
      coalesce(d.q, 0) * coalesce(r.n, 1) + coalesce(r.q, 0) * coalesce(d.n, 1) + coalesce(dn.q, 0) + coalesce(rn.q, 0) as "dispatchQty",
      p.w - (coalesce(d.q, 0) * coalesce(r.n, 1) + coalesce(r.q, 0) * coalesce(d.n, 1) + coalesce(dn.q, 0) + coalesce(rn.q, 0)) as "pendingQty",
      p.pcs - (coalesce(d.b, 0) * coalesce(r.n, 1) + coalesce(r.b, 0) * coalesce(d.n, 1) + coalesce(dn.b, 0) + coalesce(rn.b, 0)) as "pendingBox",
      coalesce(d.c, 0) * coalesce(r.n, 1) + coalesce(dn.c, 0) as "dispatchCops"
    from p
      left join d on d.pc = p.pc and d.ch = p.ch and d.item_id = p."itemId" and d.gr = p.gr
      left join r on r.pc = p.pc and r.item_id = p."itemId" and r.gr = p.gr
      left join dn on dn.pid = p.id left join rn on rn.pid = p.id`;
}

/** pending sales-order lines (Tradding_AllPendingSalesOrder, status PENDING) */
export function pendingSalesOrderLinesSql(ctx: Ctx, f: Filters) {
  return sql`
    with o as materialized (
      select l.id, v.id as "voucherId", v.legacy_code as oc, coalesce(v.extra->>'orderTypeNo', '0') as ot, l.item_id, l.qty, l.pcs, l.brand
      from vouchers v join voucher_lines l on l.voucher_id = v.id
      where v.type = 'SALES_ORDER' and coalesce(v.extra->>'approvedQ', case when v.status = 'PENDING_APPROVAL' then '0' else '1' end) <> '0'
        and coalesce(l.extra->>'st24', case when l.line_status = 'CLOSED' then 'CLOSE' else 'PENDING' end) = 'PENDING'
        ${scope(ctx, f)}
    ), d as materialized (
      select l.extra->>'orderCode' as oc, sum(l.qty) as q, sum(l.pcs) as b, count(*) as n from voucher_lines l join vouchers v on v.id = l.voucher_id
      where v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' and l.extra ? 'orderCode' and l.extra->>'orderCode' = any(array(select oc from o)) group by 1
    ), s as materialized (
      select l.extra->>'orderCode' as oc, l.item_id, sum(l.qty) as w, sum(l.pcs) as b, count(*) as n from voucher_lines l join vouchers v on v.id = l.voucher_id
      where v.type = 'SALE_BILL' and v.status <> 'CANCELLED' and l.extra ? 'orderCode' and l.extra->>'orderCode' = any(array(select oc from o)) and not coalesce(l.extra, '{}'::jsonb) ? 'disptCode' group by 1, 2
    ), nw as materialized (  -- new dispatches / bills made from an order line
      select l.source_line_id as oid, sum(l.qty) as q, sum(l.pcs) as b from voucher_lines l join vouchers v on v.id = l.voucher_id
      where v.type in ('DISPATCH_SCHEDULE', 'SALE_BILL') and v.status <> 'CANCELLED' and l.source_line_id = any(array(select id from o)) and not coalesce(l.extra, '{}'::jsonb) ? 'orderCode' group by 1
    )
    select o.id, o."voucherId", o.item_id as "itemId", o.brand, o.qty as "ordQty", o.pcs as "ordPcs", o.ot,
      case when o.ot = '1' then o.pcs - (coalesce(d.b, 0) * coalesce(s.n, 1) + coalesce(s.b, 0) * coalesce(d.n, 1) + coalesce(nw.b, 0))
        else o.qty - (coalesce(d.q, 0) * coalesce(s.n, 1) + coalesce(s.w, 0) * coalesce(d.n, 1) + coalesce(nw.q, 0)) end as pending
    from o left join d on d.oc = o.oc left join s on s.oc = o.oc and s.item_id = o.item_id left join nw on nw.oid = o.id`;
}
function pendingSalesOrderSql(ctx: Ctx, f: Filters, byBrand = false) {
  return sql`select x."itemId", ${sql.raw(byBrand ? 'upper(btrim(coalesce(x.brand, \'\')))' : "''")} as brand, sum(x.pending) as pending from (${pendingSalesOrderLinesSql(ctx, f)}) x group by 1, 2`;
}

/** pending purchase-order lines (Tradding_AllPendingView, status PENDING) */
export function pendingPurchaseOrderLinesSql(ctx: Ctx, f: Filters) {
  return sql`
    with o as materialized (
      select l.id, v.id as "voucherId", v.legacy_code as oc, coalesce(v.extra->>'orderTypeNo', '0') as ot, l.item_id, l.qty, l.pcs, l.brand
      from vouchers v join voucher_lines l on l.voucher_id = v.id
      where v.type = 'PURCHASE_ORDER' and coalesce(v.extra->>'approvedQ', case when v.status = 'PENDING_APPROVAL' then '0' else '1' end) <> '0'
        and coalesce(l.extra->>'st24', case when l.line_status = 'CLOSED' then 'CLOSE' else 'PENDING' end) = 'PENDING'
        ${scope(ctx, f)}
    ), p as materialized (
      select l.extra->>'poCode' as oc, l.item_id, sum(l.pcs) as b, sum(coalesce((l.extra->>'stockQty')::numeric, l.qty)) as w from voucher_lines l
      where l.extra ? 'poCode' and l.extra->>'poCode' = any(array(select oc from o)) group by 1, 2
    ), nw as materialized (
      select l.source_line_id as oid, sum(l.qty) as w, sum(l.pcs) as b from voucher_lines l join vouchers v on v.id = l.voucher_id
      where v.type = 'PURCHASE_BILL' and v.status <> 'CANCELLED' and l.source_line_id = any(array(select id from o)) and not coalesce(l.extra, '{}'::jsonb) ? 'poCode' group by 1
    )
    select o.id, o."voucherId", o.item_id as "itemId", o.brand, o.qty as "ordQty", o.pcs as "ordPcs", o.ot,
      case when o.ot = '1' then coalesce(p.b, 0) + coalesce(nw.b, 0) else coalesce(p.w, 0) + coalesce(nw.w, 0) end as "purQty",
      case when o.ot = '1' then o.pcs - coalesce(p.b, 0) - coalesce(nw.b, 0) else o.qty - coalesce(p.w, 0) - coalesce(nw.w, 0) end as pending
    from o left join p on p.oc = o.oc and p.item_id = o.item_id left join nw on nw.oid = o.id`;
}
function pendingPurchaseOrderSql(ctx: Ctx, f: Filters, byBrand = false) {
  return sql`select x."itemId", ${sql.raw(byBrand ? 'upper(btrim(coalesce(x.brand, \'\')))' : "''")} as brand, sum(x.pending) as pending from (${pendingPurchaseOrderLinesSql(ctx, f)}) x group by 1, 2`;
}

/** Final Reports → SOLD UNSOLD */
/** kept until something that moves stock is saved (see memoChan) */
export const soldUnsold = (ctx: Ctx, f: Filters) =>
  memoChan('stock', 'soldUnsold|' + [ctx.companyId, ctx.mcId, ctx.fyId, ctx.period].join('|') + '|' + JSON.stringify(f ?? {}), 30 * 60_000, () => soldUnsoldNow(ctx, f));
async function soldUnsoldNow(ctx: Ctx, f: Filters) {
  // independent queries: run together
  const [stock, so, po, items] = await Promise.all([
    ctx.db.execute<Row>(sql`select x."itemId", sum(x."pendingQty") as q from (${pendingPurchaseSql(ctx, f)}) x group by 1`),
    ctx.db.execute<Row>(pendingSalesOrderSql(ctx, f)),
    ctx.db.execute<Row>(pendingPurchaseOrderSql(ctx, { ...f, costCenters: undefined })),
    ctx.db.execute<Row>(sql`select id, legacy_code as code, name from items where company_id = ${ctx.mcId}`)
  ]);
  const m = new Map<number, { stock: number; so: number; po: number }>();
  const at = (id: unknown) => { const k = Number(id); if (!m.has(k)) m.set(k, { stock: 0, so: 0, po: 0 }); return m.get(k)!; };
  for (const r of stock.rows) at(r.itemId).stock += N(r.q);
  for (const r of so.rows) at(r.itemId).so += N(r.pending);
  for (const r of po.rows) at(r.itemId).po += N(r.pending);
  const rows = items.rows
    .map((it) => {
      const v = m.get(Number(it.id)) ?? { stock: 0, so: 0, po: 0 };
      const stockQ = r2(v.stock), soQ = r2(v.so), poQ = r2(v.po);
      return { itemId: Number(it.id), code: it.code, name: String(it.name ?? '').trim(), stock: stockQ, saleOrderPending: soQ, soldUnsold: r2(v.stock - v.so), purchasePending: poQ, unsoldAfterPurchase: r2(v.stock - v.so + v.po) };
    })
    .filter((r) => r.stock > 0 || r.purchasePending > 0 || r.saleOrderPending > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const t = (k: keyof (typeof rows)[number]) => rows.reduce((s, r) => s + Math.round(N(r[k]) * 100), 0) / 100;
  return { rows, totals: { stock: t('stock'), saleOrderPending: t('saleOrderPending'), soldUnsold: t('soldUnsold'), purchasePending: t('purchasePending'), unsoldAfterPurchase: t('unsoldAfterPurchase') } };
}

/** Sold / Unsold per item + brand with locked stock (saved report "Brandwise Sold-UnSold Report") */
/** kept until something that moves stock is saved (see memoChan) */
export const soldUnsoldByBrand = (ctx: Ctx, f: Filters) =>
  memoChan('stock', 'soldUnsoldByBrand|' + [ctx.companyId, ctx.mcId, ctx.fyId, ctx.period].join('|') + '|' + JSON.stringify(f ?? {}), 30 * 60_000, () => soldUnsoldByBrandNow(ctx, f));
async function soldUnsoldByBrandNow(ctx: Ctx, f: Filters) {
  const B = sql.raw(`upper(btrim(coalesce(x.brand, '')))`);
  const [stock, lock, so, po, items] = await Promise.all([
    ctx.db.execute<Row>(sql`select x."itemId", ${B} as brand, sum(x."pendingQty") as q from (${pendingPurchaseSql(ctx, f)}) x group by 1, 2`),
    ctx.db.execute<Row>(sql`select x."itemId", ${B} as brand, sum(x."pendingQty") as q from (${pendingPurchaseSql(ctx, f, 'lock')}) x group by 1, 2`),
    ctx.db.execute<Row>(pendingSalesOrderSql(ctx, f, true)),
    ctx.db.execute<Row>(pendingPurchaseOrderSql(ctx, { ...f, costCenters: undefined }, true)),
    ctx.db.execute<Row>(sql`select id, name from items where company_id = ${ctx.mcId}`)
  ]);
  const names = new Map(items.rows.map((r) => [Number(r.id), String(r.name ?? '').trim()]));
  const m = new Map<string, { itemId: number; brand: string; stock: number; lock: number; so: number; po: number }>();
  const at = (r: Row) => { const k = r.itemId + '|' + r.brand; if (!m.has(k)) m.set(k, { itemId: Number(r.itemId), brand: String(r.brand ?? ''), stock: 0, lock: 0, so: 0, po: 0 }); return m.get(k)!; };
  for (const r of stock.rows) at(r).stock += N(r.q);
  for (const r of lock.rows) at(r).lock += N(r.q);
  for (const r of so.rows) at(r).so += N(r.pending);
  for (const r of po.rows) at(r).po += N(r.pending);
  return [...m.values()]
    .map((v) => ({ itemId: v.itemId, name: names.get(v.itemId) ?? '', brand: v.brand, stock: r2(v.stock), lock: r2(v.lock), so: r2(v.so), po: r2(v.po), bal: r2(v.stock + v.po - v.so - v.lock) }))
    .filter((r) => r.stock > 0 || r.po > 0 || r.so > 0 || r.lock > 0)
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
}

/** Purchase Stock Pending List (Pending Order Form → Stock-F9): Pending / Clear / Lock as the old screen */
/** kept until something that moves stock is saved (see memoChan) */
export const purchaseStock = (ctx: Ctx, f: Filters & { mode?: string; from?: string; to?: string; q?: string; all?: boolean }) =>
  memoChan('stock', 'purchaseStock|' + [ctx.companyId, ctx.mcId, ctx.fyId, ctx.period].join('|') + '|' + JSON.stringify(f ?? {}), 30 * 60_000, () => purchaseStockNow(ctx, f));
async function purchaseStockNow(ctx: Ctx, f: Filters & { mode?: string; from?: string; to?: string; q?: string; all?: boolean }) {
  // open: the old Purchase Stock List's Pending (pending quantity, not stock-cleared — locked lines too)
  const mode = f.mode === 'clear' ? 'clear' : f.mode === 'lock' ? 'lock' : f.mode === 'all' ? 'all' : f.mode === 'open' ? 'open' : 'pending';
  const like = f.q ? '%' + f.q + '%' : null;
  const res = await ctx.db.execute<Row>(sql`
    select x.id, x.number, x.date, x.w, x.pcs, x.lot, x.brand, x.gr as grade, x.ch as "challanNo", x.rate, x.lock, x.clear,
      x."dispatchQty", x."pendingQty", x."pendingBox", it.name as "itemName", it.legacy_code as "itemCode", a.name as party,
      c.short_name as com, v.ref_no as "invNo", v.ref_date as "invDate", v.extra->>'avgRate' as "avgRate", v.vehicle_no as vehicle, v.amount as "billAmt", v.net_amount as "billNet",
      t.name as transporter, dp.name as "deliveryParty", coalesce(nullif(l.lr_no, ''), v.lr_no) as "lrNo", l.challan_date as "challanDate", coalesce(l.extra->>'purType', 'PUR') as "purType",
      coalesce(nullif(v.extra->>'supplier', ''), ml.name) as supplier, g.name as godown, x.cops, x."dispatchCops", l.taxable_amount as "taxable", c.name as "companyName"
    from (${pendingPurchaseSql(ctx, f, mode === 'lock' ? 'lock' : 'all')}) x
      join items it on it.id = x."itemId" join vouchers v on v.id = x."voucherId" join voucher_lines l on l.id = x.id
      left join accounts a on a.id = x."partyId" left join companies c on c.id = x."companyId"
      left join transporters t on t.id = v.transporter_id left join accounts dp on dp.id = v.delivery_party_id
      left join accounts ml on ml.id = v.mill_id left join godowns g on g.id = coalesce(l.godown_id, v.godown_id)
    where ${sql.raw(mode === 'pending' ? `x."pendingQty" > 0 and x.clear is null and x.lock is null` : mode === 'open' ? `x."pendingQty" > 0 and x.clear is null`
      : mode === 'clear' ? `(abs(x."pendingQty") < 0.0005 or x.clear is not null) and x.clear is distinct from 'OLDYEAR'` : mode === 'all' ? `x.clear is distinct from 'OLDYEAR'` : 'true')}
      ${f.from ? sql`and x.date >= ${f.from}` : sql``} ${f.to ? sql`and x.date <= ${f.to}` : sql``}
      ${like ? sql`and (it.name ilike ${like} or a.name ilike ${like} or x.number ilike ${like} or x.lot ilike ${like} or x.ch ilike ${like})` : sql``}
    order by x.date desc, x.number ${sql.raw(f.all ? '' : 'limit 5000')}`);
  const rows = res.rows.map((r) => ({ ...r, w: r3(N(r.w)), dispatchQty: r3(N(r.dispatchQty)), pendingQty: r3(N(r.pendingQty)), pendingBox: r3(N(r.pendingBox)) }));
  return { mode, rows, totals: { qty: r3(rows.reduce((s, r) => s + r.w, 0)), dispatched: r3(rows.reduce((s, r) => s + r.dispatchQty, 0)), pending: r3(rows.reduce((s, r) => s + r.pendingQty, 0)), box: r3(rows.reduce((s, r) => s + r.pendingBox, 0)) } };
}

/** Hold-F6 / Open-F2 of the old Purchase Stock List: lock or unlock the whole purchase of the lines chosen (old Purs_Lock) */
export async function setStockLock(ctx: Ctx, body: { lineIds?: number[]; lock?: boolean }) {
  const ids = (body.lineIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return { updated: 0 };
  const res = await ctx.db.execute(sql`
    update voucher_lines l set extra = case when ${!!body.lock} then coalesce(l.extra, '{}'::jsonb) || '{"lock": "1"}'::jsonb else coalesce(l.extra, '{}'::jsonb) - 'lock' end
    from vouchers v where v.id = l.voucher_id and v.type = 'PURCHASE_BILL' and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})
      and l.voucher_id in (select x.voucher_id from voucher_lines x where x.id in ${sql.raw('(' + ids.join(',') + ')')})`);
  return { updated: res.rowCount ?? 0 };
}

/** Stock Clear (F11) / ReOpen (F12): mark purchase lines' remaining stock as cleared, or open it again */
export async function setStockClear(ctx: Ctx, body: { lineIds?: number[]; clear?: boolean }) {
  const ids = (body.lineIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return { updated: 0 };
  const res = await ctx.db.execute(sql`
    update voucher_lines l set extra = case when ${!!body.clear} then coalesce(l.extra, '{}'::jsonb) || '{"stockClear": "1"}'::jsonb else coalesce(l.extra, '{}'::jsonb) - 'stockClear' end
    from vouchers v where v.id = l.voucher_id and v.type = 'PURCHASE_BILL' and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})
      and l.id in ${sql.raw('(' + ids.join(',') + ')')} and coalesce(l.extra->>'stockClear', '') <> 'OLDYEAR'`);
  return { updated: res.rowCount ?? 0 };
}

const STATUS: Record<string, string> = { pending: 'PENDING', clear: 'CLEAR', lock: 'LOCK' };
/** "Purchase Report" grid of the Pending Order form: purchase stock summed per brand + item + lot + grade + purchase type */
/** kept until something that moves stock is saved (see memoChan) */
export const purchaseStockSummary = (ctx: Ctx, f: Filters & { mode?: string; from?: string; to?: string }) =>
  memoChan('stock', 'purchaseStockSummary|' + [ctx.companyId, ctx.mcId, ctx.fyId, ctx.period].join('|') + '|' + JSON.stringify(f ?? {}), 30 * 60_000, () => purchaseStockSummaryNow(ctx, f));
async function purchaseStockSummaryNow(ctx: Ctx, f: Filters & { mode?: string; from?: string; to?: string }) {
  const { mode, rows } = await purchaseStock(ctx, { ...f, all: true });
  type G = { brand: string; item: string; lot: string; grade: string; purType: string; status: string; w: number; d: number; p: number; box: number };
  const m = new Map<string, G>();
  for (const r of rows as (Row & { w: number; dispatchQty: number; pendingQty: number; pendingBox: number })[]) {
    const status = mode === 'all' ? (r.clear || Math.abs(r.pendingQty) < 0.0005 ? 'CLEAR' : r.lock ? 'LOCK' : 'PENDING') : STATUS[mode];
    const brand = String(r.brand ?? '').trim(), item = String(r.itemName ?? '').trim(), lot = String(r.lot ?? '').trim(), grade = String(r.grade ?? '').trim();
    const k = [brand, item, lot, grade, r.purType, status].join('|');
    if (!m.has(k)) m.set(k, { brand, item, lot, grade, purType: String(r.purType ?? ''), status, w: 0, d: 0, p: 0, box: 0 });
    const g = m.get(k)!; g.w += r.w; g.d += r.dispatchQty; g.p += r.pendingQty; g.box += r.pendingBox;
  }
  const cmp = (a: unknown, b: unknown) => String(a ?? '').localeCompare(String(b ?? ''));
  const out = [...m.values()].map((g) => ({ ...g, w: r3(g.w), d: r3(g.d), p: r3(g.p), box: r3(g.box) }))
    .sort((a, b) => cmp(a.brand, b.brand) || cmp(a.item, b.item) || cmp(a.lot, b.lot) || cmp(a.grade, b.grade) || cmp(a.purType, b.purType));
  return { mode, rows: out };
}
