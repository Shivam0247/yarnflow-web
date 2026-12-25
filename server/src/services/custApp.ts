/**
 * Customer app screens beyond the basics in portal.ts (designs: Home, My saudas, Track sauda, Dr / Cr notes,
 * Outstanding, Pay, Sale bill, Profile, Confirm sauda's ship-to). Everything is read for the signed-in party only.
 */
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '../db/index.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { lustreWords } from './catalog.js';
import * as portal from './portal.js';
import type { PortalAccount } from './portal.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ sauda status, as the designs word it */
export type Tone = 'orange' | 'blue' | 'green' | 'red' | 'gray';
export function saudaStatus(status: string, offer: boolean, scheduled: boolean, dispatched: number, counter = false): { label: string; tone: Tone } {
  if (status === 'PENDING_APPROVAL' && counter) return { label: 'New rate from sales', tone: 'orange' };
  if (status === 'PENDING_APPROVAL') return offer ? { label: 'Rate offered', tone: 'orange' } : { label: 'Waiting approval', tone: 'orange' };
  if (status === 'REJECTED') return { label: 'Not approved', tone: 'red' };
  if (status === 'CANCELLED') return { label: 'Cancelled', tone: 'gray' };
  if (status === 'COMPLETED' || status === 'CLOSED') return { label: 'Delivered', tone: 'green' };
  if (status === 'PARTIAL' || dispatched > 0) return { label: 'Part dispatched', tone: 'blue' };
  if (scheduled) return { label: 'Packed', tone: 'blue' };
  return { label: 'Confirmed', tone: 'green' };
}

/**
 * the sale bills made from an order's lines. Every line made from an order, directly or through a dispatch schedule,
 * carries the order line (order_line_id) — the old software's bills too — so this is the ERP's own link (and indexed)
 */
const billsOfOrder = (ids: number[]) => sql`
  select ol.voucher_id as "orderId", sv.id, sv.number, sv.date::text as date, sv.created_at as "createdAt", sv.net_amount as amount, sv.total_pcs as boxes,
    sum(sl.qty) as qty, sv.ewb_no as "ewbNo", sv.ewb_valid_till as "ewbValidTill", sv.lr_no as "lrNo", sv.lr_date::text as "lrDate", sv.vehicle_no as "vehicleNo",
    sv.driver_name as "driverName", sv.extra->>'driverMobile' as "driverMobile", sv.extra->>'deliveredAt' as "deliveredAt", t.name as transporter
  from voucher_lines ol
  join voucher_lines sl on sl.order_line_id = ol.id
  join vouchers sv on sv.id = sl.voucher_id and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED'
  left join transporters t on t.id = sv.transporter_id
  where ol.voucher_id in ${sql.raw('(' + (ids.length ? ids.join(',') : '0') + ')')}
  group by ol.voucher_id, sv.id, t.name`;

/**
 * Which of these orders have a dispatch schedule made for them: one made here points at the order line; the old
 * software's names the order (orderCode). Asked for a page of orders at once (each an index lookup), never per row
 * inside the orders' query, where Postgres would read every dispatch schedule.
 */
export async function scheduledOrders(db: Tx, ids: number[]) {
  if (!ids.length) return new Set<number>();
  const list = sql.raw('(' + ids.join(',') + ')');
  const out = new Set<number>();
  for (const r of (await db.execute<Row>(sql`select distinct ol.voucher_id as id from voucher_lines ol join voucher_lines dl on dl.order_line_id = ol.id join vouchers dv on dv.id = dl.voucher_id
      where ol.voucher_id in ${list} and dv.type = 'DISPATCH_SCHEDULE' and dv.status <> 'CANCELLED'`)).rows) out.add(Number(r.id));
  // the old software's: the orders' codes first, then the schedule lines naming them (an index lookup per code)
  const legacy = (await db.execute<Row>(sql`select id, legacy_code as code, company_id as co from vouchers where id in ${list} and legacy_code is not null`)).rows.filter((r) => !out.has(Number(r.id)));
  if (legacy.length) {
    // one index lookup per order (LATERAL … LIMIT 1): a join over all the codes at once makes Postgres read every line
    const pairs = sql.join(legacy.map((r) => sql`(${Number(r.id)}::int, ${S(r.code)}::text, ${Number(r.co)}::int)`), sql`, `);
    const hits = (await db.execute<Row>(sql`select c.id from (values ${pairs}) c(id, code, co)
      cross join lateral (select 1 from voucher_lines dl join vouchers dv on dv.id = dl.voucher_id
        where dl.extra ? 'orderCode' and dl.extra->>'orderCode' = c.code and dv.company_id = c.co and dv.type = 'DISPATCH_SCHEDULE' and dv.status <> 'CANCELLED' limit 1) x`)).rows;
    for (const h of hits) out.add(Number(h.id));
  }
  return out;
}

