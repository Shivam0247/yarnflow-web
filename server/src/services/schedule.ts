/**
 * Dispatch schedule, as the old trading software (FrmDispatchSchedule):
 *  1. Order No → "Pending Sales Order List": an approved, pending sales-order line is picked; it fills the party,
 *     delivery party, agent, sales person, supplier, credit days and the item line.
 *  2. Purchase Id → "Purchase Stock Pending List": pending purchase stock of that item, bought from the supplier's
 *     party group; the picked purchase line gives the lot, grade, challan, cartons and quantity.
 *  3. Save → the schedule; and, only when the book says so (old Bok_DispBaseSale_AutoReq — off on every old
 *     schedule book), with it the sale bill in the book's sale book (Bok_DispBaseSale_SlBkCode). The schedule rate includes GST: the bill rate is rate ÷ (1 + GST%), so the bill
 *     total is Sch. Qty × Rate. Changing the schedule makes its bill again under the same number; deleting it
 *     deletes the bill. A bill with an e-invoice or an e-way bill keeps its schedule as it is.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { accounts, books, items, vouchers, voucherLines } from '../db/schema.js';
import { conflict, unprocessable } from '../lib/errors.js';
import { r3 } from '../lib/money.js';
import type { Ctx } from './context.js';
import { pendingPurchaseSql } from './trading.js';
import { TYPES } from './types.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;

/* ------------------------------------------------------------------ the two pick lists */

/** Pending Sales Order List (old FrmPendingPurOrder, mode DisSchChallan): approved, pending order lines of this
 *  company with every field the schedule takes from the order */
export async function scheduleOrders(ctx: Ctx, q: { to?: string; exclude?: string }) {
  const ex = Number(q.exclude) || 0;
  // the old Tradding_AllPendingSalesOrder count (see trading.pendingSalesOrderLinesSql), worked out only for the
  // orders that can still be scheduled (approved, open or partly done) so the list opens at once
  const res = await ctx.db.execute<Row>(sql`
    with o as materialized (
      select l.id, v.legacy_code as oc, coalesce(v.extra->>'orderTypeNo', '0') as ot, l.item_id, l.qty, l.pcs
      from vouchers v join voucher_lines l on l.voucher_id = v.id
      where v.company_id = ${ctx.companyId} and v.type = 'SALES_ORDER' and v.status in ('OPEN', 'PARTIAL')
        and coalesce(v.extra->>'approvedQ', '1') <> '0'
        and coalesce(l.extra->>'st24', case when l.line_status = 'CLOSED' then 'CLOSE' else 'PENDING' end) = 'PENDING'
        ${q.to ? sql`and v.date <= ${q.to}` : sql``}
    ), d as materialized (
      select l.extra->>'orderCode' as oc, sum(l.qty) as q, sum(l.pcs) as b, count(*) as n from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.extra ? 'orderCode' and l.extra->>'orderCode' in (select oc from o where oc is not null)
        and v.type = 'DISPATCH_SCHEDULE' and v.status <> 'CANCELLED' group by 1
    ), s as materialized (
      select l.extra->>'orderCode' as oc, l.item_id, sum(l.qty) as w, sum(l.pcs) as b, count(*) as n from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.extra ? 'orderCode' and l.extra->>'orderCode' in (select oc from o where oc is not null)
        and v.type = 'SALE_BILL' and v.status <> 'CANCELLED' and not coalesce(l.extra, '{}'::jsonb) ? 'disptCode' group by 1, 2
    ), nw as materialized (
      select l.source_line_id as oid, sum(l.qty) as q, sum(l.pcs) as b from voucher_lines l join vouchers v on v.id = l.voucher_id
      where l.source_line_id in (select id from o) and v.type in ('DISPATCH_SCHEDULE', 'SALE_BILL') and v.status <> 'CANCELLED' and not coalesce(l.extra, '{}'::jsonb) ? 'orderCode' group by 1
    ), p as (
      select o.id, case when o.ot = '1' then o.pcs - (coalesce(d.b, 0) * coalesce(s.n, 1) + coalesce(s.b, 0) * coalesce(d.n, 1) + coalesce(nw.b, 0))
        else o.qty - (coalesce(d.q, 0) * coalesce(s.n, 1) + coalesce(s.w, 0) * coalesce(d.n, 1) + coalesce(nw.q, 0)) end as pending
      from o left join d on d.oc = o.oc left join s on s.oc = o.oc and s.item_id = o.item_id left join nw on nw.oid = o.id
    ), mine as (  -- what the schedule being changed already takes, so its own order stays in the list
      select l.source_line_id as id, sum(l.qty) as q from voucher_lines l where l.voucher_id = ${ex} and l.source_line_id is not null group by 1
    )
    select l.id as "lineId", v.id as "voucherId", v.number as "orderNo", v.date, v.party_id as "partyId", a.name as "partyName",
      pg.name as "partyGroup", v.delivery_party_id as "deliveryPartyId", dp.name as "deliveryParty",
      v.broker_id as "brokerId", br.name as broker, v.sales_person_id as "salesPersonId", v.mill_id as "millId", mi.name as "supplier",
      v.transporter_id as "transporterId", v.credit_days as "creditDays", v.remark as "remark", v.delivery_address as "deliveryAddress",
      v.brokerage_rate as "brkRate", v.brokerage_type as "brkType", v.extra->>'brokeragePct' as "brkPct",
      l.item_id as "itemId", it.name as "itemName", it.hsn, coalesce(nullif(l.unit, ''), it.unit) as unit, l.brand, l.lot_no as "lotNo", l.grade,
      l.rate, l.disc_pct as "discPct", l.freight_pct as "freightPct", l.gst_rate as "gstRate", l.remark1 as "lineRemark",
      l.qty as "ordQty", l.pcs as "ordPcs", l.extra->'rateBreakup' as "rateBreakup",
      p.pending + coalesce(mine.q, 0) as pending, 'PENDING' as status
    from p
      join voucher_lines l on l.id = p.id join vouchers v on v.id = l.voucher_id
      left join accounts a on a.id = v.party_id left join persons pg on pg.id = a.party_group_id
      left join accounts dp on dp.id = v.delivery_party_id left join persons br on br.id = v.broker_id
      left join accounts mi on mi.id = v.mill_id left join items it on it.id = l.item_id
      left join mine on mine.id = l.id
    where p.pending + coalesce(mine.q, 0) > 0.0005
    order by v.date desc, v.number desc, l.line_no`);
  const rows = res.rows.map((r) => {
    const brkPct = r.brkType === 'PERCENT' ? N(r.brkRate) : N(r.brkPct);
    const brkKg = r.brkType === 'PERCENT' ? 0 : N(r.brkRate);
    return { ...r, ordQty: r3(N(r.ordQty)), pending: r3(N(r.pending)), dispQty: r3(N(r.ordQty) - N(r.pending)), rate: N(r.rate), brkPct, brkKg };
  });
  return { rows };
}

