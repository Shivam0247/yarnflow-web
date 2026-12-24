import { holds, memo } from '../lib/cache.js';
import type { Tx } from '../db/index.js';
/**
 * Reports built straight from ledger_entries / stock_entries / vouchers:
 * ledger, trial balance, profit & loss, balance sheet, outstanding & ageing,
 * stock summary / ledger, GSTR-1, GSTR-3B, dashboard.
 */
import { and, eq, sql } from 'drizzle-orm';
import { accountGroups, accounts, auditLogs, users } from '../db/schema.js';
import { addDays, daysBetween, today } from '../lib/dates.js';
import { notFound } from '../lib/errors.js';
import { r2, r3, sum } from '../lib/money.js';
import type { Ctx } from './context.js';
import { BILL_SQL } from './types.js';
import { billInPeriod, pendingSql, settledSql } from './bills.js';
import { loadFy } from './documents.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0);

/* ------------------------------------------------------------------ ledger */
export async function ledger(ctx: Ctx, accountId: number, from?: string, to?: string) {
  const fy = await loadFy(ctx);
  from ??= fy.startDate;
  to ??= fy.endDate;
  const [acc] = await ctx.db.select().from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.companyId, ctx.mcId)));
  if (!acc) throw notFound('Account');
  const [grp] = await ctx.db.select().from(accountGroups).where(eq(accountGroups.id, acc.groupId));
  const before = await ctx.db.execute<{ b: string }>(sql`select coalesce(sum(debit - credit),0) as b from ledger_entries where company_id = ${ctx.companyId} and ledger_period = ${ctx.period} and account_id = ${accountId} and date < ${from}`);
  const opening = r2((acc.openingType === 'DR' ? acc.openingBalance : -acc.openingBalance) + N(before.rows[0].b));
  const rows = await ctx.db.execute(sql`
    select e.id, e.date, e.debit, e.credit, e.narration, v.id as "voucherId", v.type, v.number, v.ref_no as "refNo", v.total_qty as qty,
      (select string_agg(distinct a2.name, ', ') from ledger_entries e2 join accounts a2 on a2.id = e2.account_id
        where e2.voucher_id = e.voucher_id and e2.account_id <> e.account_id
          and sign(e2.debit - e2.credit) <> sign(e.debit - e.credit)) as against
    from ledger_entries e join vouchers v on v.id = e.voucher_id
    where e.account_id = ${accountId} and e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.date between ${from} and ${to}
    order by e.date, v.id, e.id`);
  let bal = opening;
  const entries = rows.rows.map((r: Row) => {
    bal = r2(bal + N(r.debit) - N(r.credit));
    return { ...r, debit: N(r.debit), credit: N(r.credit), qty: N(r.qty), balance: Math.abs(bal), balanceType: bal >= 0 ? 'DR' : 'CR' };
  });
  const dr = r2(sum(entries, (e) => e.debit));
  const cr = r2(sum(entries, (e) => e.credit));
  return {
    account: { id: acc.id, name: acc.name, code: acc.code, groupName: grp?.name, gstin: acc.gstin, city: acc.city, creditLimit: acc.creditLimit, creditDays: acc.creditDays, brokerId: acc.brokerId, status: acc.status },
    from, to,
    opening: Math.abs(opening), openingType: opening >= 0 ? 'DR' : 'CR',
    entries,
    totalDebit: dr, totalCredit: cr,
    closing: Math.abs(r2(opening + dr - cr)), closingType: opening + dr - cr >= 0 ? 'DR' : 'CR'
  };
}

/* ----------------------------------------------------------- balances */
async function balances(ctx: Ctx, upto: string, from?: string) {
  // opening balance of every account + movements (from..upto). P&L accounts use only the period.
  const res = await ctx.db.execute(sql`
    select a.id, a.name, a.code, a.kind, a.group_id as "groupId", g.nature, g.affects_gross_profit as gp, g.name as "groupName",
      case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end as opening,
      coalesce((select sum(debit - credit) from ledger_entries e where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.account_id = a.id and e.date <= ${upto}
        ${from ? sql`and e.date >= ${from}` : sql``}), 0) as movement,
      coalesce((select sum(debit) from ledger_entries e where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.account_id = a.id and e.date <= ${upto} ${from ? sql`and e.date >= ${from}` : sql``}), 0) as dr,
      coalesce((select sum(credit) from ledger_entries e where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.account_id = a.id and e.date <= ${upto} ${from ? sql`and e.date >= ${from}` : sql``}), 0) as cr
    from accounts a join account_groups g on g.id = a.group_id
    where a.company_id = ${ctx.mcId}`);
  return res.rows.map((r: Row) => {
    const pl = r.nature === 'INCOME' || r.nature === 'EXPENSE';
    const opening = pl ? 0 : N(r.opening);
    return { ...r, opening, debit: N(r.dr), credit: N(r.cr), closing: r2(opening + N(r.movement)) } as Row & { closing: number; opening: number; debit: number; credit: number; nature: string; groupId: number };
  });
}

async function groupTree(ctx: Ctx) {
  const gs = await ctx.db.select().from(accountGroups).where(eq(accountGroups.companyId, ctx.mcId)).orderBy(accountGroups.sortOrder);
  const top = (id: number): typeof gs[number] => {
    let g = gs.find((x) => x.id === id)!;
    while (g.parentId) g = gs.find((x) => x.id === g.parentId)!;
    return g;
  };
  return { gs, top };
}

