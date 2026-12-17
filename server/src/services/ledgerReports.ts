/**
 * Account ledger reports as the old Report Selection (FrmReportSelection) for Account Ledger ›
 *  - Multiple Ledger (C_AccMultipleLedger_Reg): 'Account Multiple Ledger Details' (old Report\Ledger\ACCLEDGER.rpt)
 *  - Group Wise Ledger (C_AccGroupWiseLedger_Reg): 'Account Groupwise Ledger Details' / 'Summary'
 *  - Account Confirmation Ledger (C_AccConLedger_Reg): 'Account Confirmation Ledger Details' / 'Summary' / 'TDS 194Q'
 * The data is the old LEDGER view (AccountLedger with TotAmt <> 0): the selected accounts (or every account of the
 * selected groups) in the selected companies, the bills dated up to To; the opening is what is before From in this
 * year's books (with "Opening Bal. Req?"), "Transactional Party" keeps only accounts with an entry in the period.
 */
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { unprocessable } from '../lib/errors.js';
import { type Ctx } from './context.js';
import { loadFy } from './documents.js';

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ids = z.string().optional().transform((s) => (s ? s.split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0) : []));
const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const list = (a: number[]) => sql.raw('(' + a.join(',') + ')');

export const FORMATS = {
  multiple: ['Account Multiple Ledger Details'],
  group: ['Account Groupwise Ledger Details', 'Account Groupwise Ledger Summary'],
  confirm: ['Account Confirmation Ledger Details', 'Account Confirmation Ledger Summary', 'Account Confirmation TDS 194Q']
} as const;

/** the selection lists of the screen: companies of the group, account groups, accounts */
export async function meta(ctx: Ctx) {
  const cos = await ctx.db.execute<Record<string, unknown>>(sql`select id, name, coalesce(short_name, '') as short from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId} order by id`);
  const gs = await ctx.db.execute<Record<string, unknown>>(sql`select id, name from account_groups where company_id = ${ctx.mcId} order by name`);
  const fy = await loadFy(ctx);
  return { companies: cos.rows.map((c) => ({ id: Number(c.id), name: String(c.name), short: String(c.short) })), groups: gs.rows.map((g) => ({ id: Number(g.id), name: String(g.name) })), from: fy.startDate, to: fy.endDate, formats: FORMATS };
}