/** Purchase Stock Pending List (old mode DisSchChallan_PurchaseList): pending stock of one item, bought from the
 *  supplier's party group (the supplier itself when it has no group) */
export async function scheduleStock(ctx: Ctx, q: { itemId?: string; supplierId?: string; exclude?: string }) {
  const itemId = Number(q.itemId) || 0;
  if (!itemId) throw unprocessable('Select the order first');
  const sup = Number(q.supplierId) || 0;
  const ex = Number(q.exclude) || 0;
  // the purchase parties of the supplier's party group (old P_MtryCode = supplier's group)
  const [s] = sup ? (await ctx.db.execute<Row>(sql`select id, party_group_id as g from accounts where id = ${sup}`)).rows : [];
  const parties = s
    ? s.g ? (await ctx.db.execute<Row>(sql`select id from accounts where company_id = ${ctx.mcId} and party_group_id = ${Number(s.g)}`)).rows.map((r) => Number(r.id)) : [Number(s.id)]
    : [];
  if (s && !parties.length) return { rows: [] };
  const res = await ctx.db.execute<Row>(sql`
    with x as (${pendingPurchaseSql(ctx, { companies: String(ctx.companyId), items: String(itemId), parties: parties.join(',') }, 'all')}),
    mine as (select l.stock_line_id as id, sum(l.qty) as q, sum(l.pcs) as b from voucher_lines l where l.voucher_id = ${ex} and l.stock_line_id is not null group by 1)
    select x.id as "lineId", x.number as "purchaseId", x.date, v.ref_no as "invNo", nullif(x.ch, '') as "challanNo", l.challan_date as "challanDate",
      a.name as "partyName", x."partyId", it.name as "itemName", x.brand, x.lot, nullif(x.gr, '') as grade, l.cops, x.w as "purQty",
      x."dispatchQty" - coalesce(mine.q, 0) as "dispQty", x."pendingQty" + coalesce(mine.q, 0) as "pendingQty", x."pendingBox" + coalesce(mine.b, 0) as "pendingBox",
      x.rate, v.extra->>'avgRate' as "avgRate", g.name as godown, l.godown_id as "godownId", t.name as transporter, v.transporter_id as "transporterId",
      dp.name as "deliveryParty", v.extra->>'supplier' as supplier, coalesce(l.lr_no, v.lr_no) as "lrNo", c.short_name as company, v.vehicle_no as "vehicleNo",
      x.lock, l.extra->>'boxType' as "boxType"
    from x join voucher_lines l on l.id = x.id join vouchers v on v.id = x."voucherId" join items it on it.id = x."itemId"
      left join accounts a on a.id = x."partyId" left join godowns g on g.id = l.godown_id left join transporters t on t.id = v.transporter_id
      left join accounts dp on dp.id = v.delivery_party_id left join companies c on c.id = x."companyId" left join mine on mine.id = x.id
    where x.clear is null and x."pendingQty" + coalesce(mine.q, 0) > 0.0005
    order by x.date, x.number`);
  return { rows: res.rows.map((r) => ({ ...r, purQty: r3(N(r.purQty)), dispQty: r3(N(r.dispQty)), pendingQty: r3(N(r.pendingQty)), pendingBox: N(r.pendingBox), lock: r.lock ? 'YES' : 'NO' })) };
}