export async function trialBalance(ctx: Ctx, asOn?: string) {
  const fy = await loadFy(ctx);
  asOn ??= fy.endDate;
  const bals = (await balances(ctx, asOn)).filter((b) => b.closing !== 0 || b.debit || b.credit);
  const { gs, top } = await groupTree(ctx);
  const rows = bals.map((b) => ({ id: b.id, name: b.name, groupName: b.groupName, primaryGroup: top(b.groupId).name, nature: b.nature, debit: b.closing > 0 ? b.closing : 0, credit: b.closing < 0 ? -b.closing : 0 }));
  const groups = gs.filter((g) => !g.parentId).map((g) => {
    const mine = rows.filter((r) => r.primaryGroup === g.name);
    return { name: g.name, nature: g.nature, debit: r2(sum(mine, (r) => r.debit)), credit: r2(sum(mine, (r) => r.credit)), accounts: mine };
  }).filter((g) => g.accounts.length);
  const openingStock = r2((await stockValue(ctx, addDays(fy.startDate, -1))) + (await openingVoucherStock(ctx, fy.startDate, asOn)));
  if (openingStock) groups.push({ name: 'Opening stock', nature: 'ASSET', debit: openingStock, credit: 0, accounts: [] });
  const totalDebit = r2(sum(groups, (g) => g.debit));
  const totalCredit = r2(sum(groups, (g) => g.credit));
  return { asOn, openingStock, groups, totalDebit, totalCredit, difference: r2(totalDebit - totalCredit) };
}

/* -------------------------------------------------------------- stock value */
export async function stockValue(ctx: Ctx, upto: string) {
  // weighted average purchase rate × closing qty, per item+lot+grade
  const res = await ctx.db.execute(sql`
    select item_id, lot_no, grade, sum(qty_in - qty_out) as qty,
      case when sum(qty_in) > 0 then sum(case when qty_in > 0 then value else 0 end) / nullif(sum(qty_in),0) else 0 end as rate
    from stock_entries where company_id = ${ctx.companyId} and date <= ${upto}
    group by item_id, lot_no, grade`);
  return r2(sum(res.rows as Row[], (r) => Math.max(0, N(r.qty)) * N(r.rate)));
}

/** value brought in by "Opening stock" vouchers (not a purchase) */
async function openingVoucherStock(ctx: Ctx, from: string, to: string) {
  const r = await ctx.db.execute(sql`
    select coalesce(sum(s.value),0) as v from stock_entries s join vouchers v on v.id = s.voucher_id
    where s.company_id = ${ctx.companyId} and v.type = 'OPENING_STOCK' and s.date between ${from} and ${to}`);
  return N((r.rows[0] as Row).v);
}

export async function profitLoss(ctx: Ctx, from?: string, to?: string) {
  const fy = await loadFy(ctx);
  from ??= fy.startDate;
  to ??= fy.endDate;
  const bals = (await balances(ctx, to, from)).filter((b) => b.nature === 'INCOME' || b.nature === 'EXPENSE');
  const { top } = await groupTree(ctx);
  const openingStock = r2((await stockValue(ctx, addDays(from, -1))) + (await openingVoucherStock(ctx, from, to)));
  const closingStock = await stockValue(ctx, to);
  const line = (b: Row & { closing: number; groupId: number }) => ({ id: b.id, name: b.name, group: top(b.groupId).name, amount: r2(b.nature === 'INCOME' ? -b.closing : b.closing) });
  const tradingInc = bals.filter((b) => b.nature === 'INCOME' && b.gp).map(line).filter((l) => l.amount);
  const tradingExp = bals.filter((b) => b.nature === 'EXPENSE' && b.gp).map(line).filter((l) => l.amount);
  const indirectInc = bals.filter((b) => b.nature === 'INCOME' && !b.gp).map(line).filter((l) => l.amount);
  const indirectExp = bals.filter((b) => b.nature === 'EXPENSE' && !b.gp).map(line).filter((l) => l.amount);
  const grossProfit = r2(sum(tradingInc, (l) => l.amount) + closingStock - openingStock - sum(tradingExp, (l) => l.amount));
  const netProfit = r2(grossProfit + sum(indirectInc, (l) => l.amount) - sum(indirectExp, (l) => l.amount));
  return { from, to, openingStock, closingStock, trading: { income: tradingInc, expense: tradingExp }, grossProfit, indirect: { income: indirectInc, expense: indirectExp }, netProfit };
}

export async function balanceSheet(ctx: Ctx, asOn?: string) {
  const fy = await loadFy(ctx);
  asOn ??= fy.endDate;
  const bals = (await balances(ctx, asOn)).filter((b) => b.nature === 'ASSET' || b.nature === 'LIABILITY');
  const { gs, top } = await groupTree(ctx);
  const pl = await profitLoss(ctx, fy.startDate, asOn);
  const side = (nature: string, signFlip: number) =>
    gs.filter((g) => !g.parentId && g.nature === nature).map((g) => {
      const mine = bals.filter((b) => top(b.groupId).id === g.id && b.closing !== 0).map((b) => ({ id: b.id, name: b.name, amount: r2(b.closing * signFlip) }));
      return { name: g.name, amount: r2(sum(mine, (m) => m.amount)), accounts: mine };
    }).filter((g) => g.accounts.length || g.amount);
  const assets = side('ASSET', 1);
  const liabilities = side('LIABILITY', -1);
  assets.push({ name: 'Closing stock', amount: pl.closingStock, accounts: [] });
  liabilities.push({ name: 'Profit & loss A/c', amount: pl.netProfit, accounts: [] });
  const totalAssets = r2(sum(assets, (a) => a.amount));
  const totalLiabilities = r2(sum(liabilities, (a) => a.amount));
  // opening stock (if any) is part of capital in opening balances; any residue is shown as difference
  return { asOn, assets, liabilities, totalAssets, totalLiabilities, difference: r2(totalAssets - totalLiabilities) };
}

