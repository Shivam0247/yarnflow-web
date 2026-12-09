/**
 * Add/Less on a bank / cash receipt or payment — the old FrmBillAdjustment's Add/Less panel (DtBillJv → RecJVMst).
 *
 * In the old Bill Adjustment a bill's Add/Less amount is booked to one or more accounts (Vatav Kasar, Cash Discount,
 * Rate Diff, TDS Receivable 194Q, Late Payment Charge … — PartyMst.P_InvType 'BANK RECEIPT' / 'BANK RECEIPT TDS' on a
 * receipt, 'BANK PAYMENT' / 'TDS' on a payment, or any account picked), each row with Per / Qty / G.S.T. / Amount and
 * its D / C type. Saving the receipt makes one journal per row (BtnSave_Click → RecJVMst + JVMst, JV_Reff = the
 * receipt): a C row a credit note (CRNT, book "AUTO CREDIT NOTE"), a D row a debit note (DBNT, "AUTO DEBIT NOTE"),
 * dated as the receipt, Jv_Pcode the party, Jv_SecndPcode the row's account, JV_MainRmk "<bill no> - <BANKREC…>",
 * the bill no / date and cheque no on it, the HSN of form setting 44, and for a G.S.T. % the amount entered taken as
 * tax-inclusive (JvBeforeTax = Amt ÷ (100 + %) × 100, the rest CGST + SGST, or IGST out of state). With "Not On
 * Account?" ticked (the default) the note is adjusted against the bill (JVBillAdustMst): on a receipt a C note
 * settles the bill (+), a D note opens it again (−); on a payment the other way round. Saving the receipt again,
 * or deleting it, removes the notes it made first (old: Delete From JVMst Where JV_Reff = …).
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, billAllocations, books, companies, vouchers } from '../db/schema.js';
import { unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import type { Ctx } from './context.js';
import { SYS, sysAccount } from './setup.js';
import { TYPES, type TypeDef } from './types.js';

export const deductionSchema = z.object({
  billId: z.coerce.number().int().positive(),
  accountId: z.coerce.number().int().positive(),
  per: z.coerce.number().optional().nullable(),
  qty: z.coerce.number().optional().nullable(),
  amount: z.coerce.number().positive(),
  dc: z.enum(['C', 'D']),
  gstRate: z.coerce.number().min(0).max(28).optional().nullable(),
  /** old "Not On Account?" (ticked by default): the note is adjusted against the bill */
  notOnAccount: z.boolean().optional().nullable()
});
export type DeductionIn = z.infer<typeof deductionSchema>;

const dmy = (d: string | null | undefined) => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '');

/** the old Ftype written on the note's main remark */
function ftypeOf(def: TypeDef, cash: boolean) {
  return def.type === 'RECEIPT' ? (cash ? 'CASHREC' : 'BANKREC') : cash ? 'CASHPAY' : 'BANKPAY';
}

/** the notes a receipt / payment made: by the new link, or (migrated) by the old JV codes it kept (RecJVMst.Rec_JV) */
async function notesOf(ctx: Ctx, v: { id: number; extra: unknown }) {
  const x = (v.extra as Record<string, unknown> | null) ?? {};
  const legacy = Array.isArray(x.deductions) ? (x.deductions as Record<string, unknown>[]).map((d) => String(d.Rec_JV ?? '')).filter(Boolean) : [];
  const res = await ctx.db.execute<{ id: number }>(sql`
    select id from vouchers where company_id = ${ctx.companyId} and type in ('CREDIT_NOTE', 'DEBIT_NOTE')
      and ((extra->>'fromVoucherId') = ${String(v.id)}
        ${legacy.length ? sql`or split_part(legacy_code, '/', 1) in ${sql.raw('(' + legacy.map((c) => `'${c.replace(/'/g, "''")}'`).join(',') + ')')}` : sql``})`);
  return res.rows.map((r) => Number(r.id));
}