/* ------------------------------------------------------------------ checks while saving */

/** the stock a schedule takes: the purchase line must still have it (old "Stock Quantity is Nagative"), must not
 *  be locked, and the schedule date cannot be before the purchase challan date */
export async function checkScheduleStock(ctx: Ctx, lines: { stockLineId?: number | null; qty?: unknown; itemId?: number | null }[], date: string, existingId?: number) {
  const want = new Map<number, number>();
  for (const l of lines) if (l.stockLineId) want.set(l.stockLineId, (want.get(l.stockLineId) ?? 0) + N(l.qty));
  if (!want.size) return;
  const ids = [...want.keys()];
  const own = await ctx.db.execute<Row>(sql`
    select l.id, l.item_id, l.challan_date, coalesce(l.challan_date, v.date) as d, v.type, v.company_id from voucher_lines l join vouchers v on v.id = l.voucher_id
    where l.id in ${sql.raw('(' + ids.join(',') + ')')}`);
  for (const r of own.rows) {
    if (r.type !== 'PURCHASE_BILL' || Number(r.company_id) !== ctx.companyId) throw unprocessable('The stock picked is not a purchase of this company');
    if (String(r.d).slice(0, 10) > date) throw unprocessable('Sedule Date is Wrong. Sedule Date is Less then Purchase Challan Date. Please Enter Proper Sedule Date.');
  }
  if (own.rows.length !== ids.length) throw unprocessable('The stock picked was not found');
  const itemIds = [...new Set(own.rows.map((r) => Number(r.item_id)))];
  const st = await ctx.db.execute<Row>(sql`
    with x as (${pendingPurchaseSql(ctx, { companies: String(ctx.companyId), items: itemIds.join(',') }, 'all')}),
    mine as (select l.stock_line_id as id, sum(l.qty) as q from voucher_lines l where l.voucher_id = ${existingId ?? 0} and l.stock_line_id is not null group by 1)
    select x.id, x.number, x."pendingQty" + coalesce(mine.q, 0) as pending, x.lock, x.clear from x left join mine on mine.id = x.id
    where x.id in ${sql.raw('(' + ids.join(',') + ')')}`);
  for (const r of st.rows) {
    if (r.lock) throw unprocessable(`Stock Is Lock You Can Not Select It. Please Contact To Admin (${r.number})`);
    if (r.clear) throw unprocessable(`The stock of ${r.number} is cleared`);
    const w = want.get(Number(r.id)) ?? 0;
    if (w > N(r.pending) + 0.0005) throw unprocessable(`Stock Quantity is Nagative. ${r.number} has ${r3(N(r.pending))} pending, the schedule takes ${r3(w)}`);
  }
}

