/**
 * Adjustment Module, as the old FrmOnAccountAdjustmentEntry: pick a party and a date, pick the kind of entry
 * (BANK/CASH, CRNT, SALRTN, DBNT, PURRTN, JOUNRAL) — the party's entries of that kind still not adjusted (fully or in
 * part) are listed with their pending amount (old Bank Details grid); tick ONE of them, then tick the party's pending
 * bills (old Bill Details grid) — each takes what is left of the entry, or less if typed — and Save adjusts them
 * ("Save Successfully...."), logged as "Voucher No : X Updated From Adjustment Modual.".
 * Old rules kept: a receipt (bank / cash / on account) settles sales, general sales and debit notes only; a payment
 * settles purchases, general purchases and credit notes only; a debit note not against a debit note or a purchase
 * return; a credit note not against a credit note or a sale return; the bills' total can not be more than the entry.
 */
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { billAllocations, auditLogs } from '../db/schema.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import type { Ctx } from './context.js';
import { requireRole } from './context.js';
import { billInPeriod, settledSql } from './bills.js';
import { assertWritableFy } from './documents.js';
import { assertNotLocked } from './transactionLock.js';

type Row = Record<string, unknown>;
const N = (v: unknown) => Number(v ?? 0) || 0;
export const KINDS = ['BANK/CASH', 'CRNT', 'SALRTN', 'DBNT', 'PURRTN', 'JOUNRAL'] as const;
type Kind = (typeof KINDS)[number];
const TYPES: Record<Kind, string[]> = {
  'BANK/CASH': ['RECEIPT', 'PAYMENT'], CRNT: ['CREDIT_NOTE'], SALRTN: ['SALE_RETURN'], DBNT: ['DEBIT_NOTE', 'INTEREST_DEBIT_NOTE'], PURRTN: ['PURCHASE_RETURN'], JOUNRAL: ['JOURNAL']
};
const typesIn = (t: string[]) => sql.raw('(' + t.map((x) => `'${x}'`).join(',') + ')');
/** old Ftype of a document, for the screen and the rules */
const FTYPE: Record<string, string> = {
  SALE_BILL: 'SAL', GENERAL_SALE: 'GENSAL', DEBIT_NOTE: 'DBNT', INTEREST_DEBIT_NOTE: 'DBNT', PURCHASE_BILL: 'PUR', GENERAL_PURCHASE: 'GENPUR', CREDIT_NOTE: 'CRNT',
  SALE_RETURN: 'SALRTN', PURCHASE_RETURN: 'PURRTN', RECEIPT: 'BANKREC', PAYMENT: 'BANKPAY', JOURNAL: 'JOUNRAL'
};

/** what of an entry is still not adjusted, as on the date */
function entryPending(ctx: Ctx, asOn: string) {
  const asVoucher = sql`coalesce((select sum(a.amount) from bill_allocations a where a.voucher_id = v.id and a.bill_id <> v.id and a.ledger_period = ${ctx.period} and (a.date is null or a.date <= ${asOn})), 0)`;
  return sql`case
    when v.type in ('SALE_RETURN', 'PURCHASE_RETURN') then v.net_amount + ${settledSql(ctx, 'v', { asOn })}
    when v.type in ('RECEIPT', 'PAYMENT') then coalesce(nullif(v.amount, 0), v.net_amount) - ${asVoucher}
    else coalesce(nullif(v.amount, 0), v.net_amount) - ${asVoucher} - ${settledSql(ctx, 'v', { asOn })} end`;
}

const listSchema = z.object({ partyId: z.coerce.number().int().positive(), asOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), kind: z.enum(KINDS).default('BANK/CASH') });

export async function data(ctx: Ctx, raw: unknown) {
  const q = listSchema.parse(raw);
  const pend = entryPending(ctx, q.asOn);
  const entries = (await ctx.db.execute<Row>(sql`
    select * from (
      select v.id, v.type, v.subtype, v.number, v.date, coalesce(b.name, bk.name, '') as bank, coalesce(nullif(v.amount, 0), v.net_amount) as amount,
        v.instrument_no as "chequeNo", v.extra->>'partyBank' as "partyBank", v.extra->>'slipNo' as "slipNo", v.extra->>'clearedDate' as "clearedDate",
        v.narration as remark, ${pend} as pending
      from vouchers v left join accounts b on b.id = v.bank_account_id left join books bk on bk.id = v.book_id
      where v.company_id = ${ctx.companyId} and v.party_id = ${q.partyId} and v.type in ${typesIn(TYPES[q.kind])} and v.status <> 'CANCELLED'
        and ${billInPeriod(ctx)} and v.date <= ${q.asOn}) x
    where round(x.pending, 2) > 0 order by x.date, x.id`)).rows;
  // the party's pending bills (old OutStandingView, pending as on the date)
  const bills = (await ctx.db.execute<Row>(sql`
    select * from (
      select v.id, v.type, v.number, v.date, coalesce(v.credit_days, 0) as "crDays", v.net_amount as net, coalesce(bk.name, '') as book,
        v.net_amount - ${settledSql(ctx, 'v', { asOn: q.asOn })} as pending
      from vouchers v left join books bk on bk.id = v.book_id
      where v.company_id = ${ctx.companyId} and v.party_id = ${q.partyId} and v.status <> 'CANCELLED' and ${billInPeriod(ctx)} and v.date <= ${q.asOn}
        and v.type in ('SALE_BILL', 'GENERAL_SALE', 'PURCHASE_BILL', 'GENERAL_PURCHASE', 'INTEREST_DEBIT_NOTE', 'DEBIT_NOTE', 'CREDIT_NOTE') and v.net_amount <> 0) x
    where round(x.pending, 2) > 0 order by x.date, x.id`)).rows;
  const days = (d: unknown) => Math.round((Date.parse(q.asOn) - Date.parse(String(d).slice(0, 10))) / 864e5);
  return {
    kinds: KINDS,
    entries: entries.map((e): Row => ({ ...e, date: String(e.date).slice(0, 10), ftype: String(e.subtype || FTYPE[String(e.type)] || e.type), amount: r2(N(e.amount)), pending: r2(N(e.pending)) })),
    bills: bills.map((b): Row => ({ ...b, date: String(b.date).slice(0, 10), ftype: FTYPE[String(b.type)] ?? String(b.type), net: r2(N(b.net)), pending: r2(N(b.pending)), diffDays: days(b.date) }))
  };
}

