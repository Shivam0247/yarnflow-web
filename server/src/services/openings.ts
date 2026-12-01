/**
 * Opening Master (old FrmOpeningBal, Ftype Party) and Proprietor / Partner Ratio Master (old FrmCapitalAccountRatio).
 *
 * Opening Master: every account with its opening balance in the logged-in company — the old OpeningBalMst row of that
 * company (Opn_Bal, Opn_D_C, Opn_Date). YarnFlow keeps openings as ledger entries of the company's OPENING vouchers of
 * the ledger period; changing a balance rewrites that account's opening entries.
 * Partner ratio: the profit-sharing ratio of each capital account in the logged-in company (CapitalRationMst Ration_Per).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accountCompanies, accounts, auditLogs, financialYears, ledgerEntries, vouchers } from '../db/schema.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import { requireRole, SETUP_WRITE, type Ctx } from './context.js';

export async function listOpenings(ctx: Ctx, q: { groupId?: string | number; q?: string }) {
  const gid = Number(q.groupId) || null;
  const term = String(q.q ?? '').trim();
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    with op as (
      select e.account_id, sum(e.debit - e.credit) as bal, min(e.date) as dt
        from ledger_entries e join vouchers v on v.id = e.voucher_id
       where v.type = 'OPENING_BALANCE' and v.company_id = ${ctx.companyId} and e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period}
       group by e.account_id)
    select a.id, coalesce(a.extra->>'P_Id', a.code) as code, a.name, a.gstin, g.name as "groupName", pg.name as "partyGroup",
           coalesce(ac.credit_days, a.credit_days) as "creditDays", coalesce(ac.credit_limit, a.credit_limit) as "creditLimit",
           coalesce(op.bal, 0) as bal, op.dt
      from accounts a
      join account_groups g on g.id = a.group_id
      left join persons pg on pg.id = a.party_group_id
      left join account_companies ac on ac.account_id = a.id and ac.company_id = ${ctx.companyId}
      left join op on op.account_id = a.id
     where a.company_id = ${ctx.mcId} and a.status <> 'INACTIVE'
       ${gid ? sql`and a.group_id = ${gid}` : sql``}
       ${term ? sql`and (a.name ilike ${'%' + term + '%'} or a.gstin ilike ${'%' + term + '%'} or coalesce(a.extra->>'P_Id', a.code) ilike ${'%' + term + '%'})` : sql``}
     order by a.name`);
  return {
    rows: r.rows.map((x) => {
      const b = Number(x.bal) || 0;
      return { id: Number(x.id), code: x.code, name: x.name, gstin: x.gstin, groupName: x.groupName, partyGroup: x.partyGroup, creditDays: Number(x.creditDays) || 0,
        creditLimit: Number(x.creditLimit) || 0, amount: r2(Math.abs(b)), drcr: b < 0 ? 'CR' : 'DR', date: x.dt ? String(x.dt).slice(0, 10) : null };
    })
  };
}

const openingIn = z.object({ amount: z.coerce.number().min(0), drcr: z.enum(['DR', 'CR']) });

/** the company's opening voucher of the ledger period (the earliest), made when there is none */
async function openingVoucher(ctx: Ctx) {
  const [v] = await ctx.db.select().from(vouchers)
    .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'OPENING_BALANCE'), eq(vouchers.ledgerPeriod, ctx.period)))
    .orderBy(vouchers.date, vouchers.id).limit(1);
  if (v) return v;
  const [fy] = await ctx.db.select().from(financialYears).where(eq(financialYears.id, ctx.fyId));
  if (!fy) throw notFound('Financial year');
  const d = new Date(fy.startDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
  const date = d.toISOString().slice(0, 10);
  const [nv] = await ctx.db.insert(vouchers).values({ companyId: ctx.companyId, fyId: ctx.fyId, ledgerPeriod: ctx.period, type: 'OPENING_BALANCE', number: 'OPENING ' + date.split('-').reverse().join('-'),
    date, status: 'POSTED', createdById: ctx.userId, updatedById: ctx.userId } as never).returning();
  return nv;
}

