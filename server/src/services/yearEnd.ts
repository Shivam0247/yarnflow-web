/**
 * Year End Process, as the old FrmYearEndProcess:
 *  - the Profit / Loss of the year: the balance, up to the To date, of every account of a Profit & Loss group
 *    (old Ledger GR_GPNP 'GROSS INCOME', 'NET INCOME', 'NET EXPENSE', 'GROSS EXPENSE'), shown as "Total Profit For
 *    Period" or "Total Loss For Period";
 *  - the Proprietor / Partner accounts (Capital Account and Reserves & Surplus) with their sharing ratio, and
 *    "Profit Share" works out each one's amount;
 *  - Start Year End Process (password asked again): the year's earlier process entries are deleted, then on the To
 *    date, in the Auto Journal book, journal entries (old Jv_Type PLJV, "From Year End Process") take every Profit &
 *    Loss account's balance to the Profit & Loss Account, and the Profit & Loss Account's profit to the partners by
 *    their share; the year is then locked;
 *  - Pass Stock JV: the closing stock on the To date (Dr Closing Stock Inventory, Cr Closing Stock) and the opening
 *    stock the next day (Dr Opening Stock, Cr Closing Stock Inventory), with the stock account mapping kept;
 *  - Revert Process: deletes the year's process entries and opens the year again.
 * Every step is in the transaction log as YEAR END PROCESS.
 */
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { and, eq, sql } from 'drizzle-orm';
import { auditLogs, books, companies, financialYears, users } from '../db/schema.js';
import { conflict, unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import type { Ctx } from './context.js';
import { periodOf, requireRole } from './context.js';
import { loadFy, nextNumber } from './documents.js';
import { usableBooks } from './setup.js';
import { listPartnerRatios } from './openings.js';

const PL_CLASSES = ['GROSS INCOME', 'NET INCOME', 'NET EXPENSE', 'GROSS EXPENSE'];
const NARR = 'From Year End Process';
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dmy = (s: string) => String(s).slice(0, 10).split('-').reverse().join('-');
const addDay = (d: string) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

/** every Profit & Loss account's balance (Dr +) up to the date, leaving out this year's own process entries */
async function plBalances(ctx: Ctx, fy: { startDate: string; endDate: string }, to: string) {
  const rows = (await ctx.db.execute<{ id: number; name: string; bal: string }>(sql`
    select a.id, a.name, round(sum(e.debit - e.credit), 2) as bal
    from ledger_entries e join accounts a on a.id = e.account_id
      join account_groups g on g.id = a.group_id left join account_groups p on p.id = g.parent_id left join account_groups pp on pp.id = p.parent_id
    where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.date <= ${to}
      and (coalesce(nullif(g.pl_class, ''), nullif(p.pl_class, ''), nullif(pp.pl_class, '')) in (${sql.join(PL_CLASSES.map((c) => sql`${c}`), sql`, `)})
        -- a company set up here (no old Profit & Loss class): its income and expense groups
        or (coalesce(nullif(g.pl_class, ''), nullif(p.pl_class, ''), nullif(pp.pl_class, '')) is null and g.nature in ('INCOME', 'EXPENSE')))
      and not (coalesce(e.subtype, '') = 'PLJV' and e.date between ${fy.startDate} and ${fy.endDate})
    group by a.id, a.name having round(sum(e.debit - e.credit), 2) <> 0
    order by a.name`)).rows;
  return rows.map((r) => ({ id: Number(r.id), name: r.name, bal: Number(r.bal) }));
}

async function plAccount(ctx: Ctx, create = false): Promise<{ id: number; name: string } | null> {
  const [a] = (await ctx.db.execute<{ id: number; name: string }>(sql`
    select a.id, a.name from accounts a join account_groups g on g.id = a.group_id
    where a.company_id = ${ctx.mcId} and upper(g.name) = 'PROFIT & LOSS' order by a.id limit 1`)).rows;
  if (a || !create) return a ? { id: Number(a.id), name: a.name } : null;
  // as the old CreateProfitAndLossAccount: the 'Profit & Loss Account' under the Profit & Loss group
  let [g] = (await ctx.db.execute<{ id: number }>(sql`select id from account_groups where company_id = ${ctx.mcId} and upper(name) = 'PROFIT & LOSS' limit 1`)).rows;
  if (!g) [g] = (await ctx.db.execute<{ id: number }>(sql`insert into account_groups (company_id, name, nature, pl_class) values (${ctx.mcId}, 'Profit & Loss', 'LIABILITY', 'BALANCE SHEET') returning id`)).rows;
  const [n] = (await ctx.db.execute<{ id: number }>(sql`insert into accounts (company_id, group_id, name, kind) values (${ctx.mcId}, ${g.id}, 'Profit & Loss Account', 'OTHER') returning id`)).rows;
  return { id: Number(n.id), name: 'Profit & Loss Account' };
}

async function autoJvBook(ctx: Ctx) {
  const [b] = await ctx.db.select().from(books).where(and(eq(books.voucherType, 'JOURNAL'), usableBooks(ctx.companyId, ctx.mcId), sql`${books.extra}->>'Bok_TraType' = '21'`)).limit(1);
  if (!b) throw unprocessable('Please Create Auto Journal Voucher Book');
  return b;
}

async function stockMap(ctx: Ctx) {
  const [c] = await ctx.db.select({ extra: companies.extra }).from(companies).where(eq(companies.id, ctx.mcId));
  const m = ((c?.extra as Record<string, unknown> | null)?.yearEndMap ?? {}) as Record<string, number | null>;
  return { closingStockId: m.closingStockId ?? null, closingInvId: m.closingInvId ?? null, openingInvId: m.openingInvId ?? null };
}

export async function meta(ctx: Ctx, q: { to?: string }) {
  const fy = await loadFy(ctx);
  const to = q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to) ? q.to : fy.endDate;
  const bal = await plBalances(ctx, fy, to);
  // old: Dr total of the Balance Sheet against its Cr total; the same as the Profit & Loss accounts' Cr balance
  const pl = r2(-bal.reduce((s, r) => s + r.bal, 0));
  const partners = (await listPartnerRatios(ctx)).rows;
  const map = await stockMap(ctx);
  const names = (await ctx.db.execute<{ id: number; name: string; inv: string | null; grp: string }>(sql`
    select a.id, a.name, a.extra->>'P_InvType' as inv, upper(g.name) as grp from accounts a join account_groups g on g.id = a.group_id
    where a.company_id = ${ctx.mcId} and (a.extra->>'P_InvType' in ('Closing Stock', 'Closing Stock Inventory') or upper(g.name) = 'STOCK-IN-HAND') order by a.name`)).rows;
  const [cs] = (await ctx.db.execute<{ amount: string }>(sql`select amount from closing_stock_values where company_id = ${ctx.companyId} and from_date = ${fy.startDate} and to_date = ${to}`)).rows;
  const stockJv = map.closingInvId ? (await ctx.db.execute<{ amt: string }>(sql`
    select coalesce(sum(e.debit), 0) as amt from ledger_entries e join vouchers v on v.id = e.voucher_id
    where e.company_id = ${ctx.companyId} and e.account_id = ${map.closingInvId} and e.date = ${to} and v.narration = ${NARR} and coalesce(v.subtype, '') <> 'PLJV'`)).rows[0] : null;
  const book = await ctx.db.select({ id: books.id }).from(books).where(and(eq(books.voucherType, 'JOURNAL'), usableBooks(ctx.companyId, ctx.mcId), sql`${books.extra}->>'Bok_TraType' = '21'`)).limit(1);
  return {
    fy: { label: fy.label, startDate: fy.startDate, endDate: fy.endDate }, to, done: !!fy.isLocked,
    profitLoss: pl, kind: pl >= 0 ? 'Profit' : 'Loss', plAccount: await plAccount(ctx), autoBook: book.length > 0,
    accounts: bal,
    partners: partners.map((p) => ({ id: p.id, name: p.name, ratio: p.ratio, amount: r2((pl * p.ratio) / 100) })),
    stock: { ...map, amount: Number(stockJv?.amt) || Number(cs?.amount) || 0, closingStockValue: cs ? Number(cs.amount) : null, passed: Number(stockJv?.amt) || 0,
      choices: { closingStock: names.filter((n) => n.inv === 'Closing Stock'), closingInv: names.filter((n) => n.inv === 'Closing Stock Inventory'), openingInv: names.filter((n) => n.grp === 'STOCK-IN-HAND') } }
  };
}