const ACTIVE = ['PENDING_APPROVAL', 'OPEN', 'PARTIAL'];
const DELIVERED = ['COMPLETED'];
const inList = (xs: string[]) => sql.raw('(' + xs.map((x) => `'${x}'`).join(',') + ')');

/** My saudas: Active (waiting, open, part dispatched) / Delivered / All, newest first; counts over every sauda of the firm */
export async function saudas(db: Tx, acc: PortalAccount, q: { filter?: string; limit?: string; id?: number }) {
  return saudasOf(db, [acc], q);
}

/**
 * Every firm of the signed-in number together (the party group): its saudas newest first, each with its firm, and the
 * counts; `firm` narrows to one of them.
 */
export async function groupSaudas(db: Tx, accs: PortalAccount[], q: { filter?: string; limit?: string; firm?: string }) {
  const one = Number(q.firm) || 0;
  return saudasOf(db, one ? accs.filter((a) => a.id === one) : accs, q);
}

async function saudasOf(db: Tx, accs: PortalAccount[], q: { filter?: string; limit?: string; id?: number }) {
  if (!accs.length) return { counts: { active: 0, delivered: 0, all: 0 }, rows: [] };
  const ids = sql.raw('(' + accs.map((a) => a.id).join(',') + ')');
  const firmOf = new Map(accs.map((a) => [a.id, a.name]));
  const f = S(q.filter || 'active');
  const which = q.id ? sql`and v.id = ${q.id}` : f === 'delivered' ? sql`and v.status in ${inList(DELIVERED)}` : f === 'all' ? sql`` : sql`and v.status in ${inList(ACTIVE)}`;
  const [rows, cnt] = await Promise.all([
    db.execute<Row>(sql`
      select v.id, v.number, v.date::text as date, v.created_at as "createdAt", v.status, v.net_amount as amount, v.total_qty as qty, v.remark, v.extra->>'counterRate' as "counterRate",
        exists(select 1 from voucher_lines l where l.voucher_id = v.id and l.extra->>'appOffer' = '1') as offer,
        (select reason from approval_logs where voucher_id = v.id and action in ('REJECTED','CANCELLED') order by id desc limit 1) as reason
      , v.party_id as "partyId" from vouchers v where v.party_id in ${ids} and v.type = 'SALES_ORDER' ${which}
      order by v.date desc, v.id desc limit ${Math.min(Number(q.limit) || 100, 300)}`).then((r) => r.rows),
    db.execute<Row>(sql`select count(*) filter (where status in ${inList(ACTIVE)})::int as active, count(*) filter (where status in ${inList(DELIVERED)})::int as delivered, count(*)::int as "all"
      from vouchers where party_id in ${ids} and type = 'SALES_ORDER'`).then((r) => r.rows[0])
  ]);
  const vids = rows.map((r) => Number(r.id));
  const lines = vids.length ? (await db.execute<Row>(sql`
    select l.voucher_id as vid, l.item_id as "itemId", coalesce(lb.id, i.brand_id) as "brandId", coalesce(i.name, l.description) as item, b.name as company, l.brand, l.grade, l.lot_no as lot, l.qty, l.rate, l.extra->>'appListRate' as "listRate"
    from voucher_lines l left join items i on i.id = l.item_id left join brands b on b.id = i.brand_id
      left join brands lb on lb.company_id = i.company_id and upper(btrim(lb.name)) = upper(btrim(l.brand))
    where l.voucher_id in ${sql.raw('(' + vids.join(',') + ')')} order by l.line_no`)).rows : [];
  const bills = vids.length ? (await db.execute<Row>(billsOfOrder(vids))).rows : [];
  const sched = await scheduledOrders(db, rows.map((r) => Number(r.id)));
  const list = rows.map((r) => {
    const id = Number(r.id);
    const ls = lines.filter((l) => Number(l.vid) === id);
    const bs = bills.filter((b) => Number(b.orderId) === id);
    const sent = r2(bs.reduce((s, b) => s + N(b.qty), 0));
    const counter = r.status === 'PENDING_APPROVAL' && r.counterRate ? N(r.counterRate) : null;
    const st = saudaStatus(S(r.status), !!r.offer, sched.has(id), sent, counter !== null);
    const first = ls[0];
    return {
      id, number: S(r.number), date: S(r.date), createdAt: r.createdAt, status: S(r.status), ...st,
      firmId: Number(r.partyId), firm: firmOf.get(Number(r.partyId)) ?? '',
      amount: N(r.amount), qty: N(r.qty), dispatched: sent, progress: N(r.qty) ? Math.min(1, sent / N(r.qty)) : 0,
      lines: ls.map((l) => ({ itemId: l.itemId ? Number(l.itemId) : null, brandId: l.brandId ? Number(l.brandId) : null, company: S(l.brand || l.company), item: S(l.item), grade: (l.grade as string) || null, lot: (l.lot as string) || null, qty: N(l.qty), rate: N(l.rate), listRate: N(l.listRate) || null })),
      offerNote: first && N(first.listRate) && N(first.rate) < N(first.listRate) ? { rate: N(first.rate), list: N(first.listRate) } : null,
      counter: counter !== null ? { rate: counter, value: r2(N(r.amount) * (counter / (N(first?.rate) || counter))) } : null,
      reason: (r.reason as string) ?? null, remark: S(r.remark).replace(/^(Customer|Sales) app:?\s*/, '') || null,
      lastBill: bs.length ? { number: S(bs.at(-1)!.number), date: S(bs.at(-1)!.date) } : null
    };
  });
  return { counts: { active: N(cnt?.active), delivered: N(cnt?.delivered), all: N(cnt?.all) }, rows: list };
}