export async function setOpening(ctx: Ctx, accountId: number, raw: unknown) {
  requireRole(ctx, SETUP_WRITE, 'change opening balances');
  const inp = openingIn.parse(raw);
  const [a] = await ctx.db.select().from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.companyId, ctx.mcId)));
  if (!a) throw notFound('Account');
  // the entries this account has now in the company's opening vouchers of the period
  const cur = await ctx.db.execute<{ id: number; voucher_id: number; date: string; fy_id: number }>(sql`
    select e.id, e.voucher_id, e.date, e.fy_id from ledger_entries e join vouchers v on v.id = e.voucher_id
     where v.type = 'OPENING_BALANCE' and v.company_id = ${ctx.companyId} and e.account_id = ${accountId} and e.ledger_period = ${ctx.period}
     order by e.date, e.id`);
  const keep = cur.rows[0];
  const ov = keep ? null : await openingVoucher(ctx);
  if (cur.rows.length) await ctx.db.delete(ledgerEntries).where(inArray(ledgerEntries.id, cur.rows.map((x) => Number(x.id))));
  const amt = r2(inp.amount);
  if (amt > 0) {
    await ctx.db.insert(ledgerEntries).values({
      companyId: ctx.companyId, fyId: keep ? Number(keep.fy_id) : ov!.fyId, voucherId: keep ? Number(keep.voucher_id) : ov!.id, accountId,
      date: keep ? String(keep.date).slice(0, 10) : ov!.date, debit: inp.drcr === 'DR' ? amt : 0, credit: inp.drcr === 'CR' ? amt : 0,
      ledgerPeriod: ctx.period, subtype: 'OPENING', narration: 'Opening balance'
    } as never);
  }
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'opening', entityId: accountId, action: 'UPDATE', summary: `Opening of ${a.name}: ${amt.toFixed(2)} ${inp.drcr}` });
  return { id: accountId, amount: amt, drcr: inp.drcr };
}

/** capital accounts with their ratio in this company */
export async function listPartnerRatios(ctx: Ctx) {
  const r = await ctx.db.execute<{ id: number; code: string; name: string; ratio: string | null }>(sql`
    select a.id, coalesce(a.extra->>'P_Id', a.code) as code, a.name, ac.capital_ratio as ratio
      from accounts a join account_groups g on g.id = a.group_id
      left join account_companies ac on ac.account_id = a.id and ac.company_id = ${ctx.companyId}
     -- as the old form: the accounts under Capital Account and Reserves & Surplus
     where a.company_id = ${ctx.mcId} and a.kind = 'CAPITAL' and a.status <> 'INACTIVE'
       and (upper(g.name) in ('CAPITAL ACCOUNT', 'RESERVES & SURPLUS') or coalesce(ac.capital_ratio, 0) <> 0)
     order by a.name`);
  return { rows: r.rows.map((x) => ({ id: Number(x.id), code: x.code, name: x.name, ratio: Number(x.ratio) || 0 })) };
}

const ratiosIn = z.object({ rows: z.array(z.object({ id: z.coerce.number().int().positive(), ratio: z.coerce.number().min(0).max(100) })).max(2000) });

export async function setPartnerRatios(ctx: Ctx, raw: unknown) {
  requireRole(ctx, SETUP_WRITE, 'change partner ratios');
  const { rows } = ratiosIn.parse(raw);
  const total = r2(rows.reduce((s, x) => s + x.ratio, 0));
  // as the old form: the ratios share out the whole profit
  if (total !== 0 && total !== 100) throw unprocessable(`Total Ratio Should Be 100 % (now ${total} %)`);
  const ids = rows.map((x) => x.id);
  const ok = ids.length ? await ctx.db.select({ id: accounts.id }).from(accounts).where(and(inArray(accounts.id, ids), eq(accounts.companyId, ctx.mcId), eq(accounts.kind, 'CAPITAL'))) : [];
  if (ok.length !== new Set(ids).size) throw unprocessable('Only capital accounts can have a ratio');
  for (const x of rows) {
    await ctx.db.insert(accountCompanies).values({ accountId: x.id, companyId: ctx.companyId, capitalRatio: x.ratio } as never)
      .onConflictDoUpdate({ target: [accountCompanies.accountId, accountCompanies.companyId], set: { capitalRatio: x.ratio } as never });
  }
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'partner_ratio', entityId: 0, action: 'UPDATE', summary: `Partner ratios saved (${rows.length})` });
  return listPartnerRatios(ctx);
}