/* ------------------------------------------------------------------ the sale bill made with the schedule */

interface AutoBill { id: number; number: string; irn: string | null; ewbNo: string | null; shared: boolean; v: typeof vouchers.$inferSelect }

/** the sale bill made from a schedule; `shared` when that bill also bills other schedules (then it is not the
 *  schedule's own bill and is left alone) */
export async function autoBillOf(ctx: Ctx, scheduleId: number): Promise<AutoBill | null> {
  const r = await ctx.db.execute<Row>(sql`
    select distinct b.id from vouchers b join voucher_lines bl on bl.voucher_id = b.id
    where b.type = 'SALE_BILL' and b.status <> 'CANCELLED' and bl.source_line_id in (select id from voucher_lines where voucher_id = ${scheduleId})`);
  if (!r.rows.length) return null;
  const id = Number(r.rows[0].id);
  const [v] = await ctx.db.select().from(vouchers).where(eq(vouchers.id, id));
  const other = await ctx.db.execute<Row>(sql`
    select 1 from voucher_lines bl left join voucher_lines s on s.id = bl.source_line_id
    where bl.voucher_id = ${id} and (s.voucher_id is distinct from ${scheduleId}) limit 1`);
  return { id, number: v.number, irn: v.irn ?? null, ewbNo: v.ewbNo ?? null, shared: other.rows.length > 0 || r.rows.length > 1, v };
}

/** the sale book a schedule book bills in at save — only when the book says so (old Bok_DispBaseSale_AutoReq, with
 *  the sale book Bok_DispBaseSale_SlBkCode). Otherwise, as the old DISPATCH SCHEDULE book, the schedule is saved alone
 *  and its sale bill is made in Sale Bill: party → the pending challan list (Dispatch Schedule). */
async function saleBookOf(ctx: Ctx, bookId: number | null) {
  if (!bookId) return null;
  const [b] = await ctx.db.select({ extra: books.extra }).from(books).where(eq(books.id, bookId));
  const x = (b?.extra as Row | null) ?? {};
  if (x.autoSaleBill !== true) return null;
  const sb = Number(x.autoSaleBookId) || 0;
  if (!sb) return null;
  const [s] = await ctx.db.select({ id: books.id, isActive: books.isActive }).from(books).where(and(eq(books.id, sb), eq(books.voucherType, 'SALE_BILL')));
  return s && s.isActive ? s.id : null;
}

/** before a schedule is changed or deleted: its own sale bill goes (to be made again). Old messages when it cannot. */
export async function releaseAutoBill(ctx: Ctx, scheduleId: number, scheduleNo: string) {
  // only books that make their sale bill with the schedule; a bill made by hand stays (it blocks the change instead)
  const [ds] = await ctx.db.select({ bookId: vouchers.bookId }).from(vouchers).where(eq(vouchers.id, scheduleId));
  if (!ds || !(await saleBookOf(ctx, ds.bookId))) return null;
  const b = await autoBillOf(ctx, scheduleId);
  if (!b) return null;
  const why = b.irn ? 'E-Invoice Found Againts this Dispatch Schedule.' : b.ewbNo ? 'E-Way Bill Found Againts this Dispatch Schedule.' : b.shared ? 'Sales Bill Found Againts this Dispatch Schedule.' : '';
  if (why) throw conflict(`${why} Schedule No: ${scheduleNo} - Sales Bill No : ${b.number}. So, You can not Change Or Delete this Schedule`);
  const { deleteDoc } = await import('./documents.js');
  await deleteDoc(ctx, TYPES.SALE_BILL, b.id);
  // what was written on the bill itself is kept for the bill made again
  const v = b.v;
  return { number: v.number, bookId: v.bookId, refDate: v.refDate, lrNo: v.lrNo, lrDate: v.lrDate, driverName: v.driverName, parcels: v.parcels, remark: v.remark, refNo: v.refNo,
    collectionPersonId: v.collectionPersonId, distanceKm: v.distanceKm, extra: v.extra };
}

/** the collection person the party is given to (old P_Collector) */
async function partyCollector(ctx: Ctx, partyId: number | null) {
  if (!partyId) return null;
  const [a] = await ctx.db.select({ c: accounts.collectionPersonId }).from(accounts).where(eq(accounts.id, partyId));
  return a?.c ?? null;
}