/** remove the notes made by a receipt / payment (before it is saved again or deleted) */
export async function releaseNotes(ctx: Ctx, v: { id: number; extra: unknown }) {
  const ids = await notesOf(ctx, v);
  if (!ids.length) return 0;
  // ledger entries, lines and settlements go with the voucher (on delete cascade)
  await ctx.db.delete(vouchers).where(inArray(vouchers.id, ids));
  return ids.length;
}

/** the company's note book: the "AUTO CREDIT NOTE" / "AUTO DEBIT NOTE" book (old BookDetail Top 1 of its type) */
async function noteBook(ctx: Ctx, type: 'CREDIT_NOTE' | 'DEBIT_NOTE') {
  const res = await ctx.db.execute<{ id: number }>(sql`
    select id from books where company_id = ${ctx.companyId} and voucher_type = ${type} and is_active
    order by (legacy_type in (34, 35)) desc nulls last, (name ilike '%auto%') desc, is_default desc, id limit 1`);
  const id = res.rows[0]?.id;
  if (!id) throw unprocessable(`Create a ${type === 'CREDIT_NOTE' ? 'credit' : 'debit'} note book first`);
  return Number(id);
}

/** form setting 44 "HSN Coded For CRNT And DBNT?" (old FormSettingMst): the HSN put on the notes */
async function noteHsn(ctx: Ctx) {
  const r = (await ctx.db.execute<{ v: string | null }>(sql`
    select case when (extra->'formSettings'->'44'->>'on')::boolean then extra->'formSettings'->'44'->>'value' end as v
    from companies where id = ${ctx.mcId}`)).rows[0];
  return r?.v ? String(r.v) : '';
}