/* ------------------------------------------------------- outstanding / ageing */
export type OutGroup = 'party' | 'group' | 'partyGroup' | 'salesPerson' | 'collectionPerson' | 'broker' | 'city' | 'area' | 'state';
export interface OutOpts {
  asOn?: string;
  partyId?: number;
  /** several parties at once (the apps' "all firms"): the same as asking for each alone, in one pass */
  partyIds?: number[];
  groupBy?: OutGroup;
  /** ageing measured from the bill date (default) or the due date */
  basis?: 'bill' | 'due';
  /** bucket upper limits in days, e.g. [30, 60, 90, 180] → 0-30, 31-60, 61-90, 91-180, 180+ */
  buckets?: number[];
  overdueOnly?: boolean;
  groupId?: number;
  brokerId?: number;
  salesPersonId?: number;
  collectionPersonId?: number;
  /** every party of one party group (old Mistry) */
  partyGroupId?: number;
  minDays?: number;
}

/**
 * Bill-wise outstanding with ageing, summarised by any party attribute.
 * `net` per party is the ledger balance; `onAccount` is what is not tied to
 * bills (opening balance, advances, unadjusted receipts / notes).
 */
/** the whole outstanding of one side as on a date, shared by the dashboard and the Manage Desk until the next save
 *  (callers only read it: the rows must not be changed) */
export const outstandingAsOn = (ctx: Ctx, side: 'receivable' | 'payable', asOn: string) =>
  memo(`os|${ctx.companyId}|${ctx.mcId}|${ctx.period}|${side}|${asOn}`, 600_000, () => outstanding(ctx, side, { asOn }));