/** Track sauda: quantities, and each dispatch with its bill, e-way bill, transporter, LR and vehicle */
export async function track(db: Tx, acc: PortalAccount, id: number) {
  // the sauda itself (however old), not a search through the latest ones
  const s = (await saudas(db, acc, { id })).rows[0];
  if (!s) throw notFound('Sauda');
  const bills = (await db.execute<Row>(billsOfOrder([id]))).rows.sort((a, b) => S(b.date).localeCompare(S(a.date)) || Number(b.id) - Number(a.id));
  const appr = (await db.execute<Row>(sql`select action, at from approval_logs where voucher_id = ${id} order by id`)).rows;
  const approvedAt = appr.find((a) => a.action === 'APPROVED')?.at ?? null;
  const now = Date.now();
  // a sauda completed / closed is delivered: its bills were (the old software's carry no delivered mark), and what it
  // was closed short by is no longer coming
  const closed = s.status === 'COMPLETED' || s.status === 'CLOSED';
  const dispatches = bills.map((b, i) => {
    const valid = b.ewbValidTill ? Date.parse(S(b.ewbValidTill)) : 0;
    const status = b.deliveredAt || closed ? { label: 'Delivered', tone: 'green' as Tone } : valid > now ? { label: 'In transit', tone: 'blue' as Tone } : { label: 'Dispatched', tone: 'gray' as Tone };
    return {
      no: bills.length - i, billId: Number(b.id), billNo: S(b.number), date: S(b.date), createdAt: b.createdAt, amount: N(b.amount), boxes: N(b.boxes), qty: r2(N(b.qty)),
      ewbNo: (b.ewbNo as string) || null, ewbValidTill: b.ewbValidTill ?? null, transporter: (b.transporter as string) || null, lrNo: (b.lrNo as string) || null,
      vehicleNo: (b.vehicleNo as string) || null, driverName: (b.driverName as string) || null, driverMobile: (b.driverMobile as string) || null, ...status
    };
  });
  const delivered = r2(dispatches.filter((d) => d.label === 'Delivered').reduce((t, d) => t + d.qty, 0));
  const inTransit = r2(dispatches.filter((d) => d.label !== 'Delivered').reduce((t, d) => t + d.qty, 0));
  const billed = r2(dispatches.reduce((t, d) => t + d.amount, 0));
  // who it is billed to, where it goes, the broker and the credit days asked
  const h = (await db.execute<Row>(sql`select p.name as "billName", p.gstin as "billGstin", concat_ws(', ', nullif(p.address1, ''), nullif(p.address2, ''), nullif(p.area, ''), nullif(p.city, '')) as "billAddress",
      d.name as "shipName", concat_ws(', ', nullif(d.address1, ''), nullif(d.address2, ''), nullif(d.area, ''), nullif(d.city, '')) as "shipAddress", nullif(v.delivery_address, '') as "shipText",
      coalesce(bv.name, bp.name) as broker, v.credit_days as "creditDays", v.due_date::text as "dueDate"
    from vouchers v join accounts p on p.id = v.party_id left join accounts d on d.id = v.delivery_party_id
      left join persons bv on bv.id = v.broker_id left join persons bp on bp.id = p.broker_id
    where v.id = ${id}`)).rows[0] ?? {};
  const billTo = { name: S(h.billName), gstin: (h.billGstin as string) || null, address: (h.billAddress as string) || null };
  const deliverTo = h.shipName ? { name: S(h.shipName), address: (h.shipAddress as string) || null, same: false }
    : { name: S(h.billName), address: (h.shipText as string) || (h.billAddress as string) || null, same: true };
  return { ...s, approvedAt, delivered, inTransit, pending: closed ? 0 : r2(Math.max(0, s.qty - s.dispatched)), billed, dispatches,
    billTo, deliverTo, broker: (h.broker as string) || null, creditDays: h.creditDays === null || h.creditDays === undefined ? null : N(h.creditDays), dueDate: (h.dueDate as string) || null };
}

