/**
 * Final Report — Trail Balance, Profit & Loss, Balance Sheet — as the old software (Account Reports › Final Report:
 * FrmFinalReportSelection → Trailbalance, over the stored procedures TrailBalance, TradingAccount and
 * BalanceSheetDetail of the old database).
 *
 * Every figure comes from the books (ledger_entries) of the companies chosen, as the old ones came from the Ledger
 * view. Which statement an account is in, its side and its order, come from its group as in the old GroupMst
 * (GR_GPNP, Gr_DefType, GR_Position). The Closing Balance (closing stock) typed for the period goes in as the old
 * AUTOJV did: credited to the Closing Stock account in the Trading part and debited to the Closing Stock Inventory
 * account in the Balance Sheet.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, closingStockValues, companies, userCompanies } from '../db/schema.js';
import { unprocessable } from '../lib/errors.js';
import type { Ctx } from './context.js';
import { loadFy } from './documents.js';

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const flag = z.union([z.boolean(), z.enum(['1', '0', 'true', 'false'])]).optional().transform((v) => v === true || v === '1' || v === 'true');
const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const dayBefore = (d: string) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
/** dbo.FormatIndianFloat: 12,34,567.89 */
export function indian(x: number) {
  const v = Math.abs(x); const [i, f] = v.toFixed(2).split('.');
  const last = i.slice(-3); const rest = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (x < 0 ? '-' : '') + (rest ? rest + ',' + last : last) + '.' + f;
}

const base = z.object({ from: iso, to: iso, companies: z.string().optional() });

/** the companies of the report: those chosen (the old "Company Name" list), of the same books as this one, that the user may open */
async function companiesOf(ctx: Ctx, list?: string) {
  const want = (list ?? '').split(',').map((x) => Number(x)).filter((x) => x > 0);
  if (!want.length) return [ctx.companyId];
  const rows = await ctx.db.select({ id: companies.id, mc: companies.masterCompanyId }).from(companies)
    .innerJoin(userCompanies, and(eq(userCompanies.companyId, companies.id), eq(userCompanies.userId, ctx.userId)))
    .where(inArray(companies.id, want));
  const ok = rows.filter((r) => (r.mc ?? r.id) === ctx.mcId).map((r) => r.id);
  if (!ok.length) throw unprocessable('Please Select Atleast 1 Company Name');
  return ok;
}

type Acc = { id: number; code: string; name: string; gid: number; gname: string; cls: string; def: string; pos: number; mainGroup: number };

/** the group of each account with the old GR_GPNP / Gr_DefType / GR_Position (a group made here: from what it is) */
const groupCols = sql`g.id as gid, g.name as gname,
  coalesce(g.pl_class, case when g.nature in ('ASSET','LIABILITY') then 'BALANCE SHEET' when g.affects_gross_profit then case when g.nature = 'EXPENSE' then 'GROSS EXPENSE' else 'GROSS INCOME' end else case when g.nature = 'EXPENSE' then 'NET EXPENSE' else 'NET INCOME' end end) as cls,
  coalesce(g.def_type, case when g.nature in ('ASSET','EXPENSE') then 'D' else 'C' end) as def, coalesce(g.position, -1) as pos,
  coalesce(g.parent_id, g.id) as "mainGroup"`;

/* ===================================================================================== Trail Balance */

export const tbQuery = base.extend({ nonZero: flag });

/** old TrailBalance (@ZeroFlage 1): every account of the books up to the To date — Opening (before From), Debit /
 *  Credit of the period (not the opening entries), Closing — with its group, address, mobile, GST and PAN */