async function checkPassword(ctx: Ctx, password: string | undefined) {
  const [u] = await ctx.db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId));
  if (!password || !u || !(await bcrypt.compare(password, u.hash))) throw unprocessable('Invalid Password');
}

/** one journal entry of the process: Dr `dr`, Cr `cr` */
async function postJv(ctx: Ctx, o: { bookId: number; fyId: number; fyLabel: string; fyStart: string; date: string; dr: number; cr: number; drName: string; crName: string; amount: number; subtype: string }) {
  const { number, seq } = await nextNumber({ ...ctx, fyId: o.fyId }, o.bookId, o.fyLabel);
  const per = periodOf(o.fyStart);
  const [v] = (await ctx.db.execute<{ id: number }>(sql`
    insert into vouchers (company_id, fy_id, type, book_id, number, seq, date, status, party_id, amount, narration, subtype, ledger_period, created_by_id, extra)
    values (${ctx.companyId}, ${o.fyId}, 'JOURNAL', ${o.bookId}, ${number}, ${seq}, ${o.date}, 'POSTED', ${o.cr}, ${o.amount}, ${NARR}, ${o.subtype}, ${per}, ${ctx.userId},
      ${JSON.stringify({ jvFormat: '1', secondAccountId: String(o.dr), secondAccount: o.drName, yearEnd: true })}::jsonb)
    returning id`)).rows;
  await ctx.db.execute(sql`
    insert into ledger_entries (company_id, fy_id, voucher_id, account_id, date, debit, credit, narration, ledger_period, subtype, contra_account_id, bill_no)
    values (${ctx.companyId}, ${o.fyId}, ${v.id}, ${o.dr}, ${o.date}, ${o.amount}, 0, ${NARR}, ${per}, ${o.subtype}, ${o.cr}, ${number}),
           (${ctx.companyId}, ${o.fyId}, ${v.id}, ${o.cr}, ${o.date}, 0, ${o.amount}, ${NARR}, ${per}, ${o.subtype}, ${o.dr}, ${number})`);
  return Number(v.id);
}