export async function outstanding(ctx: Ctx, side: 'receivable' | 'payable', opts: OutOpts = {}) {
  const asOn = opts.asOn ?? today();
  // the parties asked for (one, or several), as an id list for each of the queries below; none = every party
  const only = opts.partyIds?.length ? [...new Set(opts.partyIds.map(Number))] : opts.partyId ? [Number(opts.partyId)] : null;
  const inOnly = (col: string) => (only ? sql.raw(`and ${col} in (${only.join(',')})`) : sql``);
  const limits = (opts.buckets?.length ? [...opts.buckets] : [30, 60, 90, 180]).sort((a, b) => a - b);
  const labels = limits.map((l, i) => `${i === 0 ? 0 : limits[i - 1] + 1}–${l} days`).concat(`${limits.at(-1)}+ days`);
  const bucketOf = (d: number) => {
    const k = limits.findIndex((l) => d <= l);
    return k < 0 ? limits.length : k;
  };
  const filters = sql.join([
    inOnly('v.party_id'),
    opts.groupId ? sql`and p.group_id = ${opts.groupId}` : sql``,
    opts.brokerId ? sql`and coalesce(v.broker_id, p.broker_id) = ${opts.brokerId}` : sql``,
    opts.salesPersonId ? sql`and coalesce(v.sales_person_id, p.sales_person_id) = ${opts.salesPersonId}` : sql``,
    opts.collectionPersonId ? sql`and p.collection_person_id = ${opts.collectionPersonId}` : sql``,
    opts.partyGroupId ? sql`and p.party_group_id = ${opts.partyGroupId}` : sql``
  ], sql` `);
  const res = await ctx.db.execute(sql`
    select v.id, v.type, v.number, v.date, v.due_date as "dueDate", v.net_amount as net, v.tds_amount as tds, v.party_id as "partyId",
      v.total_qty as qty, p.name as "partyName", p.city, p.area, p.state, p.mobile, p.credit_limit as "creditLimit", p.credit_days as "creditDays",
      p.interest_rate as "interestRate", g.id as "groupId", g.name as "groupName", pg.name as "partyGroupName",
      coalesce(b.name, pb.name) as "brokerName", coalesce(sp.name, psp.name) as "salesPersonName", cp.name as "collectionPersonName",
      ${pendingSql(ctx, 'v', { asOn })} as pending
    from vouchers v join accounts p on p.id = v.party_id join account_groups g on g.id = p.group_id
      left join persons pg on pg.id = p.party_group_id
      left join persons b on b.id = v.broker_id left join persons pb on pb.id = p.broker_id
      left join persons sp on sp.id = v.sales_person_id left join persons psp on psp.id = p.sales_person_id
      left join persons cp on cp.id = p.collection_person_id
    where v.company_id = ${ctx.companyId} and ${sql.raw(BILL_SQL[side])} and ${billInPeriod(ctx)} and v.status <> 'CANCELLED' and v.date <= ${asOn} ${filters}
      and ${pendingSql(ctx, 'v', { asOn })} > 0.005
    order by p.name, v.date, v.id`);
  // the old OutStandingView also lists, on the supplier side, the debit notes (rate difference) and purchase returns
  // not yet adjusted, as minus amounts (DBNT on a creditor: -JV amount; PURRTN: -net)
  // a supplier debit note's value: what it took off the supplier's account (its party debit in the books)
  // (the note's amount, as the old Jv_Amt; a note made here without one: its party debit in the books)
  const dnValue = sql`coalesce(nullif(v.amount, 0), (select sum(e.debit - e.credit) from ledger_entries e where e.voucher_id = v.id and e.account_id = v.party_id), 0)`;
  const minus = side !== 'payable' ? { rows: [] as Row[] } : await ctx.db.execute(sql`
    select v.id, v.type, v.number, v.date, v.due_date as "dueDate", case when v.type = 'PURCHASE_RETURN' then v.net_amount else ${dnValue} end as net, v.tds_amount as tds, v.party_id as "partyId",
      v.total_qty as qty, p.name as "partyName", p.city, p.area, p.state, p.mobile, p.credit_limit as "creditLimit", p.credit_days as "creditDays",
      p.interest_rate as "interestRate", g.id as "groupId", g.name as "groupName", pg.name as "partyGroupName",
      coalesce(b.name, pb.name) as "brokerName", coalesce(sp.name, psp.name) as "salesPersonName", cp.name as "collectionPersonName",
      -(case when v.type = 'PURCHASE_RETURN' then v.net_amount + ${settledSql(ctx, 'v', { asOn })}
        else ${dnValue} - ${settledSql(ctx, 'v', { asOn })} - coalesce((select sum(a.amount) from bill_allocations a where a.voucher_id = v.id and a.ledger_period = ${ctx.period} and (a.date is null or a.date <= ${asOn})), 0) end) as pending
    from vouchers v join accounts p on p.id = v.party_id join account_groups g on g.id = p.group_id
      left join persons pg on pg.id = p.party_group_id
      left join persons b on b.id = v.broker_id left join persons pb on pb.id = p.broker_id
      left join persons sp on sp.id = v.sales_person_id left join persons psp on psp.id = p.sales_person_id
      left join persons cp on cp.id = p.collection_person_id
    where v.company_id = ${ctx.companyId} and (v.type = 'PURCHASE_RETURN' or (v.type = 'DEBIT_NOTE' and p.kind = 'SUPPLIER'))
      and ${billInPeriod(ctx)} and v.status <> 'CANCELLED' and v.date <= ${asOn} ${filters}
    order by p.name, v.date, v.id`);
  let bills = [...res.rows, ...minus.rows.filter((r: Row) => Math.abs(N(r.pending)) > 0.005).map((r: Row) => ({ ...r, net: -N(r.net) }))]
    .map((r: Row) => {
      const days = daysBetween(r.date as string, asOn);
      const overdueDays = Math.max(0, daysBetween(((r.dueDate as string) ?? (r.date as string)), asOn));
      const ageDays = opts.basis === 'due' ? overdueDays : days;
      return { ...r, qty: N(r.qty), net: N(r.net), tds: N(r.tds), pending: r2(N(r.pending)), creditLimit: N(r.creditLimit), days, overdueDays, ageDays, bucket: bucketOf(ageDays), partyId: Number(r.partyId), partyName: String(r.partyName), interestRate: N(r.interestRate) } as Row & {
        partyId: number; partyName: string; net: number; pending: number; days: number; overdueDays: number; ageDays: number; bucket: number; creditLimit: number; interestRate: unknown;
      };
    })
    .filter((b) => Math.abs(b.pending) > 0.005)
    .sort((a, b) => a.partyName.localeCompare(b.partyName) || String(a.date).localeCompare(String(b.date)));
  if (opts.overdueOnly) bills = bills.filter((b) => b.overdueDays > 0 && b.pending > 0);
  if (opts.minDays) bills = bills.filter((b) => b.ageDays >= opts.minDays!);

  // party ledger balances (as on) → on-account part
  const partyIds = [...new Set(bills.map((b) => b.partyId))];
  const extraParties = await ctx.db.execute(sql`
    select a.id from accounts a join account_groups g on g.id = a.group_id
    where a.company_id = ${ctx.mcId} and g.show_in_outstanding = true and g.nature = ${side === 'receivable' ? 'ASSET' : 'LIABILITY'}
      ${inOnly('a.id')} ${opts.groupId ? sql`and a.group_id = ${opts.groupId}` : sql``}
      ${opts.partyGroupId ? sql`and a.party_group_id = ${opts.partyGroupId}` : sql``}`);
  const sign = side === 'receivable' ? 1 : -1;
  const balRows = await ctx.db.execute(sql`
    select a.id, a.name, a.city, a.area, a.state, a.credit_limit as "creditLimit", a.credit_days as "creditDays", g.name as "groupName", pg.name as "partyGroupName",
      pb.name as "brokerName", psp.name as "salesPersonName", cp.name as "collectionPersonName",
      (case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end)
        + coalesce(lb.bal, 0) as bal
    from accounts a join account_groups g on g.id = a.group_id left join persons pg on pg.id = a.party_group_id
      left join (select e.account_id, sum(e.debit - e.credit) as bal from ledger_entries e
                 where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.date <= ${asOn} group by e.account_id) lb on lb.account_id = a.id
      left join persons pb on pb.id = a.broker_id left join persons psp on psp.id = a.sales_person_id left join persons cp on cp.id = a.collection_person_id
    where a.company_id = ${ctx.mcId} and a.id in ${sql.raw('(' + [0, ...partyIds, ...extraParties.rows.map((r: Row) => Number(r.id))].join(',') + ')')}
      ${opts.brokerId ? sql`and a.broker_id = ${opts.brokerId}` : sql``} ${opts.salesPersonId ? sql`and a.sales_person_id = ${opts.salesPersonId}` : sql``}
      ${opts.collectionPersonId ? sql`and a.collection_person_id = ${opts.collectionPersonId}` : sql``}
      ${opts.partyGroupId ? sql`and a.party_group_id = ${opts.partyGroupId}` : sql``}`);

  type P = { partyId: number; partyName: string; city: unknown; area: unknown; state: unknown; groupName: unknown; partyGroupName: unknown; brokerName: unknown; salesPersonName: unknown; collectionPersonName: unknown;
    creditLimit: number; creditDays: unknown; billsPending: number; overdue: number; onAccount: number; net: number; buckets: number[]; bills: number; maxDays: number; overLimit: boolean };
  const parties = new Map<number, P>();
  for (const r of balRows.rows as Row[]) {
    const net = r2(N(r.bal) * sign);
    parties.set(Number(r.id), { partyId: Number(r.id), partyName: r.name as string, city: r.city, area: r.area, state: r.state, groupName: r.groupName, partyGroupName: r.partyGroupName ?? r.name, brokerName: r.brokerName, salesPersonName: r.salesPersonName, collectionPersonName: r.collectionPersonName,
      creditLimit: N(r.creditLimit), creditDays: r.creditDays, billsPending: 0, overdue: 0, onAccount: 0, net, buckets: labels.map(() => 0), bills: 0, maxDays: 0, overLimit: false });
  }
  for (const b of bills) {
    const p = parties.get(b.partyId);
    if (!p) continue;
    p.billsPending = r2(p.billsPending + b.pending);
    if (b.overdueDays > 0 && b.pending > 0) p.overdue = r2(p.overdue + b.pending);
    p.buckets[b.bucket] = r2(p.buckets[b.bucket] + b.pending);
    p.bills += 1;
    p.maxDays = Math.max(p.maxDays, b.ageDays);
  }
  // one party asked for (a party's outstanding, the apps): only its own last payment and mobile are read
  const onlyParty = inOnly('party_id');
  const lastPay = await ctx.db.execute(sql`select party_id as id, max(date) as d from vouchers where company_id = ${ctx.companyId} and type = ${side === 'receivable' ? 'RECEIPT' : 'PAYMENT'} and status <> 'CANCELLED' and date <= ${asOn} ${onlyParty} group by party_id`);
  const lastMap = new Map(lastPay.rows.map((r: Row) => [Number(r.id), r.d as string]));
  // parties are kept by the group's main company (shared by all its companies)
  const mob = await ctx.db.execute(sql`select id, mobile from accounts where company_id = ${ctx.mcId} and mobile is not null ${inOnly('id')}`);
  const mobMap = new Map(mob.rows.map((r: Row) => [Number(r.id), r.mobile as string]));
  let list = [...parties.values()].map((p) => ({ ...p, onAccount: r2(p.net - p.billsPending), overLimit: p.creditLimit > 0 && p.net > p.creditLimit, lastPayment: lastMap.get(p.partyId) ?? null, mobile: mobMap.get(p.partyId) ?? null }));
  list = list.filter((p) => Math.abs(p.net) > 0.005 || p.billsPending > 0.005);
  if (opts.overdueOnly || opts.minDays) list = list.filter((p) => p.billsPending > 0.005);
  list.sort((a, b) => b.net - a.net);

  const keyOf: Record<OutGroup, (p: P) => unknown> = {
    party: (p) => p.partyName, group: (p) => p.groupName, partyGroup: (p) => p.partyGroupName, salesPerson: (p) => p.salesPersonName, collectionPerson: (p) => p.collectionPersonName,
    broker: (p) => p.brokerName, city: (p) => p.city, area: (p) => p.area, state: (p) => p.state
  };
  const groupBy = opts.groupBy ?? 'party';
  const gmap = new Map<string, { key: string; net: number; billsPending: number; overdue: number; onAccount: number; buckets: number[]; parties: typeof list; bills: number }>();
  for (const p of list) {
    const key = String(keyOf[groupBy](p) ?? '(not set)');
    const g = gmap.get(key) ?? { key, net: 0, billsPending: 0, overdue: 0, onAccount: 0, buckets: labels.map(() => 0), parties: [], bills: 0 };
    g.net = r2(g.net + p.net);
    g.billsPending = r2(g.billsPending + p.billsPending);
    g.overdue = r2(g.overdue + p.overdue);
    g.onAccount = r2(g.onAccount + p.onAccount);
    g.buckets = g.buckets.map((x, i) => r2(x + p.buckets[i]));
    g.bills += p.bills;
    g.parties.push(p);
    gmap.set(key, g);
  }
  const groups = [...gmap.values()].sort((a, b) => b.net - a.net);
  const totals = {
    net: r2(sum(list, (p) => p.net)),
    billsPending: r2(sum(list, (p) => p.billsPending)),
    overdue: r2(sum(list, (p) => p.overdue)),
    onAccount: r2(sum(list, (p) => p.onAccount)),
    buckets: labels.map((_, i) => r2(sum(list, (p) => p.buckets[i]))),
    parties: list.length,
    bills: bills.length,
    // backwards-compatible names used by the dashboard
    total: r2(sum(list, (p) => p.billsPending)),
    d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0
  };
  for (const b of bills) {
    const k = b.ageDays <= 30 ? 'd0_30' : b.ageDays <= 60 ? 'd31_60' : b.ageDays <= 90 ? 'd61_90' : 'd90p';
    totals[k] = r2(totals[k] + b.pending);
  }
  return { side, asOn, groupBy, basis: opts.basis ?? 'bill', bucketLabels: labels, totals, groups, parties: list.map((p) => ({ ...p, total: p.billsPending })), bills };
}