export async function data(ctx: Ctx, raw: unknown) {
  const q = z.object({
    from: iso, to: iso, companies: ids, accounts: ids, groups: ids,
    onlyTxn: z.enum(['0', '1']).default('0'), opening: z.enum(['0', '1']).default('1'), detail: z.enum(['0', '1']).default('1')
  }).parse(raw ?? {});
  if (q.from > q.to) throw unprocessable('From date is after To date');
  const allowed = (await meta(ctx)).companies.map((c) => c.id);
  const cos = q.companies.length ? q.companies.filter((c) => allowed.includes(c)) : [ctx.companyId];
  if (!cos.length) throw unprocessable('Please Select Company');
  if (!q.accounts.length && !q.groups.length) throw unprocessable('Please Select Account or Group');
  const accCond = q.accounts.length && q.groups.length ? sql`(a.id in ${list(q.accounts)} or a.group_id in ${list(q.groups)})` : q.accounts.length ? sql`a.id in ${list(q.accounts)}` : sql`a.group_id in ${list(q.groups)}`;
  const accs = await ctx.db.execute<Record<string, unknown>>(sql`
    with sel as (select a.id from accounts a where a.company_id = ${ctx.mcId} and ${accCond}),
    agg as (
      select e.account_id as id,
        sum(case when e.date < ${q.from} then e.debit - e.credit else 0 end) as opening,
        sum(case when e.date >= ${q.from} then e.debit else 0 end) as dr, sum(case when e.date >= ${q.from} then e.credit else 0 end) as cr,
        count(*) filter (where e.date >= ${q.from} and e.debit <> e.credit) as cnt
      from ledger_entries e where e.account_id in (select id from sel) and e.company_id in ${list(cos)} and e.ledger_period = ${ctx.period} and e.date <= ${q.to}
      group by 1
    )
    select a.id, a.name, a.code, a.legacy_code as lc, g.id as gid, g.name as gname,
      concat_ws(', ', nullif(a.address1, ''), nullif(a.address2, '')) as address, coalesce(a.city, '') as city, coalesce(a.state, '') as state, coalesce(a.pincode, '') as pincode,
      coalesce(a.gstin, '') as gstin, coalesce(a.pan, '') as pan, coalesce(a.mobile, '') as mobile,
      ${q.opening === '1' ? sql`coalesce(x.opening, 0)` : sql`0`} as opening, coalesce(x.dr, 0) as dr, coalesce(x.cr, 0) as cr, coalesce(x.cnt, 0) as cnt
    from sel join accounts a on a.id = sel.id join account_groups g on g.id = a.group_id left join agg x on x.id = a.id
    order by coalesce(g.position, -1), g.name, a.name`);
  let rows = accs.rows.map((a) => ({
    id: Number(a.id), name: String(a.name), code: String(a.lc ?? a.code ?? ''), groupId: Number(a.gid), group: String(a.gname), address: String(a.address ?? ''), city: String(a.city), state: String(a.state),
    pincode: String(a.pincode), gstin: String(a.gstin), pan: String(a.pan), mobile: String(a.mobile), opening: r2(n(a.opening)), debit: r2(n(a.dr)), credit: r2(n(a.cr)), count: n(a.cnt),
    closing: r2(n(a.opening) + n(a.dr) - n(a.cr)), entries: [] as Record<string, unknown>[], tds: null as null | Record<string, number>
  }));
  // old: an account with nothing to show is left out; "Transactional Party" keeps only those with an entry in the period
  rows = rows.filter((a) => (q.onlyTxn === '1' ? a.count > 0 : a.count > 0 || Math.abs(a.opening) > 0.004));
  if (rows.length > 3000 && q.detail === '1') throw unprocessable(`${rows.length} accounts chosen — choose fewer for the details`);
  if (q.detail === '1' && rows.length) {
    const e = await ctx.db.execute<Record<string, unknown>>(sql`
      select e.account_id as aid, e.date, coalesce(v.number, e.bill_no, '') as no, v.type, e.debit, e.credit, coalesce(e.narration, '') as narration,
        coalesce(ca.name, '') as contra, coalesce(v.instrument_no, '') as chq, co.short_name as com, v.ref_no as ref
      from ledger_entries e left join vouchers v on v.id = e.voucher_id left join accounts ca on ca.id = e.contra_account_id left join companies co on co.id = e.company_id
      where e.account_id in ${list(rows.map((a) => a.id))} and e.company_id in ${list(cos)} and e.ledger_period = ${ctx.period} and e.date between ${q.from} and ${q.to} and e.debit <> e.credit
      order by e.account_id, e.date, (e.subtype = 'OPENING') desc, v.id, e.id`);
    const by = new Map(rows.map((a) => [a.id, a]));
    const bal = new Map(rows.map((a) => [a.id, a.opening]));
    for (const x of e.rows) {
      const a = by.get(Number(x.aid)); if (!a) continue;
      const b = r2((bal.get(a.id) ?? 0) + n(x.debit) - n(x.credit)); bal.set(a.id, b);
      a.entries.push({ date: d10(x.date), no: String(x.no), type: String(x.type ?? ''), particulars: String(x.contra), narration: String(x.narration), chq: String(x.chq), com: String(x.com ?? ''),
        debit: r2(n(x.debit)), credit: r2(n(x.credit)), balance: b });
    }
  }
  const c = (await ctx.db.execute<Record<string, unknown>>(sql`select name, concat_ws(', ', nullif(address1, ''), nullif(address2, ''), nullif(city, ''), nullif(pincode, '')) as address, coalesce(gstin, '') as gstin, coalesce(pan, '') as pan, coalesce(phone, '') as phone from companies where id = ${ctx.companyId}`)).rows[0] ?? {};
  return { from: q.from, to: q.to, companies: cos, company: { name: String(c.name ?? ''), address: String(c.address ?? ''), gstin: String(c.gstin ?? ''), pan: String(c.pan ?? ''), phone: String(c.phone ?? '') }, accounts: rows };
}

/** Account Confirmation TDS 194Q: the purchases from the party in the period and the TDS on them */
export async function tds194q(ctx: Ctx, raw: unknown) {
  const base = await data(ctx, { ...(raw as object), detail: '0' });
  if (!base.accounts.length) return base;
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.party_id as pid, sum(v.taxable_amount) as taxable, sum(v.net_amount) as net, sum(coalesce(v.tds_amount, 0)) as tds, max(coalesce(v.tds_rate, 0)) as rate, count(*) as bills
    from vouchers v where v.party_id in ${list(base.accounts.map((a) => a.id))} and v.company_id in ${list(base.companies)}
      and v.type in ('PURCHASE_BILL', 'GENERAL_PURCHASE') and v.status <> 'CANCELLED' and v.date between ${base.from} and ${base.to}
    group by 1`);
  const m = new Map(r.rows.map((x) => [Number(x.pid), x]));
  for (const a of base.accounts) { const x = m.get(a.id); a.tds = { taxable: r2(n(x?.taxable)), net: r2(n(x?.net)), tds: r2(n(x?.tds)), rate: n(x?.rate), bills: n(x?.bills) }; }
  return base;
}