export async function trailBalance(ctx: Ctx, raw: unknown) {
  const q = tbQuery.parse(raw);
  const cos = await companiesOf(ctx, q.companies);
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    with m as (
      select e.account_id,
        sum(case when e.date < ${q.from} then e.debit - e.credit else 0 end) as opn,
        sum(case when e.date >= ${q.from} and coalesce(e.subtype, '') <> 'OPENING' and e.debit - e.credit > 0 then e.debit - e.credit else 0 end) as db,
        sum(case when e.date >= ${q.from} and coalesce(e.subtype, '') <> 'OPENING' and e.debit - e.credit < 0 then e.credit - e.debit else 0 end) as cr,
        sum(e.debit - e.credit) as cl
      from ledger_entries e
      where e.company_id in ${sql.raw('(' + cos.join(',') + ')')} and e.ledger_period = ${ctx.period} and e.date <= ${q.to}
      group by e.account_id)
    select a.id, a.code, a.name, ${groupCols}, coalesce(a.address1, '') || case when coalesce(a.address2, '') <> '' then ', ' || a.address2 else '' end as address,
      coalesce(a.area, '') as area, coalesce(a.city, '') as city, coalesce(a.state, '') as state, coalesce(a.mobile, '') as mobile, coalesce(a.gstin, '') as gstin, coalesce(a.pan, '') as pan,
      coalesce(m.opn, 0) + case when a.opening_type = 'DR' then coalesce(a.opening_balance, 0) else -coalesce(a.opening_balance, 0) end as opn, coalesce(m.db, 0) as db, coalesce(m.cr, 0) as cr,
      coalesce(m.cl, 0) + case when a.opening_type = 'DR' then coalesce(a.opening_balance, 0) else -coalesce(a.opening_balance, 0) end as cl
    from accounts a join account_groups g on g.id = a.group_id left join m on m.account_id = a.id
    where a.company_id = ${ctx.mcId} and (m.account_id is not null or coalesce(a.opening_balance, 0) <> 0)
    order by g.name, a.name`);
  const rows = res.rows.map((r) => {
    const opn = n(r.opn), cl = n(r.cl);
    return { id: Number(r.id), code: String(r.code ?? ''), name: String(r.name), group: String(r.gname), groupId: Number(r.gid),
      openDb: opn > 0 ? r2(opn) : 0, openCr: opn < 0 ? r2(-opn) : 0, db: r2(n(r.db)), cr: r2(n(r.cr)), closeDb: cl > 0 ? r2(cl) : 0, closeCr: cl < 0 ? r2(-cl) : 0,
      address: String(r.address ?? ''), area: String(r.area ?? ''), city: String(r.city ?? ''), state: String(r.state ?? ''), mobile: String(r.mobile ?? ''), gstin: String(r.gstin ?? ''), pan: String(r.pan ?? ''),
      stock: Number(r.mainGroup) === 42 };
  }).filter((r) => (q.nonZero ? Math.round((r.closeDb + r.closeCr) * 100) !== 0 : Math.round((r.closeDb + r.closeCr + r.openDb + r.openCr + r.db + r.cr) * 100) !== 0));
  const t = (k: 'openDb' | 'openCr' | 'db' | 'cr' | 'closeDb' | 'closeCr') => r2(rows.reduce((s, r) => s + r[k], 0));
  const total = { openDb: t('openDb'), openCr: t('openCr'), db: t('db'), cr: t('cr'), closeDb: t('closeDb'), closeCr: t('closeCr') };
  return { from: q.from, to: q.to, companies: cos, rows, total,
    diff: { opening: r2(total.openDb - total.openCr), debitCredit: r2(total.db - total.cr), closing: r2(total.closeDb - total.closeCr) } };
}

/** "Monthly Details" of an account (old FrmShowBill MonthlyDetails): Debit / Credit / Balance month by month */
export async function monthly(ctx: Ctx, raw: unknown) {
  const q = base.extend({ accountId: z.coerce.number().int().positive() }).parse(raw);
  const cos = await companiesOf(ctx, q.companies);
  const [a] = await ctx.db.select({ name: accounts.name, ob: accounts.openingBalance, ot: accounts.openingType }).from(accounts).where(and(eq(accounts.id, q.accountId), eq(accounts.companyId, ctx.mcId)));
  if (!a) throw unprocessable('Account not found');
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select to_char(date_trunc('month', e.date), 'YYYY-MM') as m, sum(case when e.date < ${q.from} then e.debit - e.credit else 0 end) as opn,
      sum(case when e.date >= ${q.from} then e.debit else 0 end) as db, sum(case when e.date >= ${q.from} then e.credit else 0 end) as cr
    from ledger_entries e where e.account_id = ${q.accountId} and e.company_id in ${sql.raw('(' + cos.join(',') + ')')} and e.ledger_period = ${ctx.period} and e.date <= ${q.to}
    group by 1 order by 1`);
  let bal = (a.ot === 'DR' ? n(a.ob) : -n(a.ob)) + res.rows.reduce((s, r) => s + n(r.opn), 0);
  const opening = r2(bal);
  const months = res.rows.filter((r) => String(r.m) >= q.from.slice(0, 7)).map((r) => {
    bal += n(r.db) - n(r.cr);
    return { month: String(r.m), db: r2(n(r.db)), cr: r2(n(r.cr)), balance: r2(Math.abs(bal)), dc: bal >= 0 ? 'Db' : 'Cr' };
  });
  return { account: a.name, opening: r2(Math.abs(opening)), openingDc: opening >= 0 ? 'Db' : 'Cr', months };
}