/* ------------------------------------------------------------------- stock */
export async function stockSummary(ctx: Ctx, opts: { itemId?: number; godownId?: number; asOn?: string; q?: string } = {}) {
  const asOn = opts.asOn ?? today();
  const res = await ctx.db.execute(sql`
    select s.item_id as "itemId", i.code as "itemCode", i.name as "itemName", i.description, i.type, i.hsn, i.min_stock as "minStock",
      max(s.brand) as brand, s.lot_no as "lotNo", s.grade, s.godown_id as "godownId", g.name as "godownName",
      sum(s.qty_in - s.qty_out) as qty, sum(s.pcs_in - s.pcs_out) as pcs,
      case when sum(s.qty_in) > 0 then sum(case when s.qty_in > 0 then s.value else 0 end) / nullif(sum(s.qty_in), 0) else 0 end as rate,
      min(s.date) filter (where s.qty_in > 0) as "firstIn"
    from stock_entries s join items i on i.id = s.item_id left join godowns g on g.id = s.godown_id
    where s.company_id = ${ctx.companyId} and s.date <= ${asOn}
      ${opts.itemId ? sql`and s.item_id = ${opts.itemId}` : sql``}
      ${opts.godownId ? sql`and s.godown_id = ${opts.godownId}` : sql``}
      ${opts.q ? sql`and (i.name ilike ${'%' + opts.q + '%'} or s.lot_no ilike ${'%' + opts.q + '%'})` : sql``}
    group by s.item_id, i.code, i.name, i.description, i.type, i.hsn, i.min_stock, s.lot_no, s.grade, s.godown_id, g.name
    having abs(sum(s.qty_in - s.qty_out)) > 0.0005
    order by i.name, s.lot_no`);
  // reserved = pending dispatch schedules for that item/lot/grade
  const reserved = await ctx.db.execute(sql`
    select l.item_id as "itemId", coalesce(l.lot_no,'') as lot, coalesce(l.grade,'') as grade,
      sum(l.qty - coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id where c.source_line_id = l.id and cv.type = 'SALE_BILL'), 0)) as q
    from voucher_lines l join vouchers v on v.id = l.voucher_id
    where v.company_id = ${ctx.companyId} and v.type = 'DISPATCH_SCHEDULE' and v.status in ('OPEN','PARTIAL')
    group by l.item_id, coalesce(l.lot_no,''), coalesce(l.grade,'')`);
  const rm = new Map(reserved.rows.map((r: Row) => [`${r.itemId}|${r.lot}|${r.grade}`, Math.max(0, N(r.q))]));
  const rows = res.rows.map((r: Row) => {
    const qty = r3(N(r.qty));
    const rate = r2(N(r.rate));
    const res = Math.min(qty, rm.get(`${r.itemId}|${r.lotNo ?? ''}|${r.grade ?? ''}`) ?? 0);
    return { ...r, qty, pcs: r3(N(r.pcs)), rate, value: r2(qty * rate), reserved: r3(res), free: r3(qty - res), ageDays: r.firstIn ? daysBetween(r.firstIn as string, asOn) : 0, minStock: N(r.minStock) };
  });
  return { asOn, rows, totals: { qty: r3(sum(rows, (r) => r.qty)), pcs: r3(sum(rows, (r) => r.pcs)), value: r2(sum(rows, (r) => r.value)), reserved: r3(sum(rows, (r) => r.reserved)) } };
}