/** old rules: which bills an entry may settle */
function allowed(entryType: string, billType: string): string | null {
  const bf = FTYPE[billType];
  if (entryType === 'RECEIPT' && !['SAL', 'GENSAL', 'DBNT'].includes(bf)) return "You Can't Select CreditNote / Purchase / General Purchase / Sale Return Against Bank Reciept.";
  if (entryType === 'PAYMENT' && !['PUR', 'GENPUR', 'CRNT'].includes(bf)) return "You Can't Select DebitNote / Sale / General Sale / Purchase Return Against Bank Payement.";
  if (['DEBIT_NOTE', 'INTEREST_DEBIT_NOTE'].includes(entryType) && bf === 'DBNT') return "You Can't Select DebitNote Against DebiteNote";
  if (entryType === 'CREDIT_NOTE' && bf === 'CRNT') return "You Can't Select CreditNote Against CreditNote";
  if (entryType === 'SALE_RETURN' && !['SAL', 'GENSAL', 'DBNT'].includes(bf)) return "You Can't Select Purchase / Credit Note Against Sale Return.";
  if (entryType === 'PURCHASE_RETURN' && !['PUR', 'GENPUR', 'CRNT'].includes(bf)) return "You Can't Select Sale / Debit Note Against Purchase Return.";
  return null;
}

const saveSchema = z.object({
  partyId: z.coerce.number().int().positive(), asOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), entryId: z.coerce.number().int().positive(),
  bills: z.array(z.object({ billId: z.coerce.number().int().positive(), amount: z.coerce.number().positive() })).min(1, 'Please Select Bill').max(500)
});

export async function save(ctx: Ctx, raw: unknown) {
  requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'adjust bills');
  const q = saveSchema.parse(raw);
  const d = await data(ctx, { partyId: q.partyId, asOn: q.asOn, kind: 'BANK/CASH' });
  // find the entry among every kind
  let entry: Row | undefined;
  for (const k of KINDS) { const x = k === 'BANK/CASH' ? d : await data(ctx, { partyId: q.partyId, asOn: q.asOn, kind: k }); entry = x.entries.find((e) => Number(e.id) === q.entryId); if (entry) break; }
  if (!entry) throw notFound('The selected entry has nothing left to adjust');
  await assertWritableFy(ctx, String(entry.date));
  const [bk] = (await ctx.db.execute<{ book_id: number | null }>(sql`select book_id from vouchers where id = ${q.entryId}`)).rows;
  await assertNotLocked(ctx, bk?.book_id ?? null, String(entry.type), String(entry.date));
  const billMap = new Map(d.bills.map((b) => [Number(b.id), b]));
  let total = 0;
  for (const b of q.bills) {
    const bill = billMap.get(b.billId);
    if (!bill) throw unprocessable('A selected bill is not pending for this party');
    if (b.billId === q.entryId) throw unprocessable("You Can't Select Same J.V.");
    const why = allowed(String(entry.type), String(bill.type));
    if (why) throw unprocessable(why);
    if (r2(b.amount) > r2(N(bill.pending))) throw unprocessable(`Adjust amount is more than the pending of bill ${bill.number}`);
    total = r2(total + b.amount);
  }
  if (total > r2(N(entry.pending))) throw unprocessable('Please Select Same Amount As Selected in Bank');
  const isReturn = ['SALE_RETURN', 'PURCHASE_RETURN'].includes(String(entry.type));
  const kind = ['RECEIPT', 'PAYMENT'].includes(String(entry.type)) ? 'RECEIPT' : isReturn ? 'BILL' : 'JOURNAL';
  const date = String(entry.date);
  await ctx.db.transaction(async (tx) => {
    for (const b of q.bills) {
      await tx.insert(billAllocations).values({ companyId: ctx.companyId, voucherId: q.entryId, billId: b.billId, amount: r2(b.amount), kind: kind as never, date, partyId: q.partyId, ledgerPeriod: ctx.period, extra: { from: 'Adjustment Module' } } as never);
      // a return settles itself by the same amount (as the old SalPurBillAdustMst pair)
      if (isReturn) await tx.insert(billAllocations).values({ companyId: ctx.companyId, voucherId: q.entryId, billId: q.entryId, amount: -r2(b.amount), kind: 'BILL' as never, date, partyId: q.partyId, ledgerPeriod: ctx.period, extra: { from: 'Adjustment Module' } } as never);
    }
    await tx.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'vouchers', entityId: q.entryId, action: 'UPDATE', summary: `Voucher No : ${entry!.number} Updated From Adjustment Modual.` });
  });
  return { message: 'Save Successfully....', adjusted: total };
}