/** make the notes of a saved receipt / payment and keep what was entered on it (extra.deductions) */
export async function makeNotes(ctx: Ctx, def: TypeDef, v: typeof vouchers.$inferSelect, deductions: DeductionIn[]) {
  // the document service makes the notes; imported here to keep the module graph one-way at load time
  const { createDoc } = await import('./documents.js');
  const rows = deductions.filter((d) => d.amount > 0);
  if (!rows.length) {
    await ctx.db.execute(sql`update vouchers set extra = nullif(coalesce(extra, '{}'::jsonb) - 'deductions', '{}'::jsonb) where id = ${v.id}`);
    return [];
  }
  if (!v.partyId) throw unprocessable('Select the party first');
  const bills = await ctx.db.select().from(vouchers).where(and(inArray(vouchers.id, [...new Set(rows.map((d) => d.billId))]), eq(vouchers.companyId, ctx.companyId)));
  const accs = await ctx.db.select({ id: accounts.id, name: accounts.name }).from(accounts).where(inArray(accounts.id, [...new Set(rows.map((d) => d.accountId))]));
  const [party] = await ctx.db.select().from(accounts).where(eq(accounts.id, v.partyId));
  const [company] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const stateCode = party?.stateCode || party?.gstin?.slice(0, 2) || company?.stateCode;
  const interState = !!stateCode && !!company?.stateCode && stateCode !== company.stateCode;
  const [bank] = v.bankAccountId ? await ctx.db.select({ kind: accounts.kind }).from(accounts).where(eq(accounts.id, v.bankAccountId)) : [];
  const ftype = ftypeOf(def, bank?.kind === 'CASH');
  const hsn = await noteHsn(ctx);
  const S = (code: string) => sysAccount(ctx.db, ctx.mcId, code);
  const out: Record<string, unknown>[] = [];
  for (const d of rows) {
    const bill = bills.find((b) => b.id === d.billId);
    if (!bill || bill.partyId !== v.partyId) throw unprocessable(`Bill ${d.billId} is not a bill of this party`);
    const acc = accs.find((a) => a.id === d.accountId);
    if (!acc) throw unprocessable('Add/Less account not found');
    const noteDef = d.dc === 'C' ? TYPES.CREDIT_NOTE : TYPES.DEBIT_NOTE;
    const amt = r2(d.amount);
    const rate = Number(d.gstRate) || 0;
    // as the old note: JvBeforeTax = Amt ÷ ((100 + %) ÷ 100), each tax worked out on it (CGST = SGST = before × % ÷ 2 ÷ 100,
    // IGST = before × % ÷ 100); the account takes what is left of the amount
    const before = rate > 0 ? r2(amt / ((100 + rate) / 100)) : amt;
    const igst = rate > 0 && interState ? r2(before * rate / 100) : 0;
    const cgst = rate > 0 && !interState ? r2(before * rate / 2 / 100) : 0;
    const sgst = cgst;
    // the party on its side (credit note: credited, debit note: debited), the G.S.T. on the other; the row's account
    // takes the rest (journal form with a second account, as the old auto notes)
    const side = (a: number) => (d.dc === 'C' ? { debit: a, credit: 0 } : { debit: 0, credit: a });
    const taxSide = (a: number) => (d.dc === 'C' ? { debit: 0, credit: a } : { debit: a, credit: 0 });
    const lines: Record<string, unknown>[] = [{ accountId: v.partyId, ...side(amt), description: null }];
    if (cgst) lines.push({ accountId: await S(SYS.CGST_OUT), ...taxSide(cgst) });
    if (sgst) lines.push({ accountId: await S(SYS.SGST_OUT), ...taxSide(sgst) });
    if (igst) lines.push({ accountId: await S(SYS.IGST_OUT), ...taxSide(igst) });
    const extra: Record<string, string> = {
      jvFormat: '1', secondAccountId: String(acc.id), secondAccount: acc.name, billNo: bill.number, billDate: dmy(bill.date),
      beforeTax: String(before), gstTranType: party?.gstin ? 'CDNR' : 'CDNUR', fromVoucherId: String(v.id), jvReff: v.number,
      ...(hsn ? { hsn } : {}), ...(v.instrumentNo ? { chequeNo: v.instrumentNo } : {}),
      ...(rate ? { gstPct: String(rate) } : {}), ...(cgst ? { cgst: String(cgst), cgstPct: String(rate / 2), sgst: String(sgst), sgstPct: String(rate / 2) } : {}),
      ...(igst ? { igst: String(igst), igstPct: String(rate) } : {}),
      ...(d.per ? { per: String(d.per) } : {}), ...(d.qty ? { qty: String(d.qty) } : {})
    };
    const note = (await createDoc(ctx, noteDef, {
      format: 'journal', bookId: await noteBook(ctx, noteDef.type as 'CREDIT_NOTE' | 'DEBIT_NOTE'), date: v.date, partyId: v.partyId, brokerId: bill.brokerId ?? undefined,
      refNo: bill.number, refDate: bill.date, narration: `${bill.number} - ${ftype}`, remark: `${bill.number} - ${ftype}`, lines, extra
    })) as { id: number; number: string };
    // "Not On Account?" ticked: adjusted against the bill (old JVBillAdustMst); a receipt's C note settles it (+),
    // its D note opens it again (−); a payment the other way round
    const onBill = d.notOnAccount !== false;
    if (onBill) {
      const settles = def.type === 'RECEIPT' ? d.dc === 'C' : d.dc === 'D';
      await ctx.db.insert(billAllocations).values({ companyId: ctx.companyId, voucherId: note.id, billId: bill.id, amount: settles ? amt : -amt, kind: 'JOURNAL', date: v.date, partyId: v.partyId, ledgerPeriod: ctx.period, extra: { fromVoucherId: v.id } });
    }
    out.push({ billId: bill.id, billNo: bill.number, billDate: bill.date, accountId: acc.id, accountName: acc.name, per: d.per ?? null, qty: d.qty ?? null, amount: amt, dc: d.dc, gstRate: rate || null, notOnAccount: onBill, noteId: note.id, noteNumber: note.number, noteType: noteDef.type });
  }
  await ctx.db.execute(sql`update vouchers set extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('deductions', ${JSON.stringify(out)}::jsonb) where id = ${v.id}`);
  return out;
}