export async function stockLedger(ctx: Ctx, itemId: number, from?: string, to?: string) {
  const fy = await loadFy(ctx);
  from ??= fy.startDate;
  to ??= fy.endDate;
  const open = await ctx.db.execute<{ q: string }>(sql`select coalesce(sum(qty_in - qty_out),0) as q from stock_entries where company_id = ${ctx.companyId} and item_id = ${itemId} and date < ${from}`);
  const res = await ctx.db.execute(sql`
    select s.date, s.qty_in as "qtyIn", s.qty_out as "qtyOut", s.pcs_in as "pcsIn", s.pcs_out as "pcsOut", s.lot_no as "lotNo", s.grade, s.brand, s.rate,
      g.name as "godownName", v.id as "voucherId", v.type, v.number, p.name as "partyName"
    from stock_entries s join vouchers v on v.id = s.voucher_id left join godowns g on g.id = s.godown_id left join accounts p on p.id = v.party_id
    where s.company_id = ${ctx.companyId} and s.item_id = ${itemId} and s.date between ${from} and ${to}
    order by s.date, s.id`);
  let bal = N(open.rows[0].q);
  const opening = r3(bal);
  const entries = res.rows.map((r: Row) => {
    bal = r3(bal + N(r.qtyIn) - N(r.qtyOut));
    return { ...r, qtyIn: N(r.qtyIn), qtyOut: N(r.qtyOut), pcsIn: N(r.pcsIn), pcsOut: N(r.pcsOut), rate: N(r.rate), balance: bal };
  });
  return { itemId, from, to, opening, entries, closing: bal };
}

/* --------------------------------------------------------------------- GST */
export async function gstr1(ctx: Ctx, from: string, to: string) {
  const inv = await ctx.db.execute(sql`
    select v.id, v.type, v.number, v.date, p.name as "partyName", p.gstin, v.place_of_supply as pos, v.reverse_charge as rc,
      v.taxable_amount as taxable, v.cgst_amount as cgst, v.sgst_amount as sgst, v.igst_amount as igst, v.net_amount as net, v.irn
    from vouchers v left join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and v.type in ('SALE_BILL','GENERAL_SALE','SALE_RETURN','GENERAL_SALE_RETURN') and v.date between ${from} and ${to}
    order by v.date, v.id`);
  const rows = inv.rows.map((r: Row) => ({ ...r, taxable: N(r.taxable), cgst: N(r.cgst), sgst: N(r.sgst), igst: N(r.igst), net: N(r.net) }) as Row & { taxable: number; cgst: number; sgst: number; igst: number; net: number });
  const b2b = rows.filter((r) => !['SALE_RETURN', 'GENERAL_SALE_RETURN'].includes(String(r.type)) && r.gstin);
  const b2c = rows.filter((r) => !['SALE_RETURN', 'GENERAL_SALE_RETURN'].includes(String(r.type)) && !r.gstin);
  const cdnr = rows.filter((r) => ['SALE_RETURN', 'GENERAL_SALE_RETURN'].includes(String(r.type)));
  const hsn = await ctx.db.execute(sql`
    select coalesce(l.hsn, i.hsn) as hsn, max(i.name) as description, l.unit,
      sum(case when v.type in ('SALE_RETURN', 'GENERAL_SALE_RETURN') then -l.qty else l.qty end) as qty,
      sum(case when v.type in ('SALE_RETURN', 'GENERAL_SALE_RETURN') then -l.taxable_amount else l.taxable_amount end) as taxable,
      sum(case when v.type in ('SALE_RETURN', 'GENERAL_SALE_RETURN') then -l.cgst_amount else l.cgst_amount end) as cgst,
      sum(case when v.type in ('SALE_RETURN', 'GENERAL_SALE_RETURN') then -l.sgst_amount else l.sgst_amount end) as sgst,
      sum(case when v.type in ('SALE_RETURN', 'GENERAL_SALE_RETURN') then -l.igst_amount else l.igst_amount end) as igst, l.gst_rate as rate
    from voucher_lines l join vouchers v on v.id = l.voucher_id left join items i on i.id = l.item_id
    where v.company_id = ${ctx.companyId} and v.type in ('SALE_BILL','GENERAL_SALE','SALE_RETURN','GENERAL_SALE_RETURN') and v.date between ${from} and ${to}
    group by coalesce(l.hsn, i.hsn), l.unit, l.gst_rate order by 1`);
  const tot = (list: Row[]) => ({ count: list.length, taxable: r2(sum(list, (r) => N(r.taxable))), cgst: r2(sum(list, (r) => N(r.cgst))), sgst: r2(sum(list, (r) => N(r.sgst))), igst: r2(sum(list, (r) => N(r.igst))) });
  return {
    from, to,
    b2b, b2c, cdnr,
    hsn: hsn.rows.map((r: Row) => ({ ...r, qty: r3(N(r.qty)), taxable: r2(N(r.taxable)), cgst: r2(N(r.cgst)), sgst: r2(N(r.sgst)), igst: r2(N(r.igst)), rate: N(r.rate) })),
    summary: { b2b: tot(b2b), b2c: tot(b2c), cdnr: tot(cdnr) }
  };
}