/* ===================================================================================== Closing Balance */

/** old FrmFinalReportSelection GetClosingBal: the Closing Balance typed for exactly this period, else 0 */
export async function closingBalance(ctx: Ctx, raw: unknown) {
  const q = base.parse(raw);
  const [c] = await ctx.db.select({ amount: closingStockValues.amount }).from(closingStockValues)
    .where(and(eq(closingStockValues.companyId, ctx.companyId), eq(closingStockValues.fromDate, q.from), eq(closingStockValues.toDate, q.to)));
  return { amount: c ? n(c.amount) : 0 };
}

async function keepClosing(ctx: Ctx, from: string, to: string, amount: number) {
  if (!(amount > 0)) return;
  await ctx.db.insert(closingStockValues).values({ companyId: ctx.companyId, fromDate: from, toDate: to, amount, updatedById: ctx.userId })
    .onConflictDoUpdate({ target: [closingStockValues.companyId, closingStockValues.fromDate, closingStockValues.toDate], set: { amount, updatedById: ctx.userId, updatedAt: new Date() } });
}

/** the Closing Stock (P&L) and Closing Stock Inventory (Balance Sheet) accounts (old PartyMst P_InvType) */
async function closingAccounts(ctx: Ctx, amount: number) {
  if (!(amount > 0)) return null;
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select a.id, a.code, a.name, a.extra->>'P_InvType' as t, ${groupCols}
    from accounts a join account_groups g on g.id = a.group_id
    where a.company_id = ${ctx.mcId} and a.extra->>'P_InvType' in ('Closing Stock', 'Closing Stock Inventory') order by a.extra->>'P_InvType'`);
  const pl = res.rows.find((r) => r.t === 'Closing Stock'); const bs = res.rows.find((r) => r.t === 'Closing Stock Inventory');
  if (!pl) throw unprocessable('Please Create Closing Stock Account');
  if (!bs) throw unprocessable('Please Create Closing Stock Inventory Account');
  const acc = (r: Record<string, unknown>): Acc => ({ id: Number(r.id), code: String(r.code ?? ''), name: String(r.name), gid: Number(r.gid), gname: String(r.gname), cls: String(r.cls), def: String(r.def), pos: Number(r.pos), mainGroup: Number(r.mainGroup) });
  return { pl: acc(pl), bs: acc(bs), amount };
}

/* ===================================================================================== the statements */

type Line = { acc: Acc; amt: number };
type Side = { name: string | null; amt: number | null; ftype?: string | null; code?: string | null; id?: number | null; group?: number | null }[];
type Row = { p1: string | null; db: number | null; p2: string | null; cr: number | null; ftype: string | null; dbId: number | null; crId: number | null; dbGroup: number | null; crGroup: number | null; stockDb?: boolean; stockCr?: boolean };

/** per account the sums of the Ledger the old procedures read: for the Trading / P&L part the opening entries of the day
 *  before From and the period apart (PLJV left out), for the Balance Sheet all up to To */
async function sums(ctx: Ctx, cos: number[], classes: string[], from: string | null, to: string, opening: boolean) {
  const res = await ctx.db.execute<Record<string, unknown>>(sql`
    select a.id, a.code, a.name, ${groupCols},
      ${opening ? sql`sum(case when e.date = ${dayBefore(from!)} and e.subtype = 'OPENING' then e.debit - e.credit else 0 end)` : sql`0`} as opn,
      sum(case when ${from ? sql`e.date >= ${from}` : sql`true`} then e.debit - e.credit else 0 end) as amt
    from ledger_entries e join accounts a on a.id = e.account_id join account_groups g on g.id = a.group_id
    where e.company_id in ${sql.raw('(' + cos.join(',') + ')')} and e.ledger_period = ${ctx.period} and e.date <= ${to}
      and ${from ? sql`e.date >= ${opening ? dayBefore(from) : from}` : sql`true`} ${from ? sql`and coalesce(e.subtype, '') <> 'PLJV'` : sql``}
    group by a.id, a.code, a.name, g.id, g.name, g.pl_class, g.nature, g.affects_gross_profit, g.def_type, g.position, g.parent_id`);
  const out: { acc: Acc; opn: number; amt: number }[] = [];
  for (const r of res.rows) {
    const acc: Acc = { id: Number(r.id), code: String(r.code ?? ''), name: String(r.name), gid: Number(r.gid), gname: String(r.gname), cls: String(r.cls), def: String(r.def), pos: Number(r.pos), mainGroup: Number(r.mainGroup) };
    if (!classes.includes(acc.cls)) continue;
    out.push({ acc, opn: n(r.opn), amt: n(r.amt) });
  }
  // the opening balances of the accounts (kept on the account, not in the books) are in the Balance Sheet
  if (!from) {
    const ob = await ctx.db.execute<Record<string, unknown>>(sql`
      select a.id, a.code, a.name, ${groupCols}, case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end as ob
      from accounts a join account_groups g on g.id = a.group_id where a.company_id = ${ctx.mcId} and coalesce(a.opening_balance, 0) <> 0`);
    for (const r of ob.rows) {
      const hit = out.find((o) => o.acc.id === Number(r.id));
      if (hit) hit.amt += n(r.ob);
      else if (classes.includes(String(r.cls))) out.push({ acc: { id: Number(r.id), code: String(r.code ?? ''), name: String(r.name), gid: Number(r.gid), gname: String(r.gname), cls: String(r.cls), def: String(r.def), pos: Number(r.pos), mainGroup: Number(r.mainGroup) }, opn: 0, amt: n(r.ob) });
    }
  }
  return out;
}

const byGroup = (a: Acc, b: Acc) => a.pos - b.pos || a.gid - b.gid;
const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });

/** one side of the Trading / P&L part (old cursor over the groups of the classes by GR_Position): a group's name, its
 *  accounts (the opening of the day before and the period each a line, by name), "Total :-" and a blank line */
function side(list: { acc: Acc; opn: number; amt: number }[], groups: Acc[], keep: (amt: number, acc: Acc) => boolean, ftype: 'GD' | 'GC') {
  const rows: Side = []; let total = 0;
  for (const g of groups) {
    const lines: Line[] = [];
    for (const x of list.filter((l) => l.acc.gid === g.gid)) {
      if (Math.round(x.opn * 100) !== 0 && keep(r2(x.opn), x.acc)) lines.push({ acc: x.acc, amt: x.opn });
      if (Math.round(x.amt * 100) !== 0 && keep(r2(x.amt), x.acc)) lines.push({ acc: x.acc, amt: x.amt });
    }
    if (!lines.length) continue;
    lines.sort((a, b) => byName(a.acc.name, b.acc.name));
    rows.push({ name: g.gname, amt: null, ftype });
    let gt = 0;
    for (const l of lines) { rows.push({ name: l.acc.name, amt: l.amt, id: l.acc.id, code: l.acc.code, group: l.acc.mainGroup }); gt += l.amt; }
    total += gt;
    rows.push({ name: 'Total :-', amt: gt }); rows.push({ name: null, amt: null });
  }
  return { rows, total };
}

/** Group Summary: a line a group (its accounts on that side added), by group name */
function sideSummary(list: { acc: Acc; opn: number; amt: number }[], keep: (amt: number, acc: Acc) => boolean, ftype: 'GD' | 'GC') {
  const m = new Map<number, { g: Acc; amt: number }>();
  for (const x of list) for (const v of [x.opn, x.amt]) {
    if (Math.round(v * 100) === 0 || !keep(r2(v), x.acc)) continue;
    const e = m.get(x.acc.gid) ?? { g: x.acc, amt: 0 }; e.amt += v; m.set(x.acc.gid, e);
  }
  const rows: Side = [...m.values()].sort((a, b) => byName(a.g.gname, b.g.gname)).map((e) => ({ name: e.g.gname, amt: e.amt, ftype, group: e.g.gid, code: String(e.g.gid) }));
  return { rows, total: rows.reduce((s, r) => s + (r.amt ?? 0), 0) };
}

/** two sides side by side (old Full Join on RowId) */
function pair(d: Side, c: Side): Row[] {
  const out: Row[] = [];
  for (let i = 0; i < Math.max(d.length, c.length); i++) {
    const a = d[i], b = c[i];
    out.push({ p1: a?.name ?? null, db: a?.amt ?? null, p2: b?.name ?? null, cr: b?.amt ?? null,
      ftype: a?.ftype === 'GD' && b?.ftype === 'GC' ? 'GDGC' : a?.ftype === 'GD' ? 'GD' : b?.ftype === 'GC' ? 'GC' : null,
      dbId: a?.id ?? null, crId: b?.id ?? null, dbGroup: a?.group ?? null, crGroup: b?.group ?? null });
  }
  return out;
}
const blank = (): Row => ({ p1: null, db: null, p2: null, cr: null, ftype: null, dbId: null, crId: null, dbGroup: null, crGroup: null });
const put = (o: Partial<Row>): Row => ({ ...blank(), ...o });

export const plQuery = base.extend({
  /** 0 Trading, 1 Profit & Loss, 2 Both */
  report: z.coerce.number().int().min(0).max(2).default(2),
  groupSummary: flag, ratio: flag, headWise: flag, words: flag,
  closing: z.coerce.number().min(0).default(0)
});

/** old TradingAccount */
export async function profitLoss(ctx: Ctx, raw: unknown) {
  const q = plQuery.parse(raw);
  const cos = await companiesOf(ctx, q.companies);
  await keepClosing(ctx, q.from, q.to, q.closing);
  const cs = await closingAccounts(ctx, q.closing);
  const groupsOf = (cls: string[], all: { acc: Acc }[]) => {
    const m = new Map<number, Acc>(); for (const x of all) if (cls.includes(x.acc.cls)) m.set(x.acc.gid, x.acc);
    return [...m.values()].sort(byGroup);
  };
  const part = async (cls: string[]) => {
    const list = await sums(ctx, cos, cls, q.from, q.to, true);
    // the Closing Balance as the old AUTOJV: Closing Stock credited
    if (cs && cls.includes(cs.pl.cls)) {
      const hit = list.find((x) => x.acc.id === cs.pl.id); if (hit) hit.amt -= cs.amount; else list.push({ acc: cs.pl, opn: 0, amt: -cs.amount });
    }
    const groups = groupsOf(cls, list);
    let d, c; let tDb: number, tCr: number; let sale = 0;
    if (q.headWise) {
      // Account Head Wise CR/DB: the D groups on the debit side, the C groups on the credit side, whatever their balance
      d = q.groupSummary ? sideSummary(list, (_a, acc) => acc.def === 'D', 'GD') : side(list, groups, (_a, acc) => acc.def === 'D', 'GD');
      c = q.groupSummary ? sideSummary(list, (_a, acc) => acc.def === 'C', 'GC') : side(list, groups, (_a, acc) => acc.def === 'C', 'GC');
      tDb = d.total; tCr = -c.total;
    } else {
      d = q.groupSummary ? sideSummary(list, (a) => a > 0, 'GD') : side(list, groups, (a) => a > 0, 'GD');
      c = q.groupSummary ? sideSummary(list, (a) => a < 0, 'GC') : side(list, groups, (a) => a < 0, 'GC');
      tDb = d.total; tCr = Math.abs(c.total);
      if (!q.groupSummary) for (const r of c.rows) if (r.name === 'Total :-' && r.amt !== null) r.amt = Math.abs(r.amt);
    }
    // the sale (group 22) for the ratios
    if (q.ratio) for (const x of list) if (x.acc.gid === 22) sale += -(x.opn + x.amt);
    return { rows: pair(d.rows, c.rows), tDb, tCr, sale };
  };
  const ratio = (x: number, sale: number) => Math.abs(Math.round((x / sale) * 100 * 100) / 100);
  const tr = await part(['GROSS EXPENSE', 'GROSS INCOME']);
  const sale = tr.sale;
  const t2: Row[] = [...tr.rows]; const t3: Row[] = [];
  let gl = 0, gp = 0;
  if (tr.tDb !== 0 && tr.tCr !== 0) {
    if (Math.abs(tr.tDb) > tr.tCr) {
      gl = Math.abs(tr.tDb) - tr.tCr;
      t2.push(put({ p2: q.ratio && sale ? `GROSS LOSS : [GL. RATIO: ${ratio(gl, sale)}%]` : 'GROSS LOSS :-', cr: gl }), blank(), put({ p1: 'TOTAL :-', db: Math.abs(tr.tDb), p2: 'TOTAL :-', cr: Math.abs(tr.tDb) }));
      (q.report === 1 ? t3 : t2).push(blank(), put({ p1: 'GROSS LOSS(B\\F):', db: gl }), blank());
    } else if (tr.tDb < tr.tCr) {
      gp = Math.abs(tr.tCr) - tr.tDb;
      t2.push(put({ p1: q.ratio && sale ? `GROSS PROFIT : [GP. RATIO: ${ratio(gp, sale)}%]` : 'GROSS PROFIT :-', db: gp }), blank(), put({ p1: 'TOTAL :-', db: Math.abs(tr.tCr), p2: 'TOTAL :-', cr: Math.abs(tr.tCr) }));
      (q.report === 1 ? t3 : t2).push(blank(), put({ p2: 'GROSS PROFIT(B\\F):', cr: gp }), blank());
    }
  }
  let rows: Row[];
  let net: { kind: 'NET PROFIT' | 'NET LOSS' | null; amount: number } = { kind: null, amount: 0 };
  if (q.report === 0) rows = t2;
  else {
    const pl = await part(['NET EXPENSE', 'NET INCOME']);
    t3.push(...pl.rows);
    const db = pl.tDb + gl, cr = pl.tCr + gp;
    if (db > cr) {
      net = { kind: 'NET LOSS', amount: Math.abs(db) - cr };
      t3.push(put({ p2: q.ratio && sale ? `NET LOSS : [NL. RATIO: ${ratio(net.amount, sale)}%]` : 'NET LOSS :-', cr: net.amount }), blank(), put({ p1: 'TOTAL :-', db: Math.abs(db), p2: 'TOTAL :-', cr: Math.abs(db) }));
    } else if (db < cr) {
      net = { kind: 'NET PROFIT', amount: Math.abs(cr) - db };
      t3.push(put({ p1: q.ratio && sale ? `NET PROFIT : [NP. RATIO: ${ratio(net.amount, sale)}%]` : 'NET PROFIT :-', db: net.amount }), blank(), put({ p1: 'TOTAL :-', db: Math.abs(cr), p2: 'TOTAL :-', cr: Math.abs(cr) }));
    }
    rows = q.report === 1 ? t3 : [...t2, ...t3];
  }
  // the amounts as the old report shows them: without sign (Db / Cr words when asked)
  const show = (v: number | null, dbSide: boolean) => v === null ? null : q.words ? indian(Math.abs(v)) + (q.headWise ? (v < 0 ? ' CR' : ' DB') : dbSide ? ' DB' : ' CR') : indian(Math.abs(v));
  return { from: q.from, to: q.to, report: q.report, closing: q.closing, gross: gp ? { kind: 'GROSS PROFIT', amount: r2(gp) } : gl ? { kind: 'GROSS LOSS', amount: r2(gl) } : null, net: net.kind ? { kind: net.kind, amount: r2(net.amount) } : null,
    rows: rows.map((r) => ({ ...r, db: show(r.db, true), cr: show(r.cr, false), stockDb: r.dbGroup === 42, stockCr: r.crGroup === 42 })) };
}

export const bsQuery = base.extend({ onlyOpening: flag, groupSummary: flag, headWise: flag, words: flag, closing: z.coerce.number().min(0).default(0) });

/** old BalanceSheetDetail: the liabilities (credit balances) on the left, the assets (debit balances) on the right, the
 *  profit or loss of the period (what does not balance) under the smaller side */
export async function balanceSheet(ctx: Ctx, raw: unknown) {
  const q = bsQuery.parse(raw);
  const cos = await companiesOf(ctx, q.companies);
  await keepClosing(ctx, q.from, q.to, q.closing);
  const to = q.onlyOpening ? dayBefore(q.from) : q.to;
  const list = await sums(ctx, cos, ['BALANCE SHEET'], null, to, false);
  const cs = await closingAccounts(ctx, q.closing);
  if (cs && !q.onlyOpening) {
    const hit = list.find((x) => x.acc.id === cs.bs.id); if (hit) hit.amt += cs.amount; else list.push({ acc: cs.bs, opn: 0, amt: cs.amount });
  }
  for (const x of list) x.amt = r2(x.amt);
  const groups = (() => { const m = new Map<number, Acc>(); for (const x of list) m.set(x.acc.gid, x.acc); return [...m.values()].sort(byGroup); })();
  let d: { rows: Side; total: number }, c: { rows: Side; total: number };
  let tDb: number, tCr: number;
  const accSide = (keep: (a: number, acc: Acc) => boolean, ftype: 'GD' | 'GC') => {
    if (q.groupSummary) {
      // a line a group, by GR_Position
      const m = new Map<number, { g: Acc; amt: number }>();
      for (const x of list) { if (!keep(x.amt, x.acc)) continue; const e = m.get(x.acc.gid) ?? { g: x.acc, amt: 0 }; e.amt += x.amt; m.set(x.acc.gid, e); }
      const rows: Side = [...m.values()].sort((a, b) => byGroup(a.g, b.g)).map((e) => ({ name: e.g.gname, amt: e.amt, ftype, group: e.g.gid }));
      return { rows, total: rows.reduce((s, r) => s + (r.amt ?? 0), 0) };
    }
    const rows: Side = []; let total = 0;
    for (const g of groups) {
      const lines = list.filter((x) => x.acc.gid === g.gid && Math.round(x.amt * 100) !== 0 && keep(x.amt, x.acc)).sort((a, b) => byName(a.acc.name, b.acc.name));
      if (!lines.length) continue;
      rows.push({ name: g.gname, amt: null, ftype });
      let gt = 0;
      for (const l of lines) { rows.push({ name: l.acc.name, amt: l.amt, id: l.acc.id, code: l.acc.code, group: l.acc.mainGroup, ftype: ftype === 'GD' ? 'D' : 'C' }); gt += l.amt; }
      total += gt; rows.push({ name: 'Total :-', amt: gt }); rows.push({ name: null, amt: null });
    }
    return { rows, total };
  };
  if (q.headWise) {
    d = accSide((_a, acc) => acc.def === 'D', 'GD'); c = accSide((_a, acc) => acc.def === 'C', 'GC');
    const amts = [...d.rows, ...c.rows].filter((r) => r.name !== 'Total :-' && r.amt !== null && (q.groupSummary || r.id)).map((r) => r.amt!);
    tCr = amts.filter((x) => x < 0).reduce((s, x) => s + x, 0); tDb = amts.filter((x) => x > 0).reduce((s, x) => s + x, 0);
  } else {
    d = accSide((a) => a > 0, 'GD'); c = accSide((a) => a < 0, 'GC');
    tDb = d.total; tCr = c.total;
  }
  // the left side is the credit list, the right the debit list
  const rows: Row[] = [];
  for (let i = 0; i < Math.max(d.rows.length, c.rows.length); i++) {
    const a = c.rows[i], b = d.rows[i];
    rows.push({ p1: a?.name ?? null, db: a?.amt ?? null, p2: b?.name ?? null, cr: b?.amt ?? null,
      ftype: b?.ftype === 'GD' && a?.ftype === 'GC' ? 'GDGC' : b?.ftype === 'GD' ? 'GD' : a?.ftype === 'GC' ? 'GC' : null,
      dbId: a?.id ?? null, crId: b?.id ?? null, dbGroup: a?.group ?? null, crGroup: b?.group ?? null });
  }
  const fmt = (v: number | null) => (v === null ? null : q.words ? indian(Math.abs(v)) + (v > 0 ? ' DB' : ' CR') : indian(v));
  const out = rows.map((r) => ({ ...r, db: fmt(r.db), cr: fmt(r.cr), stockDb: r.dbGroup === 42, stockCr: r.crGroup === 42 }));
  tDb = r2(Math.abs(tDb)); tCr = r2(Math.abs(tCr));
  let result: { kind: string; amount: number } | null = null;
  const line = (o: Partial<typeof out[number]>) => ({ ...blank(), ...o, stockDb: false, stockCr: false }) as typeof out[number];
  if (tCr !== 0 && tDb !== 0) {
    if (tDb > tCr) {
      result = { kind: 'PROFIT FOR THE PERIOD', amount: r2(tDb - tCr) };
      out.push(line({}), line({ p1: 'PROFIT FOR THE PERIOD :-', db: indian(tDb - tCr) + ' CR' }), line({}), line({ p1: 'Total :-', db: indian(tDb) + ' CR', p2: 'Total :-', cr: indian(tDb) + ' DB' }), line({}));
    } else if (tDb < tCr) {
      result = { kind: 'LOSS FOR THE PERIOD', amount: r2(tCr - tDb) };
      out.push(line({}), line({ p2: 'LOSS FOR THE PERIOD :-', cr: indian(tCr - tDb) + ' DB' }), line({}), line({ p1: 'Total :-', db: indian(tCr) + ' CR', p2: 'Total :-', cr: indian(tCr) + ' DB' }), line({}));
    } else {
      out.push(line({}), line({}), line({}), line({ p1: 'Total :-', db: indian(tCr), p2: 'Total :-', cr: indian(tCr) }), line({}));
    }
  }
  return { from: q.from, to, closing: q.closing, totalDebit: tDb, totalCredit: tCr, result, rows: out };
}

/** the period the report opens on (old FromPeriod / ToPeriod: the year selected) */
export async function defaults(ctx: Ctx) {
  const fy = await loadFy(ctx);
  const list = await ctx.db.select({ id: companies.id, name: companies.name, mc: companies.masterCompanyId }).from(companies)
    .innerJoin(userCompanies, and(eq(userCompanies.companyId, companies.id), eq(userCompanies.userId, ctx.userId)));
  return { from: fy.startDate, to: fy.endDate, companies: list.filter((c) => (c.mc ?? c.id) === ctx.mcId).map((c) => ({ id: c.id, name: c.name })), companyId: ctx.companyId };
}
