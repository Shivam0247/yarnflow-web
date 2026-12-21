/**
 * The old order Show Record list's bottom panel (FrmPendingPurOrder.GetDeliveryDetail):
 * "Delivery Details Agints Order No : X" — the dispatch schedules made against a sales order, or the purchase bills
 * made against a purchase order, one row each, in the old columns.
 */
import { sql } from 'drizzle-orm';
import { notFound } from '../lib/errors.js';
import type { Ctx } from './context.js';

const dmy = (d: unknown) => (d ? String(d instanceof Date ? d.toISOString() : d).slice(0, 10).split('-').reverse().join('-') : '');
const strip = (n: unknown) => String(n ?? '').replace(/\/\d{2}-\d{2}$/, '');

export async function deliveryDetails(ctx: Ctx, id: number) {
  const o = await ctx.db.execute<{ type: string; number: string }>(sql`select type, number from vouchers where id = ${id} and company_id = ${ctx.companyId}`);
  const num = o.rows[0]?.number ?? '';
  if (!o.rows[0]) throw notFound('Order not found');
  const type = o.rows[0].type;
  if (type === 'SALES_ORDER') {
    // Schedule No, Schedule Date, Sale Bill No, Party Name, Delivery Party, Purchase No, Pur Ch No, Total Cartton, Total Qty,
    // Book Name, Transpoter, Company Name, Lot No, Grade, Lr No, Act Challan No, Act Challan Dt
    const r = await ctx.db.execute<Record<string, unknown>>(sql`
      select d.id, d.number, d.date, coalesce(nullif(d.extra->>'saleBillNo', ''),
               (select string_agg(distinct sb.number, ', ') from voucher_lines sl join vouchers sb on sb.id = sl.voucher_id
                where sl.source_line_id in (select x.id from voucher_lines x where x.voucher_id = d.id) and sb.type = 'SALE_BILL' and sb.status <> 'CANCELLED')) as "saleBillNo",
             p.name as "partyName", dp.name as "deliveryParty", string_agg(distinct dl.purchase_ref, ', ') as "purchaseNo", string_agg(distinct dl.challan_no, ', ') as "purChNo",
             sum(dl.pcs) as boxes, sum(dl.qty) as qty, bk.name as "bookName", t.name as transporter, c.name as "companyName",
             string_agg(distinct dl.lot_no, ', ') as lot, string_agg(distinct dl.grade, ', ') as grade, d.lr_no as "lrNo",
             d.extra->>'actualChallanNo' as "actChallanNo", d.extra->>'actualChallanDate' as "actChallanDt"
      from vouchers d join voucher_lines dl on dl.voucher_id = d.id
      left join accounts p on p.id = d.party_id left join accounts dp on dp.id = d.delivery_party_id left join books bk on bk.id = d.book_id
      left join transporters t on t.id = d.transporter_id left join companies c on c.id = d.company_id
      -- a schedule names its order (old Dspt_OrderNo); one made here also points at the order line
      where d.type = 'DISPATCH_SCHEDULE' and d.status <> 'CANCELLED' and d.company_id = ${ctx.companyId}
        and d.id in (select x.id from vouchers x where x.company_id = ${ctx.companyId} and x.type = 'DISPATCH_SCHEDULE' and x.ref_no = ${num}
                     union select y.voucher_id from voucher_lines y where y.order_line_id in (select ol.id from voucher_lines ol where ol.voucher_id = ${id}))
      group by d.id, p.name, dp.name, bk.name, t.name, c.name order by d.date, d.id`);
    return {
      kind: 'schedule', title: 'Delivery Details Agints Order No : ' + strip(o.rows[0].number),
      rows: r.rows.map((x) => ({ id: Number(x.id), scheduleNo: strip(x.number), scheduleDate: dmy(x.date), saleBillNo: strip(x.saleBillNo), partyName: x.partyName ?? '', deliveryParty: x.deliveryParty ?? '',
        purchaseNo: x.purchaseNo ?? '', purChNo: x.purChNo ?? '', boxes: Number(x.boxes ?? 0), qty: Number(x.qty ?? 0), bookName: x.bookName ?? '', transporter: x.transporter ?? '', companyName: x.companyName ?? '',
        lot: x.lot ?? '', grade: x.grade ?? '', lrNo: x.lrNo ?? '', actChallanNo: x.actChallanNo ?? '', actChallanDt: x.actChallanDt ?? '' }))
    };
  }
  // purchase order (old GetPurchaseDetail): "Purchase Details Agints Order No : X", one row per purchase line —
  // Invoice No, Invoice Date, Party Name, Challan No, Challan Date, Total Cartton, Total Qty, Book Name, Company Name, Lot No,
  // Box Type, Grade Name, Item Name, Rate, Ord.Rate
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select b.id, b.ref_no as "invNo", coalesce(b.ref_date, b.date) as "invDate", p.name as "partyName", bl.challan_no as "chNo", bl.challan_date as "chDate",
           bl.pcs as boxes, coalesce(bl.weight, bl.qty) as qty, bk.name as "bookName", c.name as "companyName", bl.lot_no as lot,
           coalesce(bl.extra->>'boxType', bl.remark2) as "boxType", bl.grade, i.name as "itemName", bl.rate, coalesce(nullif(bl.extra->>'orderRate', '')::numeric, ol.rate) as "ordRate"
    from voucher_lines bl join vouchers b on b.id = bl.voucher_id join voucher_lines ol on ol.id = bl.order_line_id
    left join accounts p on p.id = b.party_id left join books bk on bk.id = b.book_id left join companies c on c.id = b.company_id left join items i on i.id = bl.item_id
    where ol.voucher_id = ${id} and b.type in ('PURCHASE_BILL', 'PURCHASE_RETURN') and b.status <> 'CANCELLED'
    order by b.date, b.id, bl.line_no`);
  return {
    kind: 'purchase', title: 'Purchase Details Agints Order No : ' + strip(o.rows[0].number),
    rows: r.rows.map((x) => ({ id: Number(x.id), invNo: x.invNo ?? '', invDate: dmy(x.invDate), partyName: x.partyName ?? '', chNo: x.chNo ?? '', chDate: dmy(x.chDate), boxes: Number(x.boxes ?? 0), qty: Number(x.qty ?? 0),
      bookName: x.bookName ?? '', companyName: x.companyName ?? '', lot: x.lot ?? '', boxType: x.boxType ?? '', grade: x.grade ?? '', itemName: x.itemName ?? '', rate: Number(x.rate ?? 0), ordRate: Number(x.ordRate ?? 0) }))
  };
}

/** the old Purchase Stock List's bottom panel: the dispatch schedules that took stock from one purchase line
 *  (old GetDeliveryDetail with Dispt_PurCode / Dspt_LotNo) */
export async function purchaseLineDeliveries(ctx: Ctx, lineId: number) {
  const pl = await ctx.db.execute<{ pc: string | null; ch: string; item: number; number: string; lot: string | null }>(sql`
    select v.legacy_code as pc, btrim(coalesce(l.challan_no, '')) as ch, l.item_id as item, v.number, l.lot_no as lot from voucher_lines l join vouchers v on v.id = l.voucher_id
    where l.id = ${lineId} and v.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})`);
  const p = pl.rows[0];
  if (!p) throw notFound('Purchase not found');
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select d.id, d.number, d.date, coalesce(nullif(d.extra->>'saleBillNo', ''),
             (select string_agg(distinct sb.number, ', ') from voucher_lines sl join vouchers sb on sb.id = sl.voucher_id
              where sl.source_line_id = dl.id and sb.type = 'SALE_BILL' and sb.status <> 'CANCELLED')) as "saleBillNo",
           pp.name as "partyName", dp.name as "deliveryParty", dl.purchase_ref as "purchaseNo", dl.challan_no as "purChNo", dl.pcs as boxes, dl.qty, bk.name as "bookName",
           t.name as transporter, c.name as "companyName", dl.lot_no as lot, dl.grade, d.lr_no as "lrNo", d.extra->>'actualChallanNo' as "actChallanNo", d.extra->>'actualChallanDate' as "actChallanDt"
    from voucher_lines dl join vouchers d on d.id = dl.voucher_id
    left join accounts pp on pp.id = d.party_id left join accounts dp on dp.id = d.delivery_party_id left join books bk on bk.id = d.book_id
    left join transporters t on t.id = d.transporter_id left join companies c on c.id = d.company_id
    where d.type = 'DISPATCH_SCHEDULE' and d.status <> 'CANCELLED'
      and dl.id in (select x.id from voucher_lines x where x.stock_line_id = ${lineId}
                    union select y.id from voucher_lines y where ${p.pc ?? '-'} <> '-' and y.extra ? 'purCode' and y.extra->>'purCode' = ${p.pc ?? '-'}
                      and btrim(coalesce(y.extra->>'purChNo', '')) = ${p.ch} and y.item_id = ${p.item})
    order by d.date, d.id`);
  return {
    title: 'Delivery Details Agints Purchase No : ' + strip(p.number),
    rows: r.rows.map((x) => ({ id: Number(x.id), scheduleNo: strip(x.number), scheduleDate: dmy(x.date), saleBillNo: strip(x.saleBillNo), partyName: x.partyName ?? '', deliveryParty: x.deliveryParty ?? '',
      purchaseNo: x.purchaseNo ?? '', purChNo: x.purChNo ?? '', boxes: Number(x.boxes ?? 0), qty: Number(x.qty ?? 0), bookName: x.bookName ?? '', transporter: x.transporter ?? '', companyName: x.companyName ?? '',
      lot: x.lot ?? '', grade: x.grade ?? '', lrNo: x.lrNo ?? '', actChallanNo: x.actChallanNo ?? '', actChallanDt: x.actChallanDt ?? '' }))
  };
}