export async function gstr3b(ctx: Ctx, from: string, to: string) {
  const agg = async (types: string) => {
    const r = await ctx.db.execute(sql`
      select coalesce(sum(taxable_amount),0) as taxable, coalesce(sum(cgst_amount),0) as cgst, coalesce(sum(sgst_amount),0) as sgst, coalesce(sum(igst_amount),0) as igst
      from vouchers where company_id = ${ctx.companyId} and type in ${sql.raw(types)} and date between ${from} and ${to}`);
    const x = r.rows[0] as Row;
    return { taxable: r2(N(x.taxable)), cgst: r2(N(x.cgst)), sgst: r2(N(x.sgst)), igst: r2(N(x.igst)) };
  };
  const minus = (a: Awaited<ReturnType<typeof agg>>, b: Awaited<ReturnType<typeof agg>>) => ({ taxable: r2(a.taxable - b.taxable), cgst: r2(a.cgst - b.cgst), sgst: r2(a.sgst - b.sgst), igst: r2(a.igst - b.igst) });
  const outward = minus(await agg("('SALE_BILL','GENERAL_SALE')"), await agg("('SALE_RETURN','GENERAL_SALE_RETURN')"));
  const itc = minus(await agg("('PURCHASE_BILL','GENERAL_PURCHASE')"), await agg("('PURCHASE_RETURN','GENERAL_PURCHASE_RETURN')"));
  const payable = { cgst: r2(Math.max(0, outward.cgst - itc.cgst)), sgst: r2(Math.max(0, outward.sgst - itc.sgst)), igst: r2(Math.max(0, outward.igst - itc.igst)) };
  const tcs = await ctx.db.execute(sql`select coalesce(sum(tcs_amount),0) as t from vouchers where company_id = ${ctx.companyId} and type in ('SALE_BILL','GENERAL_SALE') and date between ${from} and ${to}`);
  const tds = await ctx.db.execute(sql`select coalesce(sum(tds_amount),0) as t from vouchers where company_id = ${ctx.companyId} and type = 'PURCHASE_BILL' and date between ${from} and ${to}`);
  return { from, to, outward, itc, payable, totalPayable: r2(payable.cgst + payable.sgst + payable.igst), tcsCollected: r2(N((tcs.rows[0] as Row).t)), tdsDeducted: r2(N((tds.rows[0] as Row).t)) };
}

/* --------------------------------------------------------------- dashboard */
/** the dashboard takes several seconds on the full data: the last answer is given at once and a fresh one is worked
 *  out in the background (after a save, or when older than 2 minutes) */
export function clearDashboardCache() { /* saves are noticed by the cache itself (lib/cache.ts) */ }
/** companies (with their year) whose dashboard was opened lately: kept worked out ahead, see warmDashboards */
const dashUsers = new Map<string, { ctx: Omit<Ctx, 'db'>; at: number }>();
export const dashKey = (ctx: Pick<Ctx, 'companyId' | 'fyId' | 'period'>, from?: string, to?: string) => 'dash|' + [ctx.companyId, ctx.fyId, ctx.period, from ?? '', to ?? ''].join('|');
export async function dashboard(ctx: Ctx, from?: string, to?: string): Promise<Awaited<ReturnType<typeof dashboardNow>>> {
  const { db: _db, ...rest } = ctx; dashUsers.set(ctx.companyId + '|' + ctx.fyId, { ctx: rest, at: Date.now() });
  return memo(dashKey(ctx, from, to), 120_000, () => dashboardNow(ctx, from, to), { swr: true });
}
/**
 * Keeps today's dashboard worked out ahead, so nobody waits for it after logging in: at start for the companies with
 * the most entries, then every few minutes for every company whose dashboard was opened in the last two days
 * (a new day, or a save, needs a fresh one). One at a time, so it never crowds out the people using the books.
 */
