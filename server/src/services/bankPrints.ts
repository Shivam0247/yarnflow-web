/**
 * The bank form's own prints (old FrmBankMst tool bar):
 *   Slip Print   — the bank deposit slip of one slip no (old ShowDateWise Fmode 'BankSlip', book report BANK_SLIP.RPT):
 *                  every receipt of the bank account with that slip no in this year, with the party, its bank, the
 *                  cheque no / date and the amount;
 *   Cheque Print — the cheque payments of a bank account between two dates (old frmChequePrint 'BankChqPrint',
 *                  book report CHEQUE_<bank>.RPT), to print on the cheque leaves.
 */
import { sql } from 'drizzle-orm';
import type { Ctx } from './context.js';
import { getCompany } from './admin.js';

type Row = Record<string, unknown>;

export async function slipPrint(ctx: Ctx, type: string, bankAccountId: number, slipNo: string) {
  const company = await getCompany(ctx);
  const bank = (await ctx.db.execute<Row>(sql`select id, name, extra->>'P_BnkACNo' as "acNo", extra->>'P_BnkIFSCcode' as ifsc, extra->>'P_BnkBraName' as branch from accounts where id = ${bankAccountId}`)).rows[0] ?? null;
  const rows = (await ctx.db.execute<Row>(sql`
    select v.id, v.number, v.date, v.amount, v.instrument_no as "chequeNo", v.instrument_date as "chequeDate", v.extra->>'partyBank' as "partyBank",
      coalesce(nullif(p.print_name, ''), p.name) as party, p.city
    from vouchers v join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and v.fy_id = ${ctx.fyId} and v.type = ${type} and v.bank_account_id = ${bankAccountId}
      and coalesce(v.extra->>'slipNo', '') = ${slipNo} and v.status <> 'CANCELLED'
    order by v.date, v.number, v.id`)).rows;
  return { company, bank, slipNo, rows };
}

export async function chequePrint(ctx: Ctx, bankAccountId: number, from: string, to: string) {
  const company = await getCompany(ctx);
  const bank = (await ctx.db.execute<Row>(sql`select id, name, extra->>'P_BnkACNo' as "acNo" from accounts where id = ${bankAccountId}`)).rows[0] ?? null;
  const rows = (await ctx.db.execute<Row>(sql`
    select v.id, v.number, v.date, v.amount, v.instrument_no as "chequeNo", coalesce(v.instrument_date, v.date) as "chequeDate",
      coalesce(nullif(p.print_name, ''), p.name) as party
    from vouchers v join accounts p on p.id = v.party_id
    where v.company_id = ${ctx.companyId} and v.type = 'PAYMENT' and v.bank_account_id = ${bankAccountId} and v.mode = 'CHEQUE'
      and v.date between ${from} and ${to} and v.status <> 'CANCELLED'
    order by v.date, v.instrument_no, v.id`)).rows;
  return { company, bank, from, to, rows };
}