/**
 * The old order Show Record list's top "Address" panel (FrmPendingPurOrder.GetPartyAddressDetails and the
 * FocusedRowChanged grade lines). Left, the clicked party's details in the old three lines:
 *   <office address>  Mo: <mobile>  Contact Person : <contact>  Email : <email>
 *   Party Group : <party group>  Gst No : <gstin>
 *   Group : <account group>  Collection Person : <collection person> Sales Person : <the order's sales person>
 * Right, "Grade Detail": the order's grade-wise rates (old QuotationSubSMst), one "Grade : X Rate : Y" line each.
 */
export async function orderPartyInfo(ctx: Ctx, id: number, partyId?: number) {
  const o = (await ctx.db.execute<{ type: string; party_id: number | null; sp: string | null }>(sql`
    select v.type, v.party_id, sp.name as sp from vouchers v left join persons sp on sp.id = v.sales_person_id
    where v.id = ${id} and v.company_id = ${ctx.companyId} and v.type in ('SALES_ORDER', 'PURCHASE_ORDER')`)).rows[0];
  if (!o) throw notFound('Order not found');
  const pid = partyId || o.party_id;
  const s = (x: unknown) => String(x ?? '');
  let address: string[] = [];
  if (pid) {
    const p = (await ctx.db.execute<Record<string, unknown>>(sql`
      select p.address1, p.mobile, p.contact_person, p.email, p.gstin, pg.name as pgroup, g.name as grp, cp.name as coll
      from accounts p left join persons pg on pg.id = p.party_group_id left join account_groups g on g.id = p.group_id
      left join persons cp on cp.id = p.collection_person_id
      where p.id = ${pid} and p.company_id = ${ctx.companyId}`)).rows[0];
    if (p) address = [
      s(p.address1) + '  Mo: ' + s(p.mobile) + '  Contact Person : ' + s(p.contact_person) + '  Email : ' + s(p.email),
      'Party Group : ' + s(p.pgroup) + '  Gst No : ' + s(p.gstin),
      'Group : ' + s(p.grp) + '  Collection Person : ' + s(p.coll) + ' Sales Person : ' + s(o.sp)
    ];
  }
  // every grade-wise rate of the order's lines, in line order; the grade code is the old one (or G<id> for a new grade)
  const rb = (await ctx.db.execute<{ grade: string | null; rate: string | null }>(sql`
    select x->>'SalSS_Grade' as grade, x->>'SalSS_Rate' as rate
    from voucher_lines l cross join lateral jsonb_array_elements(case when jsonb_typeof(l.extra->'rateBreakup') = 'array' then l.extra->'rateBreakup' else '[]'::jsonb end) with ordinality as e(x, n)
    where l.voucher_id = ${id} order by l.line_no, l.id, e.n`)).rows;
  let grades: string[] = [];
  if (rb.length) {
    const mv = (await ctx.db.execute<{ code: string; name: string }>(sql`
      select coalesce(legacy_code, 'G' || id) as code, trim(name) as name from master_values where company_id = ${ctx.companyId} and kind = 'GRADE'`)).rows;
    const nm = new Map(mv.map((r) => [r.code, r.name]));
    grades = rb.map((r) => 'Grade : ' + (r.grade ? nm.get(r.grade) ?? '' : '') + ' Rate : ' + String(Number(r.rate) || 0));
  }
  return { address, grades };
}