/**
 * Item Opening Master (old FrmOpeningBal, Ftype Item): every item with its opening stock in this company and year —
 * kept as the year's Opening stock document (one line per item), so the stock and its value start from it.
 */
export async function listItemOpenings(ctx: Ctx) {
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    with op as (
      select l.item_id, sum(l.qty) as qty, case when sum(l.qty) <> 0 then sum(l.qty * l.rate) / sum(l.qty) else max(l.rate) end as rate, max(l.godown_id) as godown_id
        from voucher_lines l join vouchers v on v.id = l.voucher_id
       where v.type = 'OPENING_STOCK' and v.company_id = ${ctx.companyId} and v.fy_id = ${ctx.fyId} and v.status <> 'CANCELLED'
       group by l.item_id)
    select i.id, i.code, i.name, i.unit, coalesce(op.qty, 0) as qty, coalesce(op.rate, 0) as rate, op.godown_id
      from items i left join op on op.item_id = i.id
     where i.company_id = ${ctx.mcId} order by i.name`);
  return { rows: r.rows.map((x) => ({ id: Number(x.id), code: x.code, name: x.name, unit: x.unit, qty: Number(x.qty) || 0, rate: r2(Number(x.rate) || 0), godownId: x.godown_id ? Number(x.godown_id) : null })) };
}

const itemOpenIn = z.object({ rows: z.array(z.object({ id: z.coerce.number().int().positive(), qty: z.coerce.number().min(0), rate: z.coerce.number().min(0), godownId: z.coerce.number().int().positive().nullable().optional() })).max(5000) });

export async function setItemOpenings(ctx: Ctx, raw: unknown) {
  const { rows } = itemOpenIn.parse(raw);
  const { TYPES } = await import('./types.js');
  const docs = await import('./documents.js');
  const def = TYPES.OPENING_STOCK;
  const [v] = await ctx.db.select().from(vouchers)
    .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.fyId, ctx.fyId), eq(vouchers.type, 'OPENING_STOCK'), sql`${vouchers.status} <> 'CANCELLED'`)).orderBy(vouchers.id).limit(1);
  // the year's opening lines now, item by item, with the changes laid over them
  const cur = new Map<number, { qty: number; rate: number; godownId: number | null }>();
  if (v) {
    const ls = await ctx.db.execute<{ item_id: number; qty: string; rate: string; godown_id: number | null }>(sql`select item_id, qty, rate, godown_id from voucher_lines where voucher_id = ${v.id} order by line_no`);
    ls.rows.forEach((l) => { const p = cur.get(Number(l.item_id)); cur.set(Number(l.item_id), { qty: (p?.qty ?? 0) + Number(l.qty), rate: Number(l.rate), godownId: l.godown_id ? Number(l.godown_id) : p?.godownId ?? null }); });
  }
  rows.forEach((x) => { if (x.qty > 0) cur.set(x.id, { qty: x.qty, rate: x.rate, godownId: x.godownId ?? null }); else cur.delete(x.id); });
  const lines = [...cur.entries()].map(([itemId, x]) => ({ itemId, qty: x.qty, rate: x.rate, godownId: x.godownId ?? undefined }));
  const [fy] = await ctx.db.select().from(financialYears).where(eq(financialYears.id, ctx.fyId));
  if (!fy) throw notFound('Financial year');
  if (!lines.length) { if (v) await docs.deleteDoc(ctx, def, v.id); return listItemOpenings(ctx); }
  const body = { date: v ? v.date : fy.startDate, narration: 'Item Opening Master', lines };
  if (v) await docs.updateDoc(ctx, def, v.id, body); else await docs.createDoc(ctx, def, body);
  return listItemOpenings(ctx);
}
