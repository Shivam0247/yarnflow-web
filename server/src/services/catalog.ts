/**
 * The yarn catalogue the apps are built on (designs: Yarn rates, Denier, Rates & stock, Denier stock):
 *   company (the item's brand) → denier (the item) → grade → today's rate (latest published Daily Rate List)
 *   and active lots (stock by lot no.), each with what is reserved (open orders, dispatch schedules) and pending
 *   (orders waiting for approval).
 * The Customer app gets rates and lot numbers only; stock figures, buyers and minimum rates are for staff.
 */
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/index.js';
import * as rates from './dailyRates.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
const S = (v: unknown) => String(v ?? '');
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** the ERP's lustre codes in the words the designs use ("Semi dull · raw white") */
const LUSTRE: Record<string, string> = { SD: 'Semi dull', FD: 'Full dull', BR: 'Bright', BRT: 'Bright', TBR: 'Trilobal bright', RW: 'Raw white', DD: 'Dope dyed', BLK: 'Black' };
export const lustreWords = (code: unknown) => { const c = S(code).trim(); return LUSTRE[c.toUpperCase()] ?? c; };

export type Hold = { so: string; party: string; qty: number };
export type Lot = { no: string; brand: string | null; made: string | null; ageDays: number; total: number; boxes: number; reserved: number; pending: number; free: number; res: Hold[]; pend: Hold[] };
export type GradeCell = { rate: number; minRate: number | null; change: number | null; lots: Lot[]; free: number; reserved: number; pending: number };
export type Denier = { itemId: number; brandId: number | null; name: string; type: string; lustre: string | null; description: string | null; gstRate: number; change: number | null; grades: Record<string, GradeCell> };
export type Company = { name: string; brandId: number | null; deniers: Denier[] };

/** the grade order of the Grade master (A+, A1, A2 … as kept in the ERP) */
async function gradeOrder(db: Tx, mcId: number) {
  const r = await db.execute<{ name: string }>(sql`select name from master_values where company_id = ${mcId} and kind = 'GRADE' and is_active order by id`);
  // the old grade master holds the same grade more than once (spaces, case): each grade once, in master order
  return [...new Set(r.rows.map((x) => gradeKey(x.name)).filter(Boolean))];
}
/** a grade as the apps compare it: capitals, single spaces */
export const gradeKey = (g: unknown) => S(g).trim().replace(/\s+/g, ' ').toUpperCase();