/** make (or make again) the sale bill of an approved schedule in its book's sale book */
export async function syncAutoBill(ctx: Ctx, scheduleId: number, keep?: Awaited<ReturnType<typeof releaseAutoBill>>) {
  const [ds] = await ctx.db.select().from(vouchers).where(eq(vouchers.id, scheduleId));
  if (!ds || ds.type !== 'DISPATCH_SCHEDULE') return null;
  if (!['OPEN', 'PARTIAL'].includes(ds.status)) return null; // waiting for approval: the bill is made when it is approved
  if (await autoBillOf(ctx, scheduleId)) return null;
  const bookId = keep?.bookId ?? (await saleBookOf(ctx, ds.bookId));
  if (!bookId) return null;
  const lines = await ctx.db.select().from(voucherLines).where(eq(voucherLines.voucherId, scheduleId)).orderBy(voucherLines.lineNo);
  if (!lines.length) return null;
  const its = await ctx.db.select({ id: items.id, gstRate: items.gstRate }).from(items).where(inArray(items.id, lines.map((l) => l.itemId).filter(Boolean) as number[]));
  const gstOf = new Map(its.map((i) => [i.id, N(i.gstRate)]));
  const orderLines = lines.map((l) => l.orderLineId).filter(Boolean) as number[];
  const ord = orderLines.length ? await ctx.db.select().from(voucherLines).where(inArray(voucherLines.id, orderLines)) : [];
  const ordAt = new Map(ord.map((o) => [o.id, o]));
  const kx = (keep?.extra ?? {}) as Record<string, unknown>;
  const body = {
    bookId, number: keep?.number ?? undefined, date: ds.date, partyId: ds.partyId, deliveryPartyId: ds.deliveryPartyId, brokerId: ds.brokerId, salesPersonId: ds.salesPersonId,
    millId: ds.millId, creditDays: ds.creditDays, transporterId: ds.transporterId, vehicleNo: ds.vehicleNo, deliveryAddress: ds.deliveryAddress, costCenterId: ds.costCenterId,
    lrNo: keep?.lrNo ?? ds.lrNo, lrDate: keep?.lrDate ?? ds.lrDate, driverName: keep?.driverName ?? undefined, parcels: keep?.parcels ?? undefined, remark: keep?.remark ?? undefined,
    // the order the schedule was made from is the bill's Order No / Order Dt (old Sal_SuppPONo / Sal_SuppPODate), and the
    // party's collection person comes with the party (old GetPartyDetails)
    refNo: keep?.refNo ?? ds.refNo ?? undefined, refDate: keep?.refDate ?? ds.refDate ?? undefined,
    collectionPersonId: keep?.collectionPersonId ?? (await partyCollector(ctx, ds.partyId)) ?? undefined, distanceKm: keep?.distanceKm ?? undefined,
    extra: Object.fromEntries(Object.entries({ ...kx, scheduleNo: ds.number }).filter(([, v]) => typeof v === 'string' && v !== '').map(([k, v]) => [k, String(v).slice(0, 240)])),
    lines: lines.map((l) => {
      const g = l.itemId ? gstOf.get(l.itemId) ?? N(l.gstRate) : N(l.gstRate);
      const o = l.orderLineId ? ordAt.get(l.orderLineId) : undefined;
      return {
        itemId: l.itemId, brand: l.brand, lotNo: l.lotNo, grade: l.grade, unit: l.unit, pcs: N(l.pcs), cops: N(l.cops), qty: N(l.qty),
        // the schedule rate includes GST
        rate: r3((N(l.rate) * 100) / (100 + g)), gstRate: g, discPct: o ? N(o.discPct) : 0, freightPct: o ? N(o.freightPct) : 0,
        challanNo: ds.number, godownId: l.godownId, sourceLineId: l.id, purchaseRef: l.purchaseRef, purchaseInvNo: l.purchaseInvNo,
        extra: Object.fromEntries(Object.entries({ boxType: (l.extra as Row | null)?.boxType }).filter(([, v]) => v).map(([k, v]) => [k, String(v)]))
      };
    })
  };
  const { createDoc } = await import('./documents.js');
  const bill = (await createDoc(ctx, TYPES.SALE_BILL, body)) as { id: number; number: string };
  return { id: bill.id, number: bill.number };
}