/** Dr / Cr notes of the party, with the bill each is against */
export async function notes(db: Tx, acc: PortalAccount) {
  const rows = (await db.execute<Row>(sql`
    select v.id, v.type, v.number, v.date::text as date,
      -- a note's value: its net amount; an old one kept it as the amount (its party's posting when neither), as the ERP reads it
      abs(coalesce(nullif(v.net_amount, 0), nullif(v.amount, 0), (select sum(e.debit - e.credit) from ledger_entries e where e.voucher_id = v.id and e.account_id = v.party_id), 0)) as amount,
      coalesce(nullif(v.reason, ''), nullif(v.narration, ''), nullif(v.remark, '')) as reason,
      v.ref_no as "refNo", (select string_agg(distinct coalesce(i.name, l.description) || coalesce(' · lot ' || nullif(l.lot_no, ''), ''), ', ') from voucher_lines l left join items i on i.id = l.item_id where l.voucher_id = v.id) as detail,
      v.fy_id as "fyId", f.label as fy
    from vouchers v left join financial_years f on f.id = v.fy_id
    where v.party_id = ${acc.id} and v.type in ('CREDIT_NOTE','DEBIT_NOTE') and v.status <> 'CANCELLED'
    order by v.date desc, v.id desc limit 200`)).rows;
  const list = rows.map((r) => ({ id: Number(r.id), kind: r.type === 'CREDIT_NOTE' ? 'credit' : 'debit', number: S(r.number), date: S(r.date), amount: N(r.amount),
    reason: (r.reason as string) || (r.type === 'CREDIT_NOTE' ? 'Credit note' : 'Debit note'), detail: (r.detail as string) || null, against: (r.refNo as string) || null, fy: (r.fy as string) || null }));
  const sum = (k: string) => r2(list.filter((n) => n.kind === k).reduce((s, n) => s + n.amount, 0));
  return { credit: { total: sum('credit'), count: list.filter((n) => n.kind === 'credit').length }, debit: { total: sum('debit'), count: list.filter((n) => n.kind === 'debit').length }, rows: list };
}

/** the terms printed on the sale bill (web/src/print/PrintPage.tsx), unless the company master has its own (extra.invoiceTerms, one per line) */
const BILL_TERMS = [
  'All transactions are subject to SURAT Jurisdiction.',
  'Any dispute arising out of this transaction shall be referred to "United Gujarat Yarn Dealers Association" for arbitration under their rules and regulation. The decision given thereon shall be binding upon buyer and seller & the Courts of Surat shall have sole jurisdiction over the said arbitration proceedings.',
  'Goods once sold can not be taken back.',
  'Cheque return charges Rs 250.00.',
  'Any complaints regarding goods should be made within 2 days from the receipt.',
  'Interest @ 24% per annum will be charged for delayed payment.',
  'Payment should be made bill to bill by A/c payee cheque / draft only.',
  'We are not responsible for any loss or damage during transit.'
];