export async function warmDashboards(db: Tx, seed: Omit<Ctx, 'db'>[]) {
  const two = Date.now() - 48 * 3_600_000;
  const list = [...seed, ...[...dashUsers.values()].filter((u) => u.at > two).map((u) => u.ctx)];
  const seen = new Set<string>();
  for (const c of list) {
    const k = c.companyId + '|' + c.fyId; if (seen.has(k)) continue; seen.add(k);
    const t = today();
    if (holds(dashKey(c, t, t))) continue;
    try { await dashboard({ ...c, db } as Ctx, t, t); } catch { /* next round */ }
  }
}
async function dashboardNow(ctx: Ctx, from?: string, to?: string) {
  const fy = await loadFy(ctx);
  to ??= today() > fy.endDate ? fy.endDate : today();
  from ??= to;
  const sumOf = async (types: string, f = from!, t = to!) => {
    const r = await ctx.db.execute(sql`
      select coalesce(sum(net_amount),0) as amt, coalesce(sum(total_qty),0) as qty, coalesce(sum(total_pcs),0) as pcs, count(*) as n
      from vouchers where company_id = ${ctx.companyId} and type in ${sql.raw(types)} and date between ${f} and ${t}`);
    const x = r.rows[0] as Row;
    return { amount: r2(N(x.amt)), qty: r3(N(x.qty)), pcs: N(x.pcs), count: N(x.n) };
  };
  const cash = async (type: string) => {
    const r = await ctx.db.execute(sql`select coalesce(sum(amount),0) as a, count(*) as n from vouchers where company_id = ${ctx.companyId} and type = ${type} and date between ${from} and ${to}`);
    return { amount: r2(N((r.rows[0] as Row).a)), count: N((r.rows[0] as Row).n) };
  };
  const pendingOrders = async (type: string, consumer: string) => {
    const r = await ctx.db.execute(sql`
      select coalesce(sum(l.qty - coalesce((select sum(c.qty) from voucher_lines c join vouchers cv on cv.id = c.voucher_id
        where c.order_line_id = l.id and cv.type = ${consumer}), 0)), 0) as q, count(distinct v.id) as n
      from voucher_lines l join vouchers v on v.id = l.voucher_id
      where v.company_id = ${ctx.companyId} and v.type = ${type} and v.status in ('OPEN','PARTIAL') and coalesce(l.line_status,'') <> 'CLOSED'`);
    return { qty: r3(Math.max(0, N((r.rows[0] as Row).q))), count: N((r.rows[0] as Row).n) };
  };
  // every figure is independent: they are worked out side by side (the pool gives each its own connection)
  const [rec, pay, weekly, pipeline, recent, ewb, approvals, stock, irn, fySales, payDays, sales, purchase, salesReturn, purchaseReturn, receipts, payments, pso, ppo] = await Promise.all([
    outstandingAsOn(ctx, 'receivable', to),
    outstandingAsOn(ctx, 'payable', to),
    ctx.db.execute(sql`
    select to_char(date_trunc('week', date::timestamp), 'IYYY-IW') as wk, min(date) as start,
      sum(case when type in ('SALE_BILL','GENERAL_SALE') then net_amount else 0 end) as sales,
      sum(case when type in ('PURCHASE_BILL','GENERAL_PURCHASE') then net_amount else 0 end) as purchase
    from vouchers where company_id = ${ctx.companyId} and date between ${addDays(to, -83)} and ${to}
      and type in ('SALE_BILL','GENERAL_SALE','PURCHASE_BILL','GENERAL_PURCHASE')
    group by 1 order by 1`),
    ctx.db.execute(sql`
    select status, count(*) as n from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = 'SALES_ORDER' group by status`),
    ctx.db
      .select({ id: auditLogs.id, entity: auditLogs.entity, entityId: auditLogs.entityId, action: auditLogs.action, summary: auditLogs.summary, at: auditLogs.at, userName: users.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .where(eq(auditLogs.companyId, ctx.companyId))
      .orderBy(sql`${auditLogs.at} desc`)
      .limit(12),
    ctx.db.execute(sql`select count(*) as n from vouchers where company_id = ${ctx.companyId} and type = 'SALE_BILL' and ewb_status in ('PENDING','PARTB_PENDING')`),
    ctx.db.execute(sql`select count(*) as n from vouchers where company_id = ${ctx.companyId} and status in ('PENDING_APPROVAL','REJECTED') and status = 'PENDING_APPROVAL'`),
    stockSummary(ctx, { asOn: to }),
    ctx.db.execute(sql`select count(*) as n from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and irn is not null`),
    ctx.db.execute(sql`select coalesce(sum(net_amount),0) as a, count(distinct date) as d from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type in ('SALE_BILL','GENERAL_SALE')`),
    ctx.db.execute(sql`select avg(rv.date::date - b.date::date) as d from bill_allocations a join vouchers b on b.id = a.bill_id join vouchers rv on rv.id = a.voucher_id
    where a.company_id = ${ctx.companyId} and a.ledger_period = ${ctx.period} and a.kind = 'RECEIPT' and rv.fy_id = ${ctx.fyId} and rv.type = 'RECEIPT'`),
    sumOf("('SALE_BILL','GENERAL_SALE')"),
    sumOf("('PURCHASE_BILL','GENERAL_PURCHASE')"),
    sumOf("('SALE_RETURN','GENERAL_SALE_RETURN')"),
    sumOf("('PURCHASE_RETURN','GENERAL_PURCHASE_RETURN')"),
    cash('RECEIPT'),
    cash('PAYMENT'),
    pendingOrders('SALES_ORDER', 'SALE_BILL'),
    pendingOrders('PURCHASE_ORDER', 'PURCHASE_BILL')
  ]);
  const low = stock.rows.filter((r) => r.minStock > 0 && r.qty < r.minStock);
  const byType = (bills: Row[]) => { const m: Record<string, number> = {}; for (const b of bills) m[b.type as string] = r2((m[b.type as string] ?? 0) + N(b.pending)); return m; };

  return {
    from, to,
    sales,
    purchase,
    salesReturn,
    purchaseReturn,
    receipts,
    payments,
    receivable: rec.totals,
    payable: pay.totals,
    topDebtors: rec.parties.slice(0, 5).map((p) => ({ partyId: p.partyId, partyName: p.partyName, total: p.total, overdue: p.overdue, maxDays: p.maxDays })),
    pendingSalesOrders: pso,
    pendingPurchaseOrders: ppo,
    weekly: weekly.rows.map((r: Row) => ({ week: r.wk, start: r.start, sales: r2(N(r.sales)), purchase: r2(N(r.purchase)) })),
    pipeline: Object.fromEntries(pipeline.rows.map((r: Row) => [r.status as string, N(r.n)])),
    ewbPending: N((ewb.rows[0] as Row).n),
    approvalsPending: N((approvals.rows[0] as Row).n),
    lowStock: low.slice(0, 10),
    recent,
    outstandingByType: { ...byType(rec.bills as Row[]), ...Object.fromEntries(Object.entries(byType(pay.bills as Row[])).map(([k, v]) => ['P_' + k, v])) },
    irnCount: N((irn.rows[0] as Row).n),
    avgDailySales: N((fySales.rows[0] as Row).d) ? r2(N((fySales.rows[0] as Row).a) / N((fySales.rows[0] as Row).d)) : 0,
    avgDaysToPay: Math.round(N((payDays.rows[0] as Row).d))
  };
}