/** the Add/Less rows of a receipt / payment as the screen shows them — new ones as saved, migrated ones (old RecJVMst
 *  kept on the receipt) with their bill, account and note found by the old codes */
export async function deductionsOf(ctx: Ctx, v: { id: number; extra: unknown }) {
  const x = (v.extra as Record<string, unknown> | null) ?? {};
  const rows = Array.isArray(x.deductions) ? (x.deductions as Record<string, unknown>[]) : [];
  if (!rows.length) return [];
  if (rows[0].billId !== undefined) return rows;
  const billCodes = [...new Set(rows.map((r) => String(r.RecJV_BillCode ?? '')).filter(Boolean))];
  const accCodes = [...new Set(rows.map((r) => String(r.RecJV_AcCode ?? '')).filter(Boolean))];
  const jvCodes = [...new Set(rows.map((r) => String(r.Rec_JV ?? '')).filter(Boolean))];
  const q = (arr: string[]) => sql.raw('(' + (arr.length ? arr.map((c) => `'${c.replace(/'/g, "''")}'`).join(',') : "''") + ')');
  // the bill: a sale / purchase bill, or a debit / credit note billed on its own (old codes of journals and bills can
  // meet, so the one with the bill no written on the row, in this ledger period, first)
  const billNos = [...new Set(rows.map((r) => String(r.Rec_Bill ?? '')).filter(Boolean))];
  const billRows = (await ctx.db.execute<{ id: number; code: string; number: string; date: string }>(sql`
    select v.id, split_part(v.legacy_code, '/', 1) as code, v.number, v.date from vouchers v
    where v.company_id = ${ctx.companyId} and split_part(v.legacy_code, '/', 1) in ${q(billCodes)} and v.type not in ('RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL')
    order by (v.number in ${q(billNos)}) desc, (v.ledger_period = ${ctx.period}) desc, (v.net_amount <> 0) desc, v.id desc`)).rows;
  const accRows = (await ctx.db.execute<{ id: number; code: string; name: string }>(sql`
    select id, legacy_code as code, name from accounts where company_id = ${ctx.mcId} and legacy_code in ${q(accCodes)}`)).rows;
  // the bill the receipt itself adjusted, where the old codes give more than one
  const adjusted = new Set((await ctx.db.execute<{ id: number }>(sql`select bill_id as id from bill_allocations where voucher_id = ${v.id}`)).rows.map((x) => Number(x.id)));
  const noteRows = (await ctx.db.execute<{ id: number; code: string; number: string; type: string }>(sql`
    select id, split_part(legacy_code, '/', 1) as code, number, type from vouchers
    where company_id = ${ctx.companyId} and type in ('CREDIT_NOTE', 'DEBIT_NOTE') and split_part(legacy_code, '/', 1) in ${q(jvCodes)}`)).rows;
  return rows.map((r) => {
    const cands = billRows.filter((y) => y.code === String(r.RecJV_BillCode));
    const b = cands.find((y) => adjusted.has(Number(y.id))) ?? cands.find((y) => y.number === String(r.Rec_Bill)) ?? cands[0];
    const a = accRows.find((y) => y.code === String(r.RecJV_AcCode));
    const n = noteRows.find((y) => y.code === String(r.Rec_JV));
    return {
      billId: b ? Number(b.id) : null, billNo: b?.number ?? String(r.Rec_Bill ?? ''), billDate: b?.date ?? null, accountId: a ? Number(a.id) : null, accountName: a?.name ?? String(r.RecJV_AcCode ?? ''),
      per: Number(r.RecJV_Per) || null, qty: Number(r.RecJV_Qty) || null, amount: Number(r.RecJV_Amt) || 0, dc: String(r.RecJV_DCType || 'C'), gstRate: Number(r.RecJV_GstSlab) || null,
      notOnAccount: String(r.RecJv_IsOnAccount ?? '1') !== '0', noteId: n ? Number(n.id) : null, noteNumber: n?.number ?? null, noteType: n?.type ?? null
    };
  });
}