/** a sale bill in full (the tax invoice) */
export async function invoice(db: Tx, acc: PortalAccount, id: number) {
  const v = (await db.execute<Row>(sql`
    select v.id, v.number, v.date::text as date, v.due_date::text as "dueDate", v.place_of_supply as pos, v.inter_state as "interState", v.irn, v.ack_no as "ackNo", v.ack_date as "ackDate",
      v.ewb_no as "ewbNo", v.ewb_date as "ewbDate", v.lr_no as "lrNo", v.lr_date::text as "lrDate", v.vehicle_no as "vehicleNo", v.total_pcs as boxes, v.total_qty as qty,
      v.taxable_amount as taxable, v.cgst_amount as cgst, v.sgst_amount as sgst, v.igst_amount as igst, v.tcs_amount as tcs, v.freight_amount as freight, v.round_off as "roundOff",
      v.net_amount as total, v.credit_days as "creditDays", v.party_id as "partyId", v.company_id as "companyId", v.delivery_address as "deliveryAddress",
      c.name as "coName", c.legal_name as "coLegal", c.gstin as "coGstin", c.address1 as "coAddr1", c.address2 as "coAddr2", c.city as "coCity", c.state as "coState", c.pincode as "coPin",
      c.bank_name as "coBank", c.bank_account_no as "coAccount", c.ifsc as "coIfsc",
      a.name as "partyName", a.gstin as "partyGstin", a.address1 as "pAddr1", a.address2 as "pAddr2", a.city as "pCity", a.state as "pState", a.pincode as "pPin",
      d.name as "dName", d.address1 as "dAddr1", d.address2 as "dAddr2", d.city as "dCity", d.pincode as "dPin", d.contact_person as "dContact", d.mobile as "dMobile",
      a.contact_person as "pContact", a.mobile as "pMobile", a.state_code as "pStateCode", c.state_code as "coStateCode", c.extra->>'invoiceTerms' as terms,
      t.name as transporter, coalesce(nullif(t.transporter_id, ''), t.gstin) as "transporterId", v.ewb_valid_till as "ewbValidTill", v.ref_no as "refNo", br.name as broker
    from vouchers v join companies c on c.id = v.company_id join accounts a on a.id = v.party_id left join accounts d on d.id = v.delivery_party_id
      left join transporters t on t.id = v.transporter_id left join persons br on br.id = v.broker_id
    where v.id = ${id} and v.type = 'SALE_BILL'`)).rows[0];
  if (!v || Number(v.partyId) !== acc.id) throw notFound('Bill');
  const lines = (await db.execute<Row>(sql`select coalesce(i.name, l.description) as item, b.name as company, l.brand, l.grade, l.lot_no as lot, l.hsn, l.pcs as boxes, l.cops as cones,
    l.qty, l.weight, l.rate, l.taxable_amount as taxable, l.gst_rate as "gstRate", i.lustre, i.extra->>'shade' as shade, l.order_line_id as "orderLineId"
    from voucher_lines l left join items i on i.id = l.item_id left join brands b on b.id = i.brand_id
    where l.voucher_id = ${id} order by l.line_no`)).rows;
  // the sauda this bill dispatches, and which part of it this bill is
  const oLine = lines.find((l) => l.orderLineId)?.orderLineId;
  let sauda: { id: number; number: string; part: number; parts: number } | null = null;
  if (oLine) {
    const o = (await db.execute<Row>(sql`select v.id, v.number, v.total_qty as qty from voucher_lines l join vouchers v on v.id = l.voucher_id where l.id = ${Number(oLine)}`)).rows[0];
    if (o) {
      const bl = (await db.execute<Row>(sql`select sv.id, sum(sl.qty) as qty from vouchers sv join voucher_lines sl on sl.voucher_id = sv.id
        join voucher_lines ol on ol.id = sl.order_line_id where ol.voucher_id = ${Number(o.id)} and sv.type = 'SALE_BILL' and sv.status <> 'CANCELLED'
        group by sv.id, sv.date order by sv.date, sv.id`)).rows;
      const sent = bl.reduce((t, b) => t + N(b.qty), 0);
      sauda = { id: Number(o.id), number: S(o.number), part: bl.findIndex((b) => Number(b.id) === id) + 1, parts: bl.length + (N(o.qty) - sent > 0.5 ? 1 : 0) };
    }
  }
  const os = await portal.outstanding(db, acc);
  const pend = os.bills.find((b) => Number(b.id) === id);
  const addr = (...p: unknown[]) => p.map(S).filter(Boolean).join(', ');
  return {
    id, number: S(v.number), date: S(v.date), dueDate: (v.dueDate as string) || null, creditDays: N(v.creditDays), irn: (v.irn as string) || null, ackNo: (v.ackNo as string) || null,
    ewbNo: (v.ewbNo as string) || null, lrNo: (v.lrNo as string) || null, lrDate: (v.lrDate as string) || null, vehicleNo: (v.vehicleNo as string) || null, transporter: (v.transporter as string) || null,
    seller: { name: S(v.coLegal || v.coName), gstin: (v.coGstin as string) || null, address: addr(v.coAddr1, v.coAddr2, v.coCity, v.coState, v.coPin) },
    buyer: { name: S(v.partyName), gstin: (v.partyGstin as string) || null, address: addr(v.pAddr1, v.pAddr2, v.pCity, v.pState, v.pPin) },
    shipTo: v.dName ? { name: S(v.dName), address: addr(v.dAddr1, v.dAddr2, v.dCity, v.dPin), contact: (v.dContact as string) || null, mobile: (v.dMobile as string) || null }
      : { name: S(v.partyName), address: S(v.deliveryAddress) || addr(v.pAddr1, v.pAddr2, v.pCity, v.pPin), contact: (v.pContact as string) || null, mobile: (v.pMobile as string) || null },
    sellerState: { name: S(v.coState) || null, code: S(v.coStateCode) || null }, buyerState: { name: S(v.pState) || null, code: S(v.pStateCode) || null },
    ackDate: v.ackDate ?? null, ewbValidTill: v.ewbValidTill ?? null, transporterId: (v.transporterId as string) || null, broker: (v.broker as string) || null, partyPo: (v.refNo as string) || null,
    sauda, terms: S(v.terms) ? S(v.terms).split(/\r?\n/).map((t) => t.trim()).filter(Boolean) : BILL_TERMS,
    placeOfSupply: (v.pos as string) || null, interState: !!v.interState,
    lines: lines.map((l) => ({ item: S(l.item), company: S(l.brand || l.company), grade: (l.grade as string) || null, lot: (l.lot as string) || null, hsn: (l.hsn as string) || null,
      lustre: l.lustre ? lustreWords(l.lustre) : null, shade: (l.shade as string) || null,
      boxes: N(l.boxes), cones: N(l.cones), qty: N(l.qty), gross: N(l.weight) > N(l.qty) ? N(l.weight) : null, rate: N(l.rate), taxable: N(l.taxable), gstRate: N(l.gstRate) })),
    boxes: N(v.boxes), qty: N(v.qty), taxable: N(v.taxable), cgst: N(v.cgst), sgst: N(v.sgst), igst: N(v.igst), tcs: N(v.tcs), freight: N(v.freight), roundOff: N(v.roundOff), total: N(v.total),
    bank: { name: (v.coBank as string) || null, account: (v.coAccount as string) || null, ifsc: (v.coIfsc as string) || null },
    pending: pend ? N(pend.pending) : 0, paid: !pend
  };
}