/** every company / denier / grade with today's rate and its lots */
export async function build(db: Tx, mcId: number, opts: { staff: boolean }) {
  const pub = await rates.published(db, mcId);
  const items = (await db.execute<Row>(sql`
    select i.id, i.name, i.description, i.lustre, i.extra, i.gst_rate as "gstRate", i.brand_id as "brandId", b.name as brand, g.name as "groupName"
    from items i left join brands b on b.id = i.brand_id left join item_groups g on g.id = i.group_id
    where i.company_id = ${mcId} and i.is_active and i.type <> 'SERVICE'`)).rows;
  const itemById = new Map(items.map((i) => [Number(i.id), i]));
  const { lotsOf, lotless } = await stockByLot(db, mcId);
  const grades = await gradeOrder(db, mcId);

  // A yarn is offered per brand: the brand of its rate line (the old software kept the yarn's company / brand on each
  // sauda line, not on the item), else the item's own brand. Rates: the most exact published line for brand / grade.
  type R = { rate: number; minRate: number | null; change: number | null };
  const rateOf = new Map<string, R>(); // item|brand|grade
  const anyGrade = new Map<string, R>(); // item|brand
  const brandName = new Map<number, string>();
  const offers = new Map<string, { id: number; bk: number }>(); // item|brand
  for (const r of pub.rows) {
    const it = itemById.get(r.itemId);
    if (!it) continue;
    const bk = r.brandId ?? (it.brandId ? Number(it.brandId) : 0);
    if (r.brandId && r.brandName) brandName.set(r.brandId, r.brandName);
    offers.set(`${r.itemId}|${bk}`, { id: r.itemId, bk });
    const v = { rate: r.rate, minRate: r.minRate || null, change: r.change };
    if (r.grade) rateOf.set(`${r.itemId}|${bk}|${gradeKey(r.grade)}`, v);
    else anyGrade.set(`${r.itemId}|${bk}`, v);
  }

  const byCo = new Map<string, Company>();
  for (const { id, bk } of offers.values()) {
    const it = itemById.get(id)!;
    const bname = bk ? brandName.get(bk) ?? (Number(it.brandId) === bk ? S(it.brand) : '') : '';
    // a brand's entry shows its own lots (and lots with no brand); a yarn with no brand, all its lots
    const mineLot = (l: Lot) => !bname || !l.brand || l.brand.trim().toUpperCase() === bname.trim().toUpperCase();
    const cells: Record<string, GradeCell> = {};
    const pre = `${id}|${bk}|`;
    const gradesHere = new Set<string>([...rateOf.keys()].filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length)));
    for (const [k, ls] of lotsOf) if (k.startsWith(id + '|') && k.split('|')[1] && ls.some(mineLot)) gradesHere.add(k.split('|')[1]);
    for (const g of gradesHere) {
      const r = rateOf.get(pre + g) ?? anyGrade.get(`${id}|${bk}`);
      if (!r) continue; // a grade with stock but no rate today is not offered
      const ls = (lotsOf.get(`${id}|${g}`) ?? []).filter(mineLot);
      // orders with no lot named hold the grade, not a lot
      const nl = lotless.get(`${id}|${g}`) ?? { reserved: 0, pending: 0 };
      const reserved = r2(ls.reduce((s, x) => s + x.reserved, 0) + nl.reserved), pending = r2(ls.reduce((s, x) => s + x.pending, 0) + nl.pending);
      cells[g] = { rate: r.rate, minRate: r.minRate, change: r.change, lots: ls, free: r2(Math.max(0, ls.reduce((s, x) => s + x.free, 0) - nl.reserved - nl.pending)), reserved, pending };
    }
    // a rate for all grades and no stock in any grade: offered as the first grade of the master
    if (!Object.keys(cells).length && anyGrade.has(`${id}|${bk}`)) {
      const r = anyGrade.get(`${id}|${bk}`)!;
      cells[grades[0] ?? 'A+'] = { rate: r.rate, minRate: r.minRate, change: r.change, lots: [], free: 0, reserved: 0, pending: 0 };
    }
    if (!Object.keys(cells).length) continue;
    // the company the customer knows the yarn by: its brand, else the item group, else "Other"
    const coName = bname || S(it.brand) || S(it.groupName) || 'Other';
    const co = byCo.get(coName) ?? { name: coName, brandId: bk || null, deniers: [] };
    const first = Object.values(cells)[0];
    co.deniers.push({
      itemId: id, brandId: bk || null, name: S(it.name), type: [lustreWords(it.lustre), it.extra && (it.extra as Row).shade ? S((it.extra as Row).shade) : 'raw white'].filter(Boolean).join(' · '), lustre: it.lustre ? lustreWords(it.lustre) : null,
      description: (it.description as string) || null,
      gstRate: N(it.gstRate), change: first.change, grades: cells
    });
    byCo.set(coName, co);
  }
  const den = (n: string) => { const m = n.match(/(\d+)\s*\/\s*(\d+)/); return m ? [Number(m[1]), Number(m[2])] : [9999, 9999]; };
  const companies = [...byCo.values()].map((c) => ({ ...c, deniers: c.deniers.sort((a, b) => den(a.name)[0] - den(b.name)[0] || den(a.name)[1] - den(b.name)[1] || a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.deniers.length - a.deniers.length || a.name.localeCompare(b.name));
  const used = new Set(companies.flatMap((c) => c.deniers.flatMap((d) => Object.keys(d.grades))));
  const gradeList = [...grades.filter((g) => used.has(g)), ...[...used].filter((g) => !grades.includes(g)).sort()];

  if (!opts.staff) {
    // customers: rates and lot numbers only
    for (const c of companies) for (const d of c.deniers) for (const g of Object.values(d.grades)) {
      g.minRate = null; g.free = 0; g.reserved = 0; g.pending = 0;
      g.lots = g.lots.filter((l) => l.free > 0.5).map((l) => ({ no: l.no, brand: l.brand, made: l.made, ageDays: l.ageDays, total: 0, boxes: 0, reserved: 0, pending: 0, free: 0, res: [], pend: [] }));
    }
  }
  // every rate here is VND (pay in 1 day); Dhara (15 days) = rate + dharaExtra
  return { date: pub.date, publishedAt: pub.publishedAt, validTill: pub.validTill ?? null, open: pub.open, dharaExtra: pub.dharaExtra, terms: pub.terms, grades: gradeList, companies };
}

/** stock of the whole group by item / grade / lot, with what each lot holds for orders and schedules (and the holds with no lot) */
export async function stockByLot(db: Tx, mcId: number) {
  const cos = (await db.execute<{ id: number }>(sql`select id from companies where id = ${mcId} or master_company_id = ${mcId}`)).rows.map((r) => Number(r.id));
  const coList = sql.raw('(' + cos.join(',') + ')');

  // stock by lot (all companies of the group)
  const lots = (await db.execute<Row>(sql`
    select s.item_id as "itemId", upper(regexp_replace(btrim(coalesce(s.grade, '')), '\s+', ' ', 'g')) as grade, coalesce(nullif(s.lot_no, ''), '—') as lot,
      sum(s.qty_in - s.qty_out) as qty, sum(s.pcs_in - s.pcs_out) as pcs, min(s.date) filter (where s.qty_in > 0) as made,
      max(nullif(btrim(s.brand), '')) as brand
    from stock_entries s where s.company_id in ${coList}
    group by 1, 2, 3 having sum(s.qty_in - s.qty_out) > 0.5`)).rows;

  // what is held: open orders / dispatch schedules not yet billed (reserved), orders waiting for approval (pending).
  // A schedule holds what is not yet billed from it (bills point at the schedule line); an order holds what is neither
  // billed (bill lines carry the order line) nor on one of its open schedules — so nothing is held twice. A schedule
  // made here points at the order line; the old software's names the order (orderCode) with the yarn.
  const holds = (await db.execute<Row>(sql`
    with sched as (
      select d.id, d.qty, d.order_line_id, d.item_id, d.extra->>'orderCode' as "orderCode", dv.company_id,
        greatest(d.qty - coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id
          where c.source_line_id = d.id and cv.type = 'SALE_BILL' and cv.status <> 'CANCELLED'), 0), 0) as open
      from voucher_lines d join vouchers dv on dv.id = d.voucher_id
      where dv.company_id in ${coList} and dv.type = 'DISPATCH_SCHEDULE' and dv.status in ('OPEN','PARTIAL') and coalesce(d.line_status, '') <> 'CLOSED')
    select l.item_id as "itemId", upper(regexp_replace(btrim(coalesce(l.grade, '')), '\s+', ' ', 'g')) as grade, coalesce(nullif(l.lot_no, ''), '') as lot, v.id as "voucherId", v.type, v.status, v.number, a.name as party,
      case when v.type = 'DISPATCH_SCHEDULE' then (select open from sched where sched.id = l.id)
      else greatest(l.qty
        - coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id
            where c.order_line_id = l.id and cv.type = 'SALE_BILL' and cv.status <> 'CANCELLED'), 0)
        - coalesce((select sum(open) from sched where sched.order_line_id = l.id
            or (sched.order_line_id is null and v.legacy_code is not null and sched."orderCode" = v.legacy_code and sched.company_id = v.company_id and sched.item_id = l.item_id)), 0), 0) end as qty
    from voucher_lines l join vouchers v on v.id = l.voucher_id left join accounts a on a.id = v.party_id
    where v.company_id in ${coList} and coalesce(l.line_status, '') <> 'CLOSED' and (
      (v.type = 'SALES_ORDER' and v.status in ('OPEN','PARTIAL','PENDING_APPROVAL')) or (v.type = 'DISPATCH_SCHEDULE' and v.status in ('OPEN','PARTIAL')))`)).rows
    .filter((h) => N(h.qty) > 0.5);

  const t = today();
  const age = (d: unknown) => (d ? Math.max(0, Math.round((Date.parse(t) - Date.parse(S(d).slice(0, 10))) / 86_400_000)) : 0);

  const lotsOf = new Map<string, Lot[]>();
  for (const l of lots) {
    const k = `${l.itemId}|${S(l.grade)}`;
    const mine = holds.filter((h) => Number(h.itemId) === Number(l.itemId) && S(h.grade) === S(l.grade) && S(h.lot) === S(l.lot));
    const res = mine.filter((h) => h.status !== 'PENDING_APPROVAL').map((h) => ({ so: S(h.number), party: S(h.party), qty: r2(N(h.qty)) }));
    const pend = mine.filter((h) => h.status === 'PENDING_APPROVAL').map((h) => ({ so: S(h.number), party: S(h.party), qty: r2(N(h.qty)) }));
    const total = r2(N(l.qty)), reserved = r2(res.reduce((s, x) => s + x.qty, 0)), pending = r2(pend.reduce((s, x) => s + x.qty, 0));
    const lot: Lot = { no: S(l.lot), brand: (l.brand as string) || null, made: l.made ? S(l.made).slice(0, 10) : null, ageDays: age(l.made), total, boxes: Math.max(0, Math.round(N(l.pcs))), reserved, pending, free: r2(Math.max(0, total - reserved - pending)), res, pend };
    lotsOf.set(k, [...(lotsOf.get(k) ?? []), lot]);
  }
  for (const v of lotsOf.values()) v.sort((a, b) => a.ageDays - b.ageDays || a.no.localeCompare(b.no));
  const lotless = new Map<string, { reserved: number; pending: number }>();
  for (const h of holds) if (!S(h.lot)) {
    const k = `${h.itemId}|${S(h.grade)}`;
    const e = lotless.get(k) ?? { reserved: 0, pending: 0 };
    if (h.status === 'PENDING_APPROVAL') e.pending = r2(e.pending + N(h.qty)); else e.reserved = r2(e.reserved + N(h.qty));
    lotless.set(k, e);
  }
  return { lotsOf, lotless, holds };
}

/** a lot older than this (days since it came in) with kg still free is "old · sell first" */
export const OLD_LOT_DAYS = 60;
/** a lot with less than this free (but some) is "running low" */
export const LOW_LOT_KG = 500;

/** Stock report (design: Stock — Summary / Deniers / Alerts): the whole group's yarn stock by company, grade and denier */
export async function stockReport(db: Tx, mcId: number) {
  const [{ lotsOf, lotless, holds }, cat, grades] = await Promise.all([stockByLot(db, mcId), build(db, mcId, { staff: true }), gradeOrder(db, mcId)]);
  const items = (await db.execute<Row>(sql`select i.id, i.name, i.lustre, i.extra, b.name as brand from items i left join brands b on b.id = i.brand_id where i.company_id = ${mcId}`)).rows;
  const itemById = new Map(items.map((i) => [Number(i.id), i]));
  const rateOf = new Map<string, number>();
  for (const c of cat.companies) for (const d of c.deniers) for (const [g, cell] of Object.entries(d.grades)) rateOf.set(`${d.itemId}|${g}`, cell.rate);
  type D = { itemId: number; name: string; company: string; type: string; total: number; free: number; reserved: number; pending: number; lots: number; grades: string[] };
  const deniers = new Map<number, D>();
  const byGrade = new Map<string, { free: number; lots: number }>();
  const old: Row[] = [], low: Row[] = [];
  for (const [k, ls] of lotsOf) {
    const [idS, grade] = k.split('|');
    const it = itemById.get(Number(idS));
    if (!it) continue;
    const company = S(it.brand) || 'Other';
    const d = deniers.get(Number(idS)) ?? { itemId: Number(idS), name: S(it.name), company, type: [lustreWords(it.lustre), (it.extra as Row | null)?.shade ? S((it.extra as Row).shade) : 'raw white'].filter(Boolean).join(' · '), total: 0, free: 0, reserved: 0, pending: 0, lots: 0, grades: [] };
    const nl = lotless.get(k) ?? { reserved: 0, pending: 0 };
    const gFree = Math.max(0, ls.reduce((s, l) => s + l.free, 0) - nl.reserved - nl.pending);
    const label = `${company} ${S(it.name)}${grade ? ' · ' + grade : ''}`;
    for (const l of ls) {
      d.total += l.total; d.reserved += l.reserved; d.pending += l.pending;
      if (l.free > 0.5) d.lots += 1;
      if (l.free > 0.5 && l.ageDays >= OLD_LOT_DAYS) old.push({ lot: l.no, ageDays: l.ageDays, itemId: d.itemId, grade, name: label, free: l.free, rate: rateOf.get(k) ?? null });
      if (l.free > 0.5 && l.free < LOW_LOT_KG) low.push({ lot: l.no, itemId: d.itemId, grade, name: label, free: l.free });
    }
    d.reserved += nl.reserved; d.pending += nl.pending; d.free += gFree;
    if (gFree > 0.5 && grade && !d.grades.includes(grade)) d.grades.push(grade);
    if (grade) { const g = byGrade.get(grade) ?? { free: 0, lots: 0 }; g.free += gFree; g.lots += ls.filter((l) => l.free > 0.5).length; byGrade.set(grade, g); }
    deniers.set(Number(idS), d);
  }
  // booked with no stock to fill it yet: holds of a grade with no lot in the godown
  const wait = holds.filter((h) => !(lotsOf.get(`${h.itemId}|${S(h.grade)}`) ?? []).length).map((h) => {
    const it = itemById.get(Number(h.itemId));
    return { voucherId: Number(h.voucherId), type: S(h.type), so: S(h.number), party: S(h.party), name: `${S(it?.brand) || 'Other'} ${S(it?.name)}${S(h.grade) ? ' · ' + S(h.grade) : ''}`, qty: r2(N(h.qty)), waiting: h.status === 'PENDING_APPROVAL' };
  });
  // a rate today and no lot: still bookable
  const out: Row[] = [];
  for (const c of cat.companies) for (const d of c.deniers) for (const [g, cell] of Object.entries(d.grades)) if (!cell.lots.length) out.push({ itemId: d.itemId, name: `${c.name} ${d.name}`, grade: g, rate: cell.rate });
  const list = [...deniers.values()].map((d) => ({ ...d, total: r2(d.total), free: r2(d.free), reserved: r2(d.reserved), pending: r2(d.pending),
    grades: d.grades.sort((a, b) => (grades.indexOf(a) + 1 || 99) - (grades.indexOf(b) + 1 || 99)) }));
  const den = (n: string) => { const m = n.match(/(\d+)\s*\/\s*(\d+)/); return m ? [Number(m[1]), Number(m[2])] : [9999, 9999]; };
  list.sort((a, b) => den(a.name)[0] - den(b.name)[0] || den(a.name)[1] - den(b.name)[1] || a.name.localeCompare(b.name));
  const byCo = new Map<string, { name: string; deniers: number; total: number; free: number; lots: number }>();
  for (const d of list) {
    const c = byCo.get(d.company) ?? { name: d.company, deniers: 0, total: 0, free: 0, lots: 0 };
    c.deniers += 1; c.total += d.total; c.free += d.free; c.lots += d.lots;
    byCo.set(d.company, c);
  }
  const sum = (k: 'total' | 'free' | 'reserved' | 'pending') => r2(list.reduce((s, d) => s + d[k], 0));
  old.sort((a, b) => N(b.ageDays) - N(a.ageDays));
  low.sort((a, b) => N(a.free) - N(b.free));
  const gl = [...byGrade.entries()].filter(([, g]) => g.free > 0.5 || g.lots > 0).sort(([a], [b]) => (grades.indexOf(a) + 1 || 99) - (grades.indexOf(b) + 1 || 99));
  return {
    at: new Date().toISOString(), oldDays: OLD_LOT_DAYS, lowKg: LOW_LOT_KG,
    summary: { total: sum('total'), free: sum('free'), reserved: sum('reserved'), pending: sum('pending'), lots: list.reduce((s, d) => s + d.lots, 0) },
    companies: [...byCo.values()].map((c) => ({ ...c, total: r2(c.total), free: r2(c.free) })).sort((a, b) => b.free - a.free),
    grades: gl.map(([grade, g]) => ({ grade, free: r2(g.free), lots: g.lots })),
    deniers: list,
    alerts: { old, low, wait, out }
  };
}