async function deleteYearPl(ctx: Ctx, fy: { id: number; startDate: string; endDate: string }) {
  const ids = (await ctx.db.execute<{ id: number }>(sql`select id from vouchers where company_id = ${ctx.companyId} and type = 'JOURNAL' and subtype = 'PLJV'
    and date between ${fy.startDate} and ${fy.endDate}`)).rows.map((r) => Number(r.id));
  if (ids.length) {
    await ctx.db.execute(sql`delete from ledger_entries where voucher_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
    await ctx.db.execute(sql`delete from vouchers where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  }
  return ids.length;
}

async function log(ctx: Ctx, summary: string) {
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'year_end', entityId: ctx.fyId, action: 'ACTION', summary });
}

const runSchema = z.object({
  to: iso, password: z.string().max(200).optional(),
  shares: z.array(z.object({ id: z.coerce.number().int().positive(), ratio: z.coerce.number(), amount: z.coerce.number() })).max(200)
});

export async function run(ctx: Ctx, body: unknown) {
  requireRole(ctx, ['ADMIN'], 'run the year end process');
  const q = runSchema.parse(body);
  const fy = await loadFy(ctx);
  if (fy.isLocked) throw conflict(`Year End Is Done For Period ${fy.label}`);
  if (q.to < fy.startDate || q.to > fy.endDate) throw unprocessable(`Please Enter Date Between ${dmy(fy.startDate)} TO ${dmy(fy.endDate)}`);
  // old checks, in the old order
  if (r2(q.shares.reduce((s, x) => s + x.ratio, 0)) === 0) throw unprocessable('Please Enter Ration For Propritor/Partners.');
  if (q.shares.some((x) => x.ratio !== 0 && r2(x.amount) === 0)) throw unprocessable('Please Share Amount Before Start Process');
  const bal = await plBalances(ctx, fy, q.to);
  const pl = r2(-bal.reduce((s, r) => s + r.bal, 0));
  if (r2(q.shares.reduce((s, x) => s + x.amount, 0)) !== pl) throw unprocessable('Please Check Sharing Amount And Profit/Loss Amount Not Matched');
  await checkPassword(ctx, q.password);
  const plA = await plAccount(ctx, true);
  if (!plA) throw unprocessable('Please Create Profit Loss Account.');
  const book = await autoJvBook(ctx);
  const okIds = new Set((await listPartnerRatios(ctx)).rows.map((r) => r.id));
  if (q.shares.some((x) => !okIds.has(x.id))) throw unprocessable('Only proprietor / partner accounts can share the profit');
  const name = async (id: number) => (await ctx.db.execute<{ name: string }>(sql`select name from accounts where id = ${id}`)).rows[0]?.name ?? '';
  const started = new Date();
  let n = 0;
  await deleteYearPl(ctx, fy);
  const jv = (dr: number, drName: string, cr: number, crName: string, amount: number) =>
    postJv(ctx, { bookId: book.id, fyId: ctx.fyId, fyLabel: fy.label, fyStart: fy.startDate, date: q.to, dr, cr, drName, crName, amount: r2(amount), subtype: 'PLJV' }).then(() => { n++; });
  // the profit to the partners (profit: Dr Profit & Loss, Cr partner; loss: the other way)
  for (const s of q.shares) {
    const amt = r2(s.amount); if (!amt) continue;
    const pn = await name(s.id);
    if (amt > 0) await jv(plA.id, plA.name, s.id, pn, amt); else await jv(s.id, pn, plA.id, plA.name, -amt);
  }
  // every Profit & Loss account's balance to the Profit & Loss Account
  for (const a of bal) {
    if (a.bal > 0) await jv(plA.id, plA.name, a.id, a.name, a.bal); else await jv(a.id, a.name, plA.id, plA.name, -a.bal);
  }
  // the year is locked (old LockTransaction: every type, TLoc_IsYearEndLock)
  await ctx.db.update(financialYears).set({ isLocked: true, updatedAt: new Date() }).where(eq(financialYears.id, ctx.fyId));
  await log(ctx, `YEAR END PROCESS\nProcess Start On :${started.toISOString()}\nProfit/Loss ${pl.toFixed(2)}: ${n} entries\nProcess End On :${new Date().toISOString()}`);
  return { message: 'Year End Process Completed Successfully....', entries: n, profitLoss: pl };
}