/* ------------------------------------------------------------------ profile, addresses, preferences */
async function prefsOf(db: Tx, acc: PortalAccount, mobile: string) {
  const r = (await db.execute<Row>(sql`select prefs from portal_prefs where account_id = ${acc.id} and mobile = ${mobile}`)).rows[0];
  return { alerts: true, language: 'English', savedYarns: [] as { itemId: number; brandId?: number | null; grade: string | null }[], ...((r?.prefs as Row) ?? {}) } as { alerts: boolean; language: string; savedYarns: { itemId: number; brandId?: number | null; grade: string | null }[] };
}
export async function savePrefs(db: Tx, acc: PortalAccount, mobile: string, raw: unknown) {
  const b = z.object({ alerts: z.boolean().optional(), language: z.enum(['English', 'ગુજરાતી', 'हिन्दी']).optional(),
    savedYarns: z.array(z.object({ itemId: z.number().int().positive(), brandId: z.number().int().positive().nullable().optional(), grade: z.string().max(40).nullable() })).max(100).optional() }).parse(raw);
  const cur = await prefsOf(db, acc, mobile);
  const next = { ...cur, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
  await db.execute(sql`insert into portal_prefs (account_id, mobile, prefs) values (${acc.id}, ${mobile}, ${JSON.stringify(next)}::jsonb)
    on conflict (account_id, mobile) do update set prefs = excluded.prefs, updated_at = now()`);
  return next;
}

/**
 * Where a sauda can be delivered: the firm's own address, the other firms of its party group (one owner), and the
 * delivery parties any of those firms has used on its orders and bills. Each carries the account id to send as
 * shipToId (the billing firm's own address: none, it is the default).
 */
export async function addresses(db: Tx, acc: PortalAccount) {
  const firms = await groupFirms(db, acc);
  const line = (r: Row) => [r.address1, r.address2, r.area, r.city].map(S).filter(Boolean).join(', ');
  const rows = (await db.execute<Row>(sql`select id, name, gstin, address1, address2, area, city, pincode from accounts where id in ${sql.raw('(' + firms.join(',') + ')')}`)).rows;
  const others = (await db.execute<Row>(sql`select distinct d.id, d.name, d.address1, d.address2, d.area, d.city, d.pincode from vouchers v join accounts d on d.id = v.delivery_party_id
    where v.party_id in ${sql.raw('(' + firms.join(',') + ')')} and v.delivery_party_id is not null and v.delivery_party_id not in ${sql.raw('(' + firms.join(',') + ')')}
      and v.type in ('SALES_ORDER','SALE_BILL') order by d.name limit 40`)).rows;
  const own = rows.find((r) => Number(r.id) === acc.id);
  return [
    { id: null as number | null, accountId: acc.id, name: S(own?.name), address: line(own ?? {}) || S(own?.city) || 'Registered address', own: true, firm: true },
    ...rows.filter((r) => Number(r.id) !== acc.id).sort((x, y) => S(x.name).localeCompare(S(y.name)))
      .map((r) => ({ id: Number(r.id), accountId: Number(r.id), name: S(r.name), address: line(r) || S(r.city), own: false, firm: true })),
    ...others.map((r) => ({ id: Number(r.id), accountId: null as number | null, name: S(r.name), address: line(r), own: false, firm: false }))
  ];
}

/** the firms of the party group a firm belongs to (one owner), itself first; a firm with no group: itself */
export async function groupFirms(db: Tx, acc: PortalAccount) {
  if (!acc.groupId) return [acc.id];
  const r = (await db.execute<Row>(sql`select a.id from accounts a join persons g on g.id = a.party_group_id and is_app_group(g)
    where a.party_group_id = ${acc.groupId} and a.kind = 'CUSTOMER' and a.status <> 'INACTIVE' order by a.name`)).rows.map((x) => Number(x.id));
  return [acc.id, ...r.filter((id) => id !== acc.id)];
}

export async function profile(db: Tx, acc: PortalAccount, mobile: string) {
  const a = (await db.execute<Row>(sql`select a.code, a.name, a.contact_person as "contactPerson", a.mobile, a.gstin, a.pan, a.city, a.area, a.credit_limit as "creditLimit", a.credit_days as "creditDays",
      br.name as broker, g.name as "groupName", pg.name as "partyGroup", sp.name as "salesPerson", sp.phone as "salesPhone", k.status as "kycStatus",
      (select count(*)::int from portal_files f where f.account_id = a.id or f.kyc_id in (select id from portal_kyc where account_id = a.id)) as files
    from accounts a left join persons br on br.id = a.broker_id left join account_groups g on g.id = a.group_id left join persons pg on pg.id = a.party_group_id
      left join persons sp on sp.id = a.sales_person_id
      left join lateral (select status from portal_kyc where account_id = a.id order by id desc limit 1) k on true
    where a.id = ${acc.id}`)).rows[0];
  if (!a) throw notFound('Party');
  const prefs = await prefsOf(db, acc, mobile);
  const addrs = await addresses(db, acc);
  const co = (await db.execute<Row>(sql`select name, phone, email, extra->>'whatsapp' as whatsapp from companies where id = ${acc.mcId}`)).rows[0];
  const parent = (await db.execute<Row>(sql`select p.name from accounts a join account_groups g on g.id = a.group_id join account_groups p on p.id = g.parent_id where a.id = ${acc.id}`)).rows[0];
  return {
    office: { name: S(co?.name), phone: (co?.phone as string) || null, email: (co?.email as string) || null, whatsapp: (co?.whatsapp as string) || (co?.phone as string) || null },
    groupPath: [parent?.name, a.groupName].filter(Boolean).join(' › ') || null,
    ...a, creditLimit: N(a.creditLimit), creditDays: N(a.creditDays), files: N(a.files), kycVerified: !!(a.gstin && (a.kycStatus === 'APPROVED' || !a.kycStatus)),
    addresses: addrs.length, savedYarns: prefs.savedYarns.length, prefs, signedInWith: mobile
  };
}

/** KYC & documents: the party's KYC status and the documents on file (from the KYC form, or uploaded since) */
export async function documents(db: Tx, acc: PortalAccount) {
  const k = (await db.execute<Row>(sql`select status, created_at as "createdAt", decided_at as "decidedAt" from portal_kyc where account_id = ${acc.id} order by id desc limit 1`)).rows[0];
  const a = (await db.execute<Row>(sql`select gstin, pan, address1, address2, city, pincode, contact_person as "contactPerson", mobile from accounts where id = ${acc.id}`)).rows[0];
  const files = (await db.execute<Row>(sql`select id, kind, file_name as "fileName", content_type as "contentType", size, created_at as "createdAt" from portal_files
    where account_id = ${acc.id} or kyc_id in (select id from portal_kyc where account_id = ${acc.id}) order by created_at desc`)).rows;
  // the latest file of each kind
  const seen = new Set<string>();
  const latest = files.filter((f) => (seen.has(S(f.kind)) ? false : (seen.add(S(f.kind)), true)));
  return {
    status: k ? S(k.status) : 'ON_FILE', submittedAt: k?.createdAt ?? null, decidedAt: k?.decidedAt ?? null,
    firm: { gstin: (a?.gstin as string) || null, pan: (a?.pan as string) || null, address: [a?.address1, a?.address2, a?.city, a?.pincode].map(S).filter(Boolean).join(', ') || null,
      contactPerson: (a?.contactPerson as string) || null, mobile: (a?.mobile as string) || null },
    files: latest.map((f) => ({ id: Number(f.id), kind: S(f.kind), fileName: S(f.fileName), contentType: S(f.contentType), size: N(f.size), createdAt: f.createdAt }))
  };
}

/** a signed-in customer adds or replaces one of the party's documents */
export async function uploadDocument(db: Tx, acc: PortalAccount, raw: unknown) {
  const b = z.object({ kind: z.enum(portal.FILE_KINDS), fileName: z.string().trim().min(1).max(200),
    contentType: z.string().regex(/^(application\/pdf|image\/(jpeg|png|webp|heic))$/, 'Send a PDF or a photo'), data: z.string().min(10) }).parse(raw);
  const buf = Buffer.from(b.data, 'base64');
  if (buf.length > 6 * 1024 * 1024) throw unprocessable('The file is larger than 6 MB');
  await db.execute(sql`delete from portal_files where account_id = ${acc.id} and kyc_id is null and kind = ${b.kind}`);
  await db.execute(sql`insert into portal_files (account_id, kind, file_name, content_type, size, data) values (${acc.id}, ${b.kind}, ${b.fileName}, ${b.contentType}, ${buf.length}, ${buf})`);
  return { kind: b.kind, size: buf.length };
}

/**
 * Your usual yarns: what this firm books most (yarn, brand, grade) over the last year, with its last sauda — to book
 * again in a tap. Cancelled and rejected saudas do not count.
 */
export async function usualYarns(db: Tx, acc: PortalAccount) {
  const rows = (await db.execute<Row>(sql`
    with l as (
      select l.item_id, coalesce(lb.id, i.brand_id) as brand_id, coalesce(lb.name, b.name, nullif(btrim(l.brand), '')) as brand,
        nullif(upper(regexp_replace(btrim(coalesce(l.grade, '')), '\s+', ' ', 'g')), '') as grade, l.qty, l.rate, v.date, v.id as vid
      from voucher_lines l join vouchers v on v.id = l.voucher_id join items i on i.id = l.item_id
        left join brands b on b.id = i.brand_id left join brands lb on lb.company_id = i.company_id and upper(btrim(lb.name)) = upper(btrim(l.brand))
      where v.party_id = ${acc.id} and v.type = 'SALES_ORDER' and v.status not in ('CANCELLED', 'REJECTED') and v.date > current_date - 365 and l.qty > 0)
    select l.item_id as "itemId", l.brand_id as "brandId", max(l.brand) as brand, l.grade, i.name, count(distinct l.vid)::int as times, sum(l.qty) as "totalQty",
      (array_agg(l.qty order by l.date desc, l.vid desc))[1] as "lastQty", (array_agg(l.rate order by l.date desc, l.vid desc))[1] as "lastRate", max(l.date)::text as "lastDate"
    from l join items i on i.id = l.item_id
    group by l.item_id, l.brand_id, l.grade, i.name
    order by count(distinct l.vid) desc, max(l.date) desc limit 8`)).rows;
  return rows.map((r) => ({ itemId: Number(r.itemId), brandId: r.brandId ? Number(r.brandId) : null, brand: (r.brand as string) || null, grade: (r.grade as string) || null, name: S(r.name),
    times: Number(r.times), totalQty: r2(N(r.totalQty)), lastQty: r2(N(r.lastQty)), lastRate: N(r.lastRate), lastDate: S(r.lastDate) }));
}