export async function revert(ctx: Ctx, body: unknown) {
  requireRole(ctx, ['ADMIN'], 'revert the year end process');
  const q = z.object({ password: z.string().max(200).optional() }).parse(body ?? {});
  await checkPassword(ctx, q.password);
  const fy = await loadFy(ctx);
  const started = new Date();
  const n = await deleteYearPl(ctx, fy);
  await ctx.db.update(financialYears).set({ isLocked: false, updatedAt: new Date() }).where(eq(financialYears.id, ctx.fyId));
  await log(ctx, `YEAR END REVERT PROCESS\nProcess Start On :${started.toISOString()}\n${n} entries deleted\nProcess End On :${new Date().toISOString()}`);
  return { message: 'Year End Revert Process Completed.', deleted: n };
}

const stockSchema = z.object({
  to: iso, closingStockId: z.coerce.number().int().positive(), closingInvId: z.coerce.number().int().positive(), openingInvId: z.coerce.number().int().positive(),
  amount: z.coerce.number().min(0), onlyClosing: z.boolean().default(true), onlyOpening: z.boolean().default(true)
});

/** Pass Stock JV (old BtnPassStockJv): the mapping is kept; the closing JV on the To date and the opening JV the next day */
export async function stockJv(ctx: Ctx, body: unknown) {
  requireRole(ctx, ['ADMIN'], 'pass the stock JV');
  const q = stockSchema.parse(body);
  const fy = await loadFy(ctx);
  if (fy.isLocked) throw conflict(`Year End Is Done For Period ${fy.label}`);
  if (q.to < fy.startDate || q.to > fy.endDate) throw unprocessable(`Please Enter Date Between ${dmy(fy.startDate)} TO ${dmy(fy.endDate)}`);
  const book = await autoJvBook(ctx);
  const ok = (await ctx.db.execute<{ id: number; name: string }>(sql`select id, name from accounts where company_id = ${ctx.mcId} and id in (${q.closingStockId}, ${q.closingInvId}, ${q.openingInvId})`)).rows;
  const nm = (id: number) => ok.find((a) => Number(a.id) === id)?.name;
  if (!nm(q.closingStockId) || !nm(q.closingInvId) || !nm(q.openingInvId)) throw unprocessable('Select the closing stock, closing stock inventory and opening stock accounts');
  const [c] = await ctx.db.select({ extra: companies.extra }).from(companies).where(eq(companies.id, ctx.mcId));
  await ctx.db.update(companies).set({ extra: { ...((c?.extra as object) ?? {}), yearEndMap: { closingStockId: q.closingStockId, closingInvId: q.closingInvId, openingInvId: q.openingInvId } } as never }).where(eq(companies.id, ctx.mcId));
  if (!q.onlyClosing && !q.onlyOpening) return { message: 'Stock Account Mapping Save Successfully....', entries: 0 };
  if (!r2(q.amount)) throw unprocessable('Enter the closing stock amount');
  const next = addDay(q.to);
  const [nfy] = q.onlyOpening ? await ctx.db.select().from(financialYears).where(and(eq(financialYears.companyId, ctx.companyId), sql`${next}::date between ${financialYears.startDate} and ${financialYears.endDate}`)) : [];
  if (q.onlyOpening && !nfy) throw unprocessable(`Create the next year (${dmy(next)}) first`);
  if (q.onlyOpening && nfy.isLocked) throw conflict(`Year End Is Done For Period ${nfy.label}`);
  // passed again: the earlier stock JVs of these dates are replaced
  const old = (await ctx.db.execute<{ id: number }>(sql`select v.id from vouchers v where v.company_id = ${ctx.companyId} and v.type = 'JOURNAL' and v.narration = ${NARR}
    and coalesce(v.subtype, '') <> 'PLJV' and ((${q.onlyClosing} and v.date = ${q.to}) or (${q.onlyOpening} and v.date = ${next}))`)).rows.map((r) => Number(r.id));
  if (old.length) { await ctx.db.execute(sql`delete from ledger_entries where voucher_id in (${sql.join(old.map((i) => sql`${i}`), sql`, `)})`); await ctx.db.execute(sql`delete from vouchers where id in (${sql.join(old.map((i) => sql`${i}`), sql`, `)})`); }
  let n = 0;
  if (q.onlyClosing) { await postJv(ctx, { bookId: book.id, fyId: ctx.fyId, fyLabel: fy.label, fyStart: fy.startDate, date: q.to, dr: q.closingInvId, cr: q.closingStockId, drName: nm(q.closingInvId)!, crName: nm(q.closingStockId)!, amount: r2(q.amount), subtype: 'JOUNRAL' }); n++; }
  if (q.onlyOpening) { await postJv(ctx, { bookId: book.id, fyId: nfy.id, fyLabel: nfy.label, fyStart: nfy.startDate, date: next, dr: q.openingInvId, cr: q.closingInvId, drName: nm(q.openingInvId)!, crName: nm(q.closingInvId)!, amount: r2(q.amount), subtype: 'JOUNRAL' }); n++; }
  await log(ctx, `YEAR END PROCESS\nStock JV Pass With Parameter Only Opening JV:${q.onlyOpening}\n Only Closing JV:${q.onlyClosing}\n Cl. Stock Account : ${nm(q.closingStockId)}\n Cl. Inventory Account : ${nm(q.closingInvId)}\n Opening Account : ${nm(q.openingInvId)}\n Amount : ${q.amount}`);
  return { message: 'Stock JV Save Successfully....', entries: n };
}
