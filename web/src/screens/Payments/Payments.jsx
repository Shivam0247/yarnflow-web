/* eslint-disable */
// Payments — converted 1:1 from the YarnFlow design (Payments.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './Payments.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Bank / cash receipt and payment — the old software's FrmBankMst (BankCash layout of BANK RECEIPT THE SURAT PEOPLES
 * CO OP BANK LTD.), field for field:
 *   tool bar  Option (Bank Master · Narration Master · Party Master) · Show Record · |< < [Search Voucher No] > >| · Voucher Print
 *   row 1     Bank Account (Cash Account) · Balance · Mode · Coll Id (bank receipt only)
 *   row 2     Voucher No · Date (Day :<weekday>) · Slip No. · Search Bill No · Daily CC Limit
 *   grid      Party Name · Bank Name (bank receipt / return) · Cheque No (not cash) · Amount (Σ) · Bill No · Remark
 *   Remark, then Save (F2) · Delete · Cancel · Close (Esc); docked Party Details / Adjust Bill Details, Show Vouchers.
 * Keys as old: Enter walks Bank Account → Date → Slip No. → Search Bill No → the grid; Enter on Bill No opens the Bill
 * Adjustment (old FrmBillAdjustment: tick bills, Adj Amount, "Adjust Remaining Amount As On Account?"); Date: + / − a
 * day, T today; Search Bill No + Enter finds the open bill's party (old FindPartyFromBillNo); Alt+H Show Record;
 * Ctrl+Home / PgUp / PgDn / End through the book. The bank account decides the book (its receipt / payment book).
 * One party a voucher on a bank form (old: a new row only on the cash forms, "Do You Want To Add New Row?").
 * Slip No.: the book's next slip no for the bank (old GenerateSlipNo) on a new form, kept after a save for the next
 * cheque of the same deposit slip. Bank payment: C.C. Limit (P_CrLimit) and the old CheckCCLimit on amount, bill
 * adjustment and save; cheque no = the bank's latest cheque no + 1 (form setting 27). Cash payment over form setting
 * 70 (10000): the old income-tax message, only an admin may save. A blocked party is refused only with rule 214.
 * Bill Adjustment as the old FrmBillAdjustment: Int (%) 18, Diff.Days, Per Day Int, Basic Int., GST(%), With GST Amt,
 * Difference, Cal Dis(%/Rs), Add/Less (Net − received − this adjustment when ticked); Enter on Add/Less opens the
 * Add/Less panel (the form's BANK RECEIPT / BANK PAYMENT accounts, Per / Qty / G.S.T. / Amount / D-C, Not On Account?)
 * and saving makes an auto credit / debit note for each row adjusted against its bill (server receiptNotes.ts).
 */
const SLUG = { r: 'receipts', p: 'payments', rr: 'receipt-returns', pr: 'payment-returns', c: 'contras' };
// old Transaction > Cash: Cash Reciept / Cash Payment Voucher — the same form on the cash accounts (FillBankAccountList by Ftype)
const CASHK = { cr: 'r', cp: 'p' };
// the old forms opened from the menu on a Bank / Cash form: On Account (BANKRECON …) and Reco Opening (BANKRECOPN …) —
// [kind, cash form, old Ftype]
const SUBK = { ron: ['r', false, 'BANKRECON'], pon: ['p', false, 'BANKPAYON'], cron: ['r', true, 'CASHRECON'], cpon: ['p', true, 'CASHPAYON'], ropn: ['r', false, 'BANKRECOPN'], popn: ['p', false, 'BANKPAYOPN'] };
const SUBT = { BANKRECON: 'Bank Reciept On Account Voucher', BANKPAYON: 'Bank Payment On Account Voucher', CASHRECON: 'Cash Reciept On Account Voucher', CASHPAYON: 'Cash Payment On Account Voucher', BANKRECOPN: 'Bank Receipt Reco Opening', BANKPAYOPN: 'Bank Payment Reco Opening' };
const VT = { r: 'RECEIPT', p: 'PAYMENT', rr: 'RECEIPT_RETURN', c: 'CONTRA' };
const MODES = ['CASH', 'CHEQUE', 'IMPS', 'NEFT', 'OFFLINE', 'RTGS', 'TRANSFER']; // old DescriptionMst CHEQUEMODE
const MODE_ENUM = { CASH: 'CASH', CHEQUE: 'CHEQUE', NEFT: 'NEFT', RTGS: 'RTGS', UPI: 'UPI' };
// old Bill Adjustment layouts (BillAdjustment/BANKREC/P0103 and BillAdjustment/BANKPAY/P010721), in their order
const BA_COLS = {
  r: [['no', 'Bill No'], ['dt', 'Date'], ['net', 'Net Amt', 'r'], ['paid', 'Paid Amt', 'r'], ['rem', 'Remain Amt', 'r'], ['qty', 'Qty', 'r'], ['brk', 'Broker'], ['intp', 'Int (%)', 'r'], ['diff', 'Difference', 'r'],
    ['book', 'Book Name'], ['cdp', 'Cal Dis(%)', 'r'], ['cdr', 'Cal Dis(Rs)', 'r'], ['tdisc', 'Tot. Discount', 'r'], ['brand', 'Brand'], ['cp', 'Collection Person'], ['tfr', 'Tot. Frieght', 'r'], ['avg', 'Avg Rate', 'r'],
    ['adj', 'Adj Amount', 'r'], ['al', 'Add/Less', 'r'], ['cr', 'Cr.Days', 'r'], ['dd', 'Diff.Days', 'r'], ['pdi', 'Per Day Int', 'r'], ['bi', 'Basic Int.', 'r'], ['gst', 'GST(%)', 'r'], ['wg', 'With GST Amt', 'r']],
  p: [['no', 'Bill No'], ['dt', 'Date'], ['net', 'Net Amt', 'r'], ['paid', 'Paid Amt', 'r'], ['rem', 'Remain Amt', 'r'], ['qty', 'Qty', 'r'], ['brk', 'Broker'], ['intp', 'Int (%)', 'r'], ['diff', 'Difference', 'r'],
    ['book', 'Book Name'], ['cdp', 'Cal Dis(%)', 'r'], ['cdr', 'Cal Dis(Rs)', 'r'], ['adj', 'Adj Amount', 'r'], ['al', 'Add/Less', 'r'], ['cr', 'Cr.Days', 'r'], ['dd', 'Diff.Days', 'r'], ['pdi', 'Per Day Int', 'r'],
    ['bi', 'Basic Int.', 'r'], ['gst', 'GST(%)', 'r'], ['wg', 'With GST Amt', 'r']]
};
const TITLES = { r: 'Bank Receipt Voucher', p: 'Bank Payment Voucher', rr: 'Bank Receipt Return Voucher', pr: 'Bank Payment Return Voucher', c: 'Contra Voucher', cr: 'Cash Receipt Voucher', cp: 'Cash Payment Voucher' };
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
let KEYSEQ = 1;
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { kind: 'r', f: this.blank(), rows: [this.blankRow()], cur: 0, note: '', err: false, busy: false, edit: null, ba: null, menu: false, dock: 'p', show: false, sv: null, svq: '' };
  }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  n(v) { return Number(String(v ?? '').replace(/[₹,\s]/g, '')) || 0; }
  inr(v, d = 2) { const x = Number(v) || 0; const s = Math.abs(x).toFixed(d); let [i, f] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (x < 0 ? '-' : '') + rest + l3 + (f ? '.' + f : ''); }
  // old CleareText: today, Mode CHEQUE (cash: CASH), everything else empty
  blank() { return { bankAccountId: '', bookId: '', modeName: 'CHEQUE', collId: '', date: this.today(), slipNo: '', searchBill: '', remark: '' }; }
  // jv: the Add/Less rows of each adjusted bill (bill id → rows), noa: its "Not On Account?" (old DtBillJv / RecJVMst)
  blankRow() { return { key: KEYSEQ++, partyId: '', bankName: '', chequeNo: '', amount: '', billNo: '', allocs: null, narr: '', chqDate: '', jv: {}, noa: {} }; }
  fail(m) { this.setState({ note: m, err: true }); return null; }
  focusId(id) { setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); try { el.select && el.select(); } catch (e) {} } }, 30); }

  componentDidMount() {
    const api = this.api(); if (!api) return;
    let k = 'r'; let ed = null;
    try { const want = window.localStorage.getItem('yf-pay-kind'); if (want) { window.localStorage.removeItem('yf-pay-kind'); if (SUBK[want]) { k = SUBK[want][0]; this._cash = SUBK[want][1]; this._sub = SUBK[want][2]; } else if (SLUG[want]) k = want; else if (CASHK[want]) { k = CASHK[want]; this._cash = true; } } ed = JSON.parse(window.localStorage.getItem('yf-pay-edit') || 'null'); if (ed) { window.localStorage.removeItem('yf-pay-edit'); k = SLUG[ed.k] ? ed.k : k; } } catch (e) {}
    this.setState({ kind: k, cashForm: this._cash === true ? true : SLUG[k] && k !== 'c' && !ed ? false : undefined, sub: this._sub || '' }); this._sub = '';
    // the Transaction menu picks the form while this page is open (Bank Receipt / Return / Payment)
    this.onPayKind = (e) => { try { window.localStorage.removeItem('yf-pay-kind'); } catch (x) {} const d = e.detail; if (SUBK[d]) this.setKind(SUBK[d][0], SUBK[d][1], SUBK[d][2]); else if (CASHK[d]) this.setKind(CASHK[d], true); else if (d && SLUG[d]) this.setKind(d, false); };
    try { window.addEventListener('yf-pay-kind', this.onPayKind); } catch (x) {}
    this.onKeys = (e) => this.globalKey(e);
    // old GridControlAccount_ProcessGridKey (cash forms): Enter past the last row's last column asks for a new row
    this.onEnterAct = (e) => {
      if (!e.detail || e.detail.name !== 'addrow') return;
      if (window.confirm('Do You Want To Add New Row?')) this.addRow(); else this.focusId('p-rmk');
    };
    try { window.addEventListener('keydown', this.onKeys); document.addEventListener('yf-enter', this.onEnterAct); } catch (e) {}
    this.init(k).then(() => { if (ed && ed.id) this.openDoc(k, ed.id); });
  }
  componentWillUnmount() { try { window.removeEventListener('yf-pay-kind', this.onPayKind); } catch (x) {} try { window.removeEventListener('keydown', this.onKeys); document.removeEventListener('yf-enter', this.onEnterAct); } catch (e) {} }
  async init(k) {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups();
      this.setState({ lk });
      const bank = this.defaultBank(lk, k);
      await this.setBank(bank ? String(bank.id) : '', k, true);
      let pre = null; try { pre = JSON.parse(window.localStorage.getItem('yf-pay-party') || 'null'); if (pre) window.localStorage.removeItem('yf-pay-party'); } catch (e) {}
      if (pre && pre.id) { this.setRow(0, { partyId: String(pre.id) }); this.partyChosen(0, String(pre.id)); }
      setTimeout(() => this.focusId('p-bank'), 200);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** the books of this kind with their bank account (old FillBankAccountList by Ftype) */
  booksOf(lk, k) { return (lk.books || []).filter((b) => b.voucherType === VT[k]); }
  /** the bank account first shown: the one of the type's most used book (old LookUpEditBankAc.ItemIndex = 0) */
  defaultBank(lk, k, cfArg) {
    const cf = k === 'c' ? undefined : cfArg !== undefined ? cfArg : this.state.cashForm ?? this._cash;
    const acc = (lk.banks || []).filter((a) => cf === undefined || (cf ? a.kind === 'CASH' : a.kind !== 'CASH'));
    const bs = this.booksOf(lk, k).filter((b) => b.bankAccountId && acc.some((a) => a.id === b.bankAccountId));
    const def = bs.find((b) => b.isDefault) || bs[0];
    return def ? acc.find((a) => a.id === def.bankAccountId) || null : acc[0] || null;
  }
  /** choosing the bank account chooses its book (BookMst Bok_BankAccount) and the voucher no */
  async setBank(id, k = this.state.kind, quiet) {
    const api = this.api(); const lk = this.state.lk || {};
    const bks = this.booksOf(lk, k).filter((b) => id && String(b.bankAccountId) === String(id));
    let book = bks[0] || null;
    if (bks.length > 1 && api) { try { const u = await api.get('/vouchers/' + SLUG[k] + '/book-usage'); const top = (u || []).find((x) => bks.some((b) => b.id === x.id)); if (top) book = bks.find((b) => b.id === top.id); } catch (e) {} }
    if (!book) { const any = this.booksOf(lk, k); book = any.find((b) => b.isDefault) || any[0] || null; }
    const acc = (lk.banks || []).find((a) => String(a.id) === String(id));
    const cash = acc && acc.kind === 'CASH';
    const f = { ...this.state.f, bankAccountId: id ? String(id) : '', bookId: book ? String(book.id) : '' };
    if (!this.state.edit) f.modeName = cash ? 'CASH' : f.modeName === 'CASH' ? 'CHEQUE' : f.modeName || 'CHEQUE';
    this.setState({ f, note: quiet ? this.state.note : '', err: false, sv: null, bal: null });
    if (!this.state.edit) { this.number(k, book ? book.id : null); this.slip(k, book ? book.id : null, id); }
    if (id) this.loadBal(id);
    if (this.state.show) this.loadShow();
  }
  /** old OnPartySelection for the bank account: its balance as on today (PartyDetailPro) and C.C. limit (P_CrLimit) */
  async loadBal(id) {
    const api = this.api(); if (!api || !id) return;
    try { const r = await api.get('/accounts/' + id + '/balance', { asOn: this.iso(this.today()) }); if (String(this.state.f.bankAccountId) === String(id)) this.setState({ bal: r }); } catch (e) {}
  }
  /** old GenerateSlipNo: the book's next slip no for this bank account */
  async slip(k, bookId, bankId) {
    const api = this.api(); if (!api || !bankId) return;
    try { const r = await api.get('/vouchers/' + SLUG[k] + '/next-slip', { bookId: bookId || undefined, bankAccountId: bankId }); if (!this.state.edit && this.state.kind === k && String(this.state.f.bankAccountId) === String(bankId)) this.setState({ f: { ...this.state.f, slipNo: r.slipNo || '' } }); } catch (e) {}
  }
  /** old CheckCCLimit (bank payment only): the C.C. / bank limit with this payment; false (after its message) when over */
  ccOk() {
    if (this.state.kind !== 'p' || this.isCash()) return true;
    const b = this.state.bal; if (!b) return true;
    const limit = Number(b.creditLimit) || 0; const bal = Math.abs(Number(b.balance) || 0); const cr = Number(b.balance) < 0;
    const r0 = this.state.rows[0]; const tot = this.n(r0 && r0.amount);
    if (limit !== 0 && bal > 0) {
      if (cr) { const rem = limit - (bal + tot); if (rem < 0) { window.alert(' Your C.C. Limit Is Over. \r\n Total Limit : ' + limit + ' \r\n Bank Balance : ' + bal + ' \r\n Balance Limit : ' + rem.toFixed(2)); return false; } }
      else if (limit > 0) { const rem = limit - tot; if (rem < 0) { window.alert(' Your Bank Limit Is Over. \r\n Total Limit : ' + limit + ' \r\n Bank Balance : ' + bal + ' \r\n Balance Limit : ' + rem.toFixed(2)); return false; } }
    }
    return true;
  }
  async number(k, bookId) {
    const api = this.api(); if (!api) return;
    this.setState({ nextNo: '' });
    try { const nx = await api.get('/vouchers/' + SLUG[k] + '/next-number', bookId ? { bookId } : undefined); if (this.state.kind === k) this.setState({ nextNo: nx.number }); }
    catch (e) { if (this.state.kind === k) this.setState({ nextNo: '', note: api.message(e), err: true }); }
  }
  isCash() { const lk = this.state.lk || {}; const a = (lk.banks || []).find((x) => String(x.id) === String(this.state.f.bankAccountId)); return !!(a && a.kind === 'CASH'); }

  /* ------------------------------------------------------------------------------------ rows */
  setRow(i, patch) { const rows = this.state.rows.slice(); rows[i] = { ...rows[i], ...patch }; this.setState({ rows, note: this.state.err ? '' : this.state.note, err: false }); }
  addRow() { const rows = this.state.rows.concat([this.blankRow()]); this.setState({ rows, cur: rows.length - 1 }); this.focusId('pr-' + rows[rows.length - 1].key + '-p'); }
  delRow(i) {
    const r = this.state.rows[i];
    if ((r.partyId || r.amount) && !window.confirm('Are You Sure Want To Delete Selected Item?')) return;
    let rows = this.state.rows.filter((_, j) => j !== i); if (!rows.length) rows = [this.blankRow()];
    this.setState({ rows, cur: Math.min(this.state.cur, rows.length - 1) });
  }
  /** a party chosen on a row: its bank (old GetSelectedPartyBank — the party master's bank), and for a cheque payment the next cheque */
  async partyChosen(i, id) {
    const api = this.api(); const lk = this.state.lk || {}; const k = this.state.kind;
    const a = (lk.ledgers || []).find((x) => String(x.id) === String(id));
    const r = this.state.rows[i];
    const patch = { partyId: String(id), allocs: r.partyId === String(id) ? r.allocs : null, billNo: r.partyId === String(id) ? r.billNo : '' };
    this.setRow(i, patch);
    this.setState({ cur: i });
    if ((k === 'r' || k === 'rr') && !(this.state.edit && this.rule(k === 'r' ? 'BANKREC' : 'BANKRECRTN', 52, true))) this.partyBank(i, id, a);
    if (k === 'p' && this.state.f.modeName === 'CHEQUE' && !r.chequeNo && api && this.state.f.bankAccountId) this.nextCheque(i);
  }
  /** old GetSelectedPartyBank: the bank of the party's latest bank / cash entry of any kind (Select Top 1 RecS_PbnkAc … Order By Rec_VchDt
   *  Desc); with form setting 189 on, the party master's bank instead. Setting 52 keeps it in Edit mode. */
  async partyBank(i, id, a) {
    const api = this.api(); const k = this.state.kind;
    let bank = '';
    if (this.rule(k === 'r' ? 'BANKREC' : 'BANKRECRTN', 189, true)) bank = (a && a.bankName) || '';
    else if (api) { try { const r = await api.get('/accounts/' + id + '/last-party-bank'); bank = (r && r.bankName) || ''; } catch (e) {} }
    const row = this.state.rows[i]; if (!row || String(row.partyId) !== String(id)) return;
    this.setRow(i, { bankName: bank });
  }
  /** old UpdateCheueNo (form setting 27 on bank payment): the bank's last cheque no + 1 */
  async nextCheque(i) {
    const api = this.api(); if (!api) return;
    try { const r = await api.get('/vouchers/payments/next-cheque', { bankAccountId: this.state.f.bankAccountId }); if (r.chequeNo && !this.state.rows[i].chequeNo) this.setRow(i, { chequeNo: r.chequeNo }); } catch (e) {}
  }
  /** old GridViewAccount_FocusedColumnChanged: a cheque no already used by the party (receipt) / from the bank (payment) */
  async chequeCheck(i) {
    const api = this.api(); const r = this.state.rows[i]; const k = this.state.kind;
    if (!api || !r || !String(r.chequeNo || '').trim() || (k !== 'r' && k !== 'p') || this.state.edit) return;
    try {
      const q = { view: 'header', pageSize: 5, q: String(r.chequeNo).trim(), fields: 'number,instrumentNo,partyId,bankAccountId' };
      const res = await api.get('/vouchers/' + SLUG[k], q);
      const same = (res.data || []).filter((x) => String(x.instrumentNo || '').trim() === String(r.chequeNo).trim() && (k === 'r' ? String(x.partyId) === String(r.partyId) : String(x.bankAccountId) === String(this.state.f.bankAccountId)));
      if (!same.length) return;
      if (k === 'r') { if (!window.confirm('Cheque No Already Exists\n\nDuplicate Cheque. Continue?')) { this.setRow(i, { chequeNo: '' }); this.focusId('pr-' + r.key + '-c'); } }
      else { this.fail('Cheque No Already Exists'); this.focusId('pr-' + r.key + '-c'); }
    } catch (e) {}
  }

  /* -------------------------------------------------------------- Bill Adjustment (old FrmBillAdjustment) */
  async openAdj(i) {
    const api = this.api(); const r = this.state.rows[i]; const k = this.state.kind;
    if (!api || !r) return;
    if (k === 'c') return;
    if (!r.partyId) { this.fail('Please Select Party'); this.focusId('pr-' + r.key + '-p'); return; }
    if (!(this.n(r.amount) > 0)) { this.fail('Please Enter Amount'); this.focusId('pr-' + r.key + '-a'); return; }
    // old: the C.C. limit is checked before the bills open (bank payment)
    if (!this.ccOk()) return;
    const jv = JSON.parse(JSON.stringify(r.jv || {})); const noa = { ...(r.noa || {}) };
    this.setState({ ba: { i, bills: null, sel: {}, al: {}, ip: {}, dp: {}, jv, noa, pn: null, q: this.state.f.searchBill || '', hi: 0, auto: true }, note: '', err: false });
    try {
      // old CreateTable: the party's bills dated on or before the entry date (… Where BillDt <= date)
      const qy = { side: k === 'p' || k === 'pr' ? 'payable' : 'receivable', asOn: this.iso(this.state.f.date) || undefined }; if (this.state.edit) qy.exclude = this.state.edit.id; if (k === 'rr' || k === 'pr') qy.settled = '1';
      let bills = await api.get('/accounts/' + r.partyId + '/open-bills', qy);
      const sel = {}; const al = {};
      const have = new Set(bills.map((b) => b.id));
      (r.allocs || []).forEach((a) => { sel[a.billId] = String(a.amount); if (!have.has(a.billId)) bills = bills.concat([{ id: a.billId, number: a.number, date: a.date, net: a.net || a.amount, pending: a.amount, settled: a.amount, qty: 0 }]); });
      // a bill's Add/Less shown again from its rows (old: Σ of DtBillJv for the bill)
      Object.keys(jv).forEach((b) => { const v = this.jvSigned(jv[b]); if (v) al[b] = String(r2(v)); });
      const st = this.state.ba; if (!st || st.i !== i) return;
      this.setState({ ba: { ...st, bills, sel, al } });
      setTimeout(() => this.focusId('ba-q'), 60);
    } catch (e) { this.setState({ ba: null, note: api.message(e), err: true }); }
  }
  baRows() {
    const ba = this.state.ba; if (!ba || !ba.bills) return [];
    const q = String(ba.q || '').trim().toLowerCase();
    if (!q) return ba.bills;
    return ba.bills.filter((b) => [b.number, this.dmy(b.date), b.bookName, b.brokerName, b.brand].join(' ').toLowerCase().includes(q));
  }
  baTotals() {
    const ba = this.state.ba; const r = this.state.rows[ba.i]; const amt = this.n(r && r.amount);
    const tot = Object.values(ba.sel).reduce((a, v) => a + this.n(v), 0);
    return { amt, tot: r2(tot), rem: r2(amt - tot) };
  }
  /** tick / untick a bill: ticked, it takes what is left to adjust (at most its remaining amount), as the old check box */
  baToggle(b) {
    const ba = this.state.ba; if (!ba) return;
    if (b.locked) { window.alert('Bill Is Locked, You Can Not Select It.'); return; }
    const sel = { ...ba.sel }; const al = { ...ba.al }; const jv = { ...ba.jv }; const noa = { ...ba.noa };
    if (sel[b.id] !== undefined) {
      // old DeleteAdjustRecords: its Add/Less entries go with it
      if (jv[b.id] && jv[b.id].length && !window.confirm('Are You Sure Want To Delete Adjustment?')) return;
      delete sel[b.id]; delete al[b.id]; delete jv[b.id]; delete noa[b.id];
    } else {
      const t = this.baTotals(); const cap = this.state.kind === 'rr' || this.state.kind === 'pr' ? b.settled : b.pending;
      const a = Math.min(cap, Math.max(0, t.rem));
      if (!(a > 0.004)) { this.setState({ note: 'Nothing left to adjust', err: false }); return; }
      sel[b.id] = a.toFixed(2);
      // old: Add_Less = Net − (TotReceived + Ramt) — what this adjustment leaves on the bill
      if (this.state.kind !== 'rr' && this.state.kind !== 'pr') { const left = r2(cap - a); if (Math.abs(left) > 0.004) al[b.id] = left.toFixed(2); else delete al[b.id]; }
    }
    this.setState({ ba: { ...ba, sel, al, jv, noa } });
  }
  /** a bill's Add/Less as its rows add up: on a receipt the C rows less the D rows, on a payment the other way */
  jvSigned(rows) { const rc = this.state.kind !== 'p'; return (rows || []).reduce((t, j) => t + (j.dc === (rc ? 'C' : 'D') ? 1 : -1) * this.n(j.amount), 0); }
  /** the old Add/Less panel for a bill (OpenAddlessForm): its rows, or the Add/Less accounts of the form */
  openPanel(b) {
    const ba = this.state.ba; if (!ba || !b) return;
    const total = this.n(ba.al[b.id]); if (!total) return;
    const lk = this.state.lk || {}; const rc = this.state.kind !== 'p';
    const kinds = rc ? ['BANK RECEIPT', 'BANK RECEIPT TDS'] : ['BANK PAYMENT', 'TDS'];
    let rows = (ba.jv[b.id] || []).map((j) => ({ ...j, k: KEYSEQ++ }));
    if (!rows.length) rows = (lk.ledgers || []).filter((a) => kinds.includes(String(a.invType || '').toUpperCase())).map((a) => ({ k: KEYSEQ++, accountId: String(a.id), per: '', qty: '', gstRate: '', amount: '', dc: String(a.dorc || '').toUpperCase() === 'DB' ? 'D' : 'C', invType: a.invType }));
    if (!rows.length) rows = [{ k: KEYSEQ++, accountId: '', per: '', qty: '', gstRate: '', amount: '', dc: rc ? 'C' : 'D' }];
    // old NeedToAdjustBillAmount: what is left on the bill after this adjustment (else the Add/Less itself)
    const adj = this.n(ba.sel[b.id]); const need = r2(b.pending - adj) || total;
    this.setState({ ba: { ...ba, pn: { billId: b.id, no: b.number, rows, noa: ba.noa[b.id] !== false, total, need, pend: b.pending || b.net, qty: b.qty || 0, msg: '' } } });
    setTimeout(() => this.focusId('pn-' + rows[0].k + '-p'), 60);
  }
  pnTotals(pn) {
    let tot = 0, tds = 0;
    pn.rows.forEach((j) => { const a = this.n(j.amount); tot += j.dc === 'C' ? -a : j.dc === 'D' ? a : 0; if (String(j.invType || '').toUpperCase() === 'BANK RECEIPT TDS') tds += a; });
    const totJv = Math.abs(r2(tot)); const rem = tot === 0 ? pn.total : r2(pn.total - totJv);
    return { tot, totJv, rem, tds };
  }
  pnSet(j, patch) { const ba = this.state.ba; const pn = ba.pn; this.setState({ ba: { ...ba, pn: { ...pn, msg: '', rows: pn.rows.map((x) => (x.k === j.k ? { ...x, ...patch } : x)) } } }); }
  pnAdd() { const ba = this.state.ba; const pn = ba.pn; const k = KEYSEQ++; this.setState({ ba: { ...ba, pn: { ...pn, rows: pn.rows.concat([{ k, accountId: '', per: '', qty: '', gstRate: '', amount: '', dc: this.state.kind !== 'p' ? 'C' : 'D' }]) } } }); setTimeout(() => this.focusId('pn-' + k + '-a'), 40); }
  /** old BtnAddJv_Click */
  pnOk() {
    const ba = this.state.ba; const pn = ba && ba.pn; if (!pn) return;
    const t = this.pnTotals(pn); const adjTot = this.baTotals().tot;
    if (!(Math.abs(t.rem) < 0.005 || (Math.abs(t.rem - adjTot) < 0.005 && t.totJv !== 0))) { this.setState({ ba: { ...ba, pn: { ...pn, msg: 'Remain Amount is ' + this.inr(t.rem, 2) } } }); return; }
    const sumOf = (dc) => pn.rows.filter((j) => j.dc === dc).reduce((a, j) => a + this.n(j.amount), 0);
    const rc = this.state.kind !== 'p';
    const ok = pn.need > 0 ? sumOf(rc ? 'C' : 'D') > 0 : sumOf(rc ? 'D' : 'C') > 0;
    if (!ok) { window.alert('Please Adjust Amount In Proper Account...'); return; }
    if (pn.rows.some((j) => this.n(j.amount) > 0 && !j.accountId)) { window.alert('Please Select Account'); return; }
    const rows = pn.rows.filter((j) => this.n(j.amount) > 0).map(({ k, ...j }) => ({ ...j, amount: r2(this.n(j.amount)).toFixed(2) }));
    const jv = { ...ba.jv, [pn.billId]: rows }; const noa = { ...ba.noa, [pn.billId]: !!pn.noa };
    const list = this.baRows(); const at = list.findIndex((b) => b.id === pn.billId);
    this.setState({ ba: { ...ba, jv, noa, pn: null, hi: at >= 0 ? Math.min(at + 1, list.length - 1) : ba.hi } });
    const nx = list[at + 1]; setTimeout(() => this.focusId(nx && ba.sel[nx.id] !== undefined ? 'ba-a-' + nx.id : 'ba-q'), 60);
  }
  pnClose() { const ba = this.state.ba; if (!ba || !ba.pn) return; const id = ba.pn.billId; this.setState({ ba: { ...ba, pn: null } }); setTimeout(() => this.focusId('ba-l-' + id), 40); }
  /** old FrmBillAdjustment BtnOk_Click */
  baOk() {
    const ba = this.state.ba; if (!ba || !ba.bills) return;
    if (ba.pn) { this.pnOk(); return; }
    const k = this.state.kind; const t = this.baTotals();
    if (t.tot > t.amt + 0.005) { window.alert('Adjusted amount is more than the amount of the row.'); return; }
    const alOf = (id) => this.n(ba.al[id]);
    const sumAl = Object.keys(ba.al).reduce((a, id) => a + alOf(id), 0);
    if (Math.abs(t.rem) > 0.005 && Math.abs(t.amt - (t.tot + sumAl)) > 0.005) {
      if (!window.confirm(k === 'rr' || k === 'pr' ? 'Are You Sure Want To Adjust Remaining Amount Against Bill?' : 'Are You Sure Want To Adjust Remaining Amount As On Account?')) { window.alert('First You Need To Adjust Remain Amount.'); return; }
    }
    const jvAll = Object.keys(ba.jv).flatMap((id) => ba.jv[id] || []);
    if (jvAll.length) {
      for (const b of ba.bills) {
        if (alOf(b.id) > 0 && !(ba.jv[b.id] || []).some((j) => this.n(j.amount) > 0)) { window.alert('Please Adjust Add/Less Amount JV For Bill No ' + b.number); return; }
      }
    }
    const jvSum = jvAll.reduce((a, j) => a + this.n(j.amount), 0);
    if (Math.abs(jvSum - sumAl) > 0.005) {
      if (!window.confirm('Are You Sure Want To Adjust Less Amount Against Bill?')) { window.alert('First You Need To Adjust Remain Amount.'); return; }
    }
    const today = new Date((this.iso(this.state.f.date) || '') + 'T00:00:00').getTime();
    const diffOf = (b) => today ? Math.max(0, Math.round((today - new Date(String(b.date).slice(0, 10) + 'T00:00:00').getTime()) / 864e5) - (Number(b.creditDays) || 0)) : null;
    const allocs = ba.bills.filter((b) => this.n(ba.sel[b.id]) > 0).map((b) => ({ billId: b.id, amount: r2(this.n(ba.sel[b.id])), number: b.number, date: b.date, net: b.net, type: b.type, diffDays: diffOf(b) }));
    const keep = new Set(allocs.map((a) => String(a.billId)));
    const jv = {}; const noa = {};
    Object.keys(ba.jv).forEach((id) => { if (keep.has(String(id)) && (ba.jv[id] || []).length) { jv[id] = ba.jv[id]; noa[id] = ba.noa[id] !== false; } });
    const r = this.state.rows[ba.i];
    this.setRow(ba.i, { allocs, jv, noa, billNo: allocs.map((a) => a.number).join(',') });
    this.setState({ ba: null, dock: allocs.length ? 'a' : this.state.dock });
    // old: after the adjustment the Remark column
    this.focusId('pr-' + r.key + '-r');
  }
  baKey(e) {
    const ba = this.state.ba; if (!ba) return;
    const list = this.baRows();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (ba.pn) { this.pnClose(); return; } this.setState({ ba: null }); const r = this.state.rows[ba.i]; if (r) this.focusId('pr-' + r.key + '-n'); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.baOk(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const hi = Math.max(0, Math.min(Math.min(list.length, 400) - 1, ba.hi + (e.key === 'ArrowDown' ? 1 : -1))); this.setState({ ba: { ...ba, hi } }); return; }
    // Enter in the search box (or Ctrl + Space anywhere) ticks / unticks the bill in focus, as the old check box column
    if ((e.key === 'Enter' && e.target.id === 'ba-q') || (e.key === ' ' && e.ctrlKey)) { e.preventDefault(); if (list[ba.hi]) this.baToggle(list[ba.hi]); return; }
    // Enter on an Adj Amount goes back to the list
    if (e.key === 'Enter') { e.preventDefault(); this.focusId('ba-q'); }
  }

  /* ------------------------------------------------------------------------- open / new / delete */
  async openDoc(k, id) {
    const api = this.api(); if (!api) return;
    try {
      const d = await api.get('/vouchers/' + SLUG[k] + '/' + id);
      this.fill(k, d);
      this.navList(k).then(() => this.setState({ navT: Date.now() })).catch(() => {});
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  fill(k, d) {
    // an opened entry shows on its own form: a cash account's on the cash form (old Ftype CASHREC / CASHPAY)
    { const a = ((this.state.lk || {}).banks || []).find((x) => String(x.id) === String(d.bankAccountId)); if (k !== 'c' && a) this.setState({ cashForm: a.kind === 'CASH' }); }
    const x = d.extra || {}; const s = (v) => (v === null || v === undefined ? '' : String(v));
    const lk = this.state.lk || {};
    let partyId = s(d.partyId); let bank = s(d.bankAccountId); let amount = Math.abs(Number(d.amount || d.netAmount) || 0);
    if (k === 'c') { const ls = d.lines || []; const dr = ls.find((l) => Number(l.debit) > 0); const cr = ls.find((l) => Number(l.credit) > 0); partyId = s(dr && dr.accountId); bank = s(cr && cr.accountId); amount = Number(dr && dr.debit) || amount; }
    const allocs = (d.allocations || []).filter((a) => a.billId !== d.id).map((a) => ({ billId: a.billId, amount: r2(Math.abs(Number(a.amount))), number: a.number, date: a.date, net: a.net, type: a.type, diffDays: a.diffDays ?? null }));
    // its Add/Less rows (old RecJVMst), by bill
    const jv = {}; const noa = {};
    (d.deductions || []).forEach((x) => { if (!x.billId) return; (jv[x.billId] = jv[x.billId] || []).push({ accountId: x.accountId ? String(x.accountId) : '', per: x.per ? String(x.per) : '', qty: x.qty ? String(x.qty) : '', gstRate: x.gstRate ? String(x.gstRate) : '', amount: Number(x.amount).toFixed(2), dc: x.dc || 'C', noteNumber: x.noteNumber || '' }); noa[x.billId] = x.notOnAccount !== false; });
    const narrRow = (lk.narrationList || []).find((n) => String(n.code) === s(x.lineRemark));
    const modeName = s(x.modeName) || (d.mode === 'OTHER' ? 'TRANSFER' : s(d.mode)) || 'CHEQUE';
    const row = { ...this.blankRow(), partyId, bankName: s(x.partyBank), chequeNo: s(d.instrumentNo), amount: amount ? amount.toFixed(2) : '', billNo: s(x.billNo) || allocs.map((a) => a.number).join(','), allocs, jv, noa, narr: narrRow ? narrRow.code : s(x.lineRemark), chqDate: this.dmy(d.instrumentDate) };
    if (bank) this.loadBal(bank);
    this.setState({ bankLocked: true, kind: k, edit: d, nextNo: d.number, rows: [row], cur: 0, ba: null, note: '', err: false,
      f: { ...this.blank(), bankAccountId: bank, bookId: s(d.bookId), modeName: MODES.includes(modeName.toUpperCase()) ? modeName.toUpperCase() : 'CHEQUE', collId: s(x.collId), date: this.dmy(d.date), slipNo: s(x.slipNo), remark: s(d.remark || d.narration).trim() } });
  }
  /** old CleareText: after a save (keepNote) the slip no stays for the next cheque of the same deposit slip
   *  (CleareText(0)); a new form or Cancel (CleareText(1)) takes the book's next slip no */
  newDoc(keepNote) {
    const k = this.state.kind; const f = this.state.f;
    this.setState({ edit: null, rows: [this.blankRow()], cur: 0, ba: null, note: keepNote ? this.state.note : '', err: keepNote ? this.state.err : false,
      f: { ...this.blank(), bankAccountId: f.bankAccountId, bookId: f.bookId, modeName: this.isCash() ? 'CASH' : f.modeName === 'CASH' ? 'CHEQUE' : f.modeName, date: f.date, slipNo: keepNote ? f.slipNo : '' } });
    this.number(k, f.bookId ? Number(f.bookId) : null);
    if (!keepNote) this.slip(k, f.bookId ? Number(f.bookId) : null, f.bankAccountId);
    if (f.bankAccountId) this.loadBal(f.bankAccountId);
  }
  setKind(k, cash, sub) {
    const cf = k === 'c' ? undefined : !!cash;
    if (k === this.state.kind && cf === this.state.cashForm && (sub || '') === (this.state.sub || '')) return;
    this.setState({ kind: k, cashForm: cf, sub: sub || '', edit: null, rows: [this.blankRow()], cur: 0, ba: null, note: '', err: false, f: { ...this.blank(), date: this.state.f.date }, sv: null, bankLocked: false, bal: null });
    this._nav = null;
    const lk = this.state.lk; if (!lk) return;
    const bank = this.defaultBank(lk, k, cf);
    setTimeout(() => this.setBank(bank ? String(bank.id) : '', k, true), 0);
  }
  async remove() {
    const api = this.api(); const d = this.state.edit; if (!api || !d) return;
    if (!window.confirm('Are You Sure Want To Delete Voucher No. ' + d.number + '?')) return;
    this.setState({ busy: true });
    try { await api.del('/vouchers/' + SLUG[this.state.kind] + '/' + d.id); api.invalidate(); this._nav = null; this.newDoc(); this.setState({ busy: false, note: 'Voucher Deleted Successfully. No. :- ' + d.number, err: false }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  /* --------------------------------------------------------------------------------- save */
  /** the old Save (BtnSave_Click): its checks, in its order and with its messages */
  checks() {
    const st = this.state; const f = st.f; const k = st.kind; const api = this.api(); const lk = st.lk || {};
    if (!f.bankAccountId) return this.fail('Please Select Bank');
    const date = this.iso(f.date);
    if (!date) return this.fail('Please Enter date');
    const fy = api && api.fy;
    if (fy && fy.startDate && fy.endDate && (date < fy.startDate.slice(0, 10) || date > fy.endDate.slice(0, 10))) {
      this.focusId('p-dt'); return this.fail('Please Enter Date Between ' + this.dmy(fy.startDate) + 'TO' + this.dmy(fy.endDate));
    }
    const rows = st.rows.filter((r) => r.partyId || this.n(r.amount));
    if (!rows.length) return this.fail('Please Insert Amount');
    for (const r of rows) {
      const p = (lk.ledgers || []).find((a) => String(a.id) === String(r.partyId));
      if (!r.partyId) { this.focusId('pr-' + r.key + '-p'); return this.fail(k === 'c' ? 'Please Select Account' : 'Please Select Party'); }
      if (!(this.n(r.amount) > 0)) { this.focusId('pr-' + r.key + '-a'); return this.fail(r.amount === '' ? 'Please Insert Amount' : 'Please Enter Amount.'); }
      // validation rule 90: In Bank Recv Bank Name Compulsory
      if ((k === 'r' || k === 'rr') && !this.isCash() && this.rule(k === 'r' ? 'BANKREC' : 'BANKRECRTN', 90) && !String(r.bankName || '').trim()) { this.focusId('pr-' + r.key + '-b'); return this.fail('Please Select Bank Account Of ' + (p ? p.name : '')); }
      if (k === 'c' && String(r.partyId) === String(f.bankAccountId)) return this.fail('Debit and credit accounts must be different');
      // old: refused only with validation rule 214 ("All Transaction Block ON Party Block?") on
      if (p && p.status === 'BLOCKED' && k !== 'c' && this.rule(k === 'p' ? 'BANKPAY' : k === 'pr' ? 'BANKPAYRTN' : k === 'rr' ? 'BANKRECRTN' : 'BANKREC', 214)) return this.fail('This Party is Block.\nPlease Un-Block this party for transaction.');
      const adj = (r.allocs || []).reduce((a, x) => a + x.amount, 0);
      if (adj > this.n(r.amount) + 0.005) return this.fail('Adjusted more than the amount for ' + (p ? p.name : 'the party'));
    }
    // old: As per InCome Tax Rule (form setting 70 on cash payment): over the limit only an admin may save
    const lim = Number(((lk.formSettingValues || {})['70'])) || 0;
    if (k === 'p' && this.isCash() && lim && (lk.formSettings || {}).CASHPAY && lk.formSettings.CASHPAY.includes(70)) {
      const tot = this.n(rows[0].amount);
      if (tot > lim) { window.alert('As per InCome Tax Rule you can not enter more than ' + lim); if (!(api && api.session && api.session.user && api.session.user.role === 'ADMIN')) return null; }
    }
    if (!this.ccOk()) return null;
    return rows;
  }
  /** an old validation rule (or, with setting, a form setting) on for a form */
  rule(form, n, setting) { const lk = this.state.lk; const src = lk ? (setting ? lk.formSettings : lk.rules) : null; const r = src ? src[form] : null; return !!(r && r.includes(n)); }
  bodyOf(r, i) {
    const st = this.state; const f = st.f; const k = st.kind; const d = st.edit; const n = this.n(r.amount);
    const mn = String(f.modeName || '').toUpperCase(); const mode = MODE_ENUM[mn] || 'OTHER';
    const narr = (this.state.lk.narrationList || []).find((x) => String(x.code) === String(r.narr));
    if (k === 'c') {
      const desc = narr ? narr.name : null;
      return { bookId: f.bookId ? Number(f.bookId) : undefined, date: this.iso(f.date), narration: f.remark || null, remark: f.remark || null, mode, instrumentNo: r.chequeNo || null,
        lines: [{ accountId: Number(r.partyId), debit: n, description: desc }, { accountId: Number(f.bankAccountId), credit: n, description: desc }], extra: { slipNo: f.slipNo || '', modeName: mn, lineRemark: String(r.narr || '') } };
    }
    return {
      bookId: f.bookId ? Number(f.bookId) : undefined, date: this.iso(f.date), partyId: Number(r.partyId), bankAccountId: Number(f.bankAccountId), mode,
      instrumentNo: String(r.chequeNo || '').trim() || null, instrumentDate: this.iso(r.chqDate) || (d && d.instrumentDate ? String(d.instrumentDate).slice(0, 10) : null),
      ...(d && d.collectionPersonId ? { collectionPersonId: d.collectionPersonId } : {}),
      amount: n, remark: f.remark || null, narration: d ? d.narration || null : null,
      allocations: (r.allocs || []).map((a) => ({ billId: a.billId, amount: a.amount, ...(a.diffDays != null ? { diffDays: a.diffDays } : {}) })),
      deductions: Object.keys(r.jv || {}).flatMap((b) => (r.jv[b] || []).filter((j) => this.n(j.amount) > 0 && j.accountId).map((j) => ({ billId: Number(b), accountId: Number(j.accountId), per: this.n(j.per) || null, qty: this.n(j.qty) || null, amount: r2(this.n(j.amount)), dc: j.dc === 'D' ? 'D' : 'C', gstRate: this.n(j.gstRate) || null, notOnAccount: (r.noa || {})[b] !== false }))),
      extra: { slipNo: String(f.slipNo || '').trim(), partyBank: String(r.bankName || '').trim(), billNo: String(r.billNo || ''), lineRemark: String(r.narr || ''), modeName: mn, collId: String(f.collId || '').trim() },
      ...(st.sub && !d ? { subtype: st.sub } : {})
    };
  }
  async save() {
    const api = this.api(); if (!api) { this.setState({ note: 'Saved (design preview)' }); return; }
    if (this.state.busy) return;
    const rows = this.checks(); if (!rows) return;
    const k = this.state.kind; const d = this.state.edit;
    this.setState({ busy: true, note: 'Saveing Data.....', err: false });
    try {
      if (d) {
        const out = await api.put('/vouchers/' + SLUG[k] + '/' + d.id, this.bodyOf(rows[0], 0)); api.invalidate(); this._nav = null;
        this.setState({ busy: false });
        await this.openDoc(k, out.id);
        this.setState({ note: 'Voucher Save Successfully With No. :- ' + out.number, err: false });
        return;
      }
      const nos = [];
      for (const [i, r] of rows.entries()) { const out = await api.post('/vouchers/' + SLUG[k], this.bodyOf(r, i)); nos.push(out.number); }
      api.invalidate(); this._nav = null;
      this.setState({ busy: false, note: 'Voucher Save Successfully With No. :- ' + nos.join(', '), err: false, last: nos });
      this.newDoc(true);
      // old FocusedAfterSave (Bok_FocusOn not set): Voucher No; Enter there goes on to the date
      this.focusId('p-no');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  /* ---------------------------------------------------- |< < > >|, search voucher no, Show Vouchers */
  async navList(k = this.state.kind) {
    const api = this.api(); const bookId = String(this.state.f.bookId || '');
    if (!api) return [];
    if (this._nav && this._nav.bookId === bookId && this._nav.k === k && Date.now() - this._nav.t < 60000) return this._nav.list;
    const r = await api.get('/vouchers/' + SLUG[k], { view: 'nav', bookId: bookId || undefined, pageSize: 100000 });
    const list = (r.data || []).map((x) => ({ id: x.id, number: x.number, date: String(x.date).slice(0, 10) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.number).localeCompare(String(b.number), 'en', { numeric: true }) || a.id - b.id));
    this._nav = { k, bookId, t: Date.now(), list };
    return list;
  }
  async navGo(to) {
    const api = this.api(); if (!api) return;
    try {
      const list = await this.navList(); if (!list.length) return;
      const d = this.state.edit; const cur = d ? list.findIndex((x) => x.id === d.id) : -1;
      const i = to === 'first' ? 0 : to === 'last' ? list.length - 1 : to === 'prev' ? (cur < 0 ? list.length - 1 : cur - 1) : cur < 0 ? -1 : cur + 1;
      if (i < 0 || i >= list.length) { this.setState({ note: to === 'next' ? 'This is the last one of the book' : 'This is the first one of the book', err: false }); return; }
      this.openDoc(this.state.kind, list[i].id);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async findVoucher(no) {
    const api = this.api(); const q = String(no || '').trim(); if (!api || !q) return;
    try {
      const list = await this.navList();
      const hit = list.find((x) => String(x.number).toUpperCase() === q.toUpperCase()) || list.find((x) => String(x.number).toUpperCase().replace(/\D/g, '') === q.replace(/\D/g, '') && /^\d+$/.test(q) === false) || list.find((x) => String(x.number).replace(/^\D+/, '').split('/')[0] === q);
      if (!hit) { this.fail('Voucher No Not Found.'); return; }
      this.setState({ svq: '' }); this.openDoc(this.state.kind, hit.id);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async loadShow() {
    const api = this.api(); if (!api) return;
    const sv = this.state.sv || { from: this.state.f.date || this.today(), to: this.state.f.date || this.today() };
    this.setState({ sv: { ...sv, rows: null } });
    try {
      const r = await api.get('/vouchers/' + SLUG[this.state.kind], { view: 'header', bookId: this.state.f.bookId || undefined, from: this.iso(sv.from), to: this.iso(sv.to), pageSize: 1000, fields: 'number,date,partyName,netAmount,amount' });
      this.setState({ sv: { ...sv, rows: r.data || [] } });
    } catch (e) { this.setState({ sv: { ...sv, rows: [] }, note: api.message(e), err: true }); }
  }
  /** old Search Bill No (form setting 99): Enter finds the open bill's party and puts it on the first row */
  async searchBill() {
    const api = this.api(); const no = String(this.state.f.searchBill || '').trim(); const k = this.state.kind;
    if (!api) return;
    if (!no) { const r = this.state.rows[0]; this.focusId('pr-' + r.key + '-p'); return; }
    try {
      const hit = await api.get('/bills/find', { number: no, side: k === 'p' ? 'payable' : 'receivable' });
      const rows = this.state.rows.slice(); rows[0] = { ...rows[0], partyId: String(hit.partyId), allocs: null, billNo: '' };
      this.setState({ rows, cur: 0, note: '', err: false });
      this.partyChosen(0, String(hit.partyId));
      this.focusId('pr-' + rows[0].key + (this.showBank() ? '-b' : this.isCash() ? '-a' : '-c'));
    } catch (e) { this.fail('Bill No Not Found.'); }
  }
  showBank() { const k = this.state.kind; return (k === 'r' || k === 'rr') && !this.isCash(); }

  /** F2 save, Esc close, Alt+H Show Record, Ctrl+Home / PgUp / PgDn / End */
  globalKey(e) {
    if (this.state.ba) { if (e.key === 'Escape' && document.querySelector('.pnl .lkp')) return; if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) this.baKey(e); return; }
    if (e.key === 'F2') { e.preventDefault(); this.save(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (document.querySelector('.lkp')) return;
      if (this.state.menu) { this.setState({ menu: false }); return; }
      // the second Esc closes the form (old EscCount)
      e.preventDefault(); this.escN = (this.escN || 0) + 1; if (this.escN >= 2) { this.escN = 0; this.go(this.regPage()); } return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyH' || e.key === 'h' || e.key === 'H')) { e.preventDefault(); this.go(this.regPage()); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { const to = { Home: 'first', PageUp: 'prev', PageDown: 'next', End: 'last' }[e.key]; if (to) { e.preventDefault(); this.navGo(to); } }
  }
  /** open an adjusted bill in its own form (sale bill / purchase bill); others in their register */
  openBill(a) {
    if (!a || !a.billId) return;
    const t = String(a.type || '');
    const to = t === 'PURCHASE_BILL' ? ['yf-open-pb', 'PurchaseBill'] : t === 'SALE_BILL' ? ['yf-open-sb', 'Dispatch'] : null;
    if (!to) { this.setState({ note: 'Bill ' + a.number + ' (' + t + ')', err: false }); return; }
    try { window.localStorage.setItem(to[0], JSON.stringify({ t: Date.now(), id: a.billId, no: a.number })); } catch (e) {}
    this.go(to[1] + this.sfx() + '.dc.html');
  }
  regPage() { const k = this.state.kind; return (k === 'p' || k === 'pr' ? 'PaymentRegister' : k === 'rr' ? 'ReceiptReturnRegister' : 'ReceiptRegister') + this.sfx() + '.dc.html'; }

  /* ------------------------------------------------------------------- lists (built once per lookups) */
  lkx(lk, k) {
    const c = this._lkx; if (c && c.lk === lk && c.k === k && c.cf === this.state.cashForm) return c.v;
    const api = this.api();
    const books = (lk.books || []).filter((b) => b.voucherType === VT[k] && b.bankAccountId);
    const withBook = new Set(books.map((b) => b.bankAccountId));
    const cf = this.state.cashForm;
    const banks = (lk.banks || []).filter((a) => withBook.size ? withBook.has(a.id) || (k === 'c' && (a.kind === 'BANK' || a.kind === 'CASH')) : true)
      .filter((a) => k === 'c' || cf === undefined || (cf ? a.kind === 'CASH' : a.kind !== 'CASH'));
    // old CreateParty: every party (P_Type Party) but the bank account itself; contra: the bank / cash accounts
    const parties = k === 'c' ? lk.banks || [] : (lk.ledgers || []).filter((a) => !['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind) && (!a.partyType || a.partyType === 'Party'));
    const v = {
      banks, parties,
      bankCols: [{ k: 'name', l: 'Account Name', w: 330 }, { k: 'code', l: 'Code', w: 100 }, { k: 'balance', l: 'Balance', w: 140, a: 'r', f: 'bal' }],
      partyCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      bankNames: (lk.bankNames || []).map((b) => ({ id: b.name, name: b.name, code: b.code })),
      bankNameCols: [{ k: 'name', l: 'Bank Name', w: 320 }, { k: 'code', l: 'Code', w: 80 }],
      narrations: (lk.narrationList || []).map((x) => ({ id: x.code, name: x.name, code: x.code })),
      narrCols: [{ k: 'name', l: 'Narration', w: 360 }, { k: 'code', l: 'Code', w: 80 }],
      // old RepositoryItemSearchLookUpDis_AC: every account (PartyMst P_Name / P_Code)
      allAccounts: lk.ledgers || [], accCols: [{ k: 'name', l: 'Name', w: 320 }, { k: 'code', l: 'Code', w: 90 }, { k: 'invType', l: 'Type', w: 130 }]
    };
    this._lkx = { lk, k, cf: this.state.cashForm, v }; return v;
  }

  renderVals() {
    const v = this.renderVals0();
    const st = this.state || {};
    v.bootCls = typeof window !== 'undefined' && window.YF_API && window.YF_API.session && !st.lk && !st.err ? 'booting' : '';
    return v;
  }
  renderVals0() {
    const st = this.state; const k = st.kind; const theme = this.props.theme ?? 'dark'; const sfx = this.sfx();
    const live = !!this.api() && !!st.lk; const lk = st.lk || {}; const f = st.f;
    const lkx = this.lkx(lk, k);
    const cash = this.isCash();
    const showBank = (k === 'r' || k === 'rr') && !cash, showChq = !cash, showBill = k !== 'c';
    const tKey = cash && k === 'r' ? 'cr' : cash && k === 'p' ? 'cp' : k;
    const bankAcc = (lk.banks || []).find((a) => String(a.id) === String(f.bankAccountId));
    const bal = bankAcc ? Number(bankAcc.balance) || 0 : null;
    const set = {}; ['collId', 'slipNo', 'searchBill', 'remark'].forEach((key) => { set[key] = (e) => this.setState({ f: { ...this.state.f, [key]: e.target.value } }); });
    const dateIso = this.iso(f.date); let dayName = '';
    if (dateIso) { const dt = new Date(dateIso + 'T00:00:00'); dayName = 'Day :' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()]; }
    const ledger = (id) => (lk.ledgers || []).find((a) => String(a.id) === String(id));
    const total = st.rows.reduce((a, r) => a + this.n(r.amount), 0);
    const grid = st.rows.map((r, i) => {
      const id = (s) => 'pr-' + r.key + '-' + s;
      const narr = lkx.narrations.find((x) => String(x.id) === String(r.narr));
      return { n: i + 1, cls: i === st.cur ? 'on' : '', focus: () => { if (this.state.cur !== i) this.setState({ cur: i }); },
        idP: id('p'), idB: id('b'), idC: id('c'), idA: id('a'), idN: id('n'), idR: id('r'),
        partyId: r.partyId, pickParty: (x) => { if (!x) { this.setRow(i, { partyId: '', allocs: null, billNo: '' }); return; } this.partyChosen(i, String(x.id)); },
        bankNameId: r.bankName, bankName: r.bankName, pickBankName: (x) => this.setRow(i, { bankName: x ? x.name : '' }),
        chequeNo: r.chequeNo, setChq: (e) => this.setRow(i, { chequeNo: e.target.value }), chqBlur: () => this.chequeCheck(i),
        amount: r.amount, setAmt: (e) => { const v = e.target.value; const patch = { amount: v }; if (r.allocs && r.allocs.length && this.n(v) + 0.005 < r.allocs.reduce((a, x) => a + x.amount, 0)) { patch.allocs = null; patch.billNo = ''; } this.setRow(i, patch); },
        amtKey: (e) => { if (e.key !== 'Enter' || e.shiftKey) return; e.preventDefault(); const v = this.n(e.target.value); if (!(v > 0)) { this.fail('Please Enter Amount'); return; } this.setRow(i, { amount: v.toFixed(2) }); setTimeout(() => this.ccOk(), 0); this.focusId(showBill ? id('n') : id('r')); },
        billNo: r.billNo, billKey: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.openAdj(i); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (r.allocs && r.allocs.length && window.confirm('Remove the bill adjustment of this row?')) this.setRow(i, { allocs: null, billNo: '' }); } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) e.preventDefault(); },
        openAdj: () => this.openAdj(i),
        narrId: r.narr, narrText: narr ? narr.name : r.narr, pickNarr: (x) => this.setRow(i, { narr: x ? String(x.id) : '' }),
        del: () => this.delRow(i) };
    });
    // the row in focus: its party (Party Details) and its adjustment (Adjust Bill Details)
    const cr = st.rows[Math.min(st.cur, st.rows.length - 1)] || {};
    const P = ledger(cr.partyId);
    const pdItems = P ? [['Party', P.name], ['Address', String(P.oAddress || P.address1 || '').replace(/\s+/g, ' ').trim()], ['Area', P.area], ['City', P.city], ['State', P.state], ['Mobile', P.oMobile || P.mobile], ['Group Name', P.groupName],
      ['Broker', P.brokerName], ['Party Group', P.partyGroupName], ['Credit Days', P.creditDays != null ? String(P.creditDays) : ''], ['Credit Limit', Number(P.creditLimit) ? this.inr(P.creditLimit, 0) : ''], ['Email', P.email], ['GST No', P.gstin],
      ['Balance', Number(P.balance) ? this.inr(Math.abs(P.balance), 2) + (P.balance > 0 ? ' DB' : ' CR') : '0.00']].filter((x) => x[1]).map(([kk, vv]) => ({ k: kk + ' :', v: String(vv) })) : [];
    // the old Ftype of the bill (Reffrence Type)
    const FT = { SALE_BILL: 'SAL', PURCHASE_BILL: 'PUR', DEBIT_NOTE: 'DBNT', INTEREST_DEBIT_NOTE: 'DBNT', CREDIT_NOTE: 'CRNT', GENERAL_PURCHASE: 'GENPUR', GENERAL_SALE: 'GENSAL', SALE_RETURN: 'SALRTN', PURCHASE_RETURN: 'PURRTN', JOURNAL: 'JOUNRAL', OPENING_BALANCE: 'OPENING' };
    // old GridControlBillAdjustment: double-click (or Enter) on a row opens that bill (ZoomBiilForAllForm)
    const adRows = (cr.allocs || []).map((a) => ({ t: FT[a.type] || a.type || '', no: a.number, dt: this.dmy(a.date), net: a.net ? this.inr(a.net, 2) : '', amt: this.inr(a.amount, 2), chq: cr.chequeNo || '', ref: st.edit ? st.edit.number : st.nextNo || '',
      open: () => this.openBill(a), key: (e) => { if (e.key === 'Enter') { e.preventDefault(); this.openBill(a); } } }));
    const dueLine = P && (k === 'r' || k === 'p') && P.creditDays ? 'Credit Days : ' + P.creditDays : '-';
    // Bill Adjustment
    let ba = { open: false };
    if (st.ba) {
      const B = st.ba; const t = B.bills ? this.baTotals() : { amt: 0, tot: 0, rem: 0 };
      const list = this.baRows(); const today = new Date((this.iso(f.date) || '') + 'T00:00:00').getTime();
      const cols = (BA_COLS[k === 'p' ? 'p' : 'r']);
      const selected = (B.bills || []).filter((b) => this.n(B.sel[b.id]) > 0);
      const prow = st.rows[B.i] || {}; const pp = ledger(prow.partyId);
      ba = { open: true, sub: (pp ? pp.name : '') + ' · Amount ' + this.inr(t.amt, 2), q: B.q, onQ: (e) => this.setState({ ba: { ...this.state.ba, q: e.target.value, hi: 0 } }), key: (e) => this.baKey(e),
        remL: k === 'rr' || k === 'pr' ? 'Return Amt' : k === 'p' ? 'Payment Amt' : 'Receive Amt', rem: this.inr(t.rem, 2), tot: this.inr(t.tot, 2), paid: this.inr(t.tot + selected.reduce((a, b) => a + this.n(B.al[b.id]), 0), 2),
        auto: !!B.auto, togAuto: (e) => this.setState({ ba: { ...this.state.ba, auto: !!e.target.checked } }), selN: String(selected.length), selAmt: this.inr(selected.reduce((a, b) => a + (Number(b.net) || 0), 0), 2),
        cols: [{ l: '..', a: '' }].concat(cols.map((c) => ({ l: c[1], a: c[2] || '' }))),
        has: !!B.bills && list.length > 0, none: !B.bills || !list.length, msg: !B.bills ? 'Loading pending bills…' : B.q ? 'No bill matches "' + B.q + '"' : k === 'rr' || k === 'pr' ? 'No bills settled for this party' : 'No pending bills — the amount goes on account',
        more: list.length > 400 ? 'Showing 400 of ' + list.length.toLocaleString('en-IN') + ' bills — type in the search box to find others' : '',
        rows: list.slice(0, 400).map((b, j) => {
          const on = this.n(B.sel[b.id]) > 0; const adj = B.sel[b.id]; const ramt = this.n(adj);
          const rem0 = k === 'rr' || k === 'pr' ? b.settled : b.pending;
          // old: Paid Amt / Remain Amt follow the adjustment ticked (ReceivedAmt = TotReceived + Ramt)
          const paid = b.net - b.pending + (on ? ramt : 0); const rem = k === 'rr' || k === 'pr' ? rem0 : r2(b.net - paid);
          // old DiffDays: days from the bill to the entry date past its credit days
          const dd = today ? Math.max(0, Math.round((today - new Date(String(b.date).slice(0, 10) + 'T00:00:00').getTime()) / 864e5) - (Number(b.creditDays) || 0)) : 0;
          // old unbound columns: Per Day Int = Ramt × Int% ÷ 100 ÷ 365, Basic Int = × Diff.Days, With GST Amt = × (100 + GST%) ÷ 100,
          // Difference = With GST Amt − Add/Less, Cal Dis(Rs) = Net × Cal Dis% ÷ 100
          const ip = B.ip[b.id] !== undefined ? this.n(B.ip[b.id]) : 18; const al = this.n(B.al[b.id]);
          const pdi = on ? ramt * ip * 0.01 / 365 : 0; const bi = on ? pdi * dd : 0; const wg = on ? (100 + (Number(b.gstPer) || 0)) / 100 * bi : 0;
          const cdp = this.n(B.dp[b.id]);
          const val = { no: b.number, dt: this.dmy(b.date), net: this.inr(b.net, 2), paid: this.inr(paid, 2), rem: this.inr(rem, 2), qty: b.qty ? this.inr(b.qty, 3) : '', brk: b.brokerName || '',
            diff: this.inr(wg - al, 2), book: b.bookName || '', cdr: this.inr(b.net * cdp / 100, 2), tdisc: b.disc ? this.inr(b.disc, 2) : '', brand: b.brand || '', cp: b.collectionPersonName || '',
            tfr: b.freight ? this.inr(b.freight, 2) : '', avg: b.avgRate ? this.inr(b.avgRate, 2) : '', cr: String(b.creditDays || 0), dd: String(dd), pdi: this.inr(pdi, 2), bi: this.inr(bi, 2), gst: String(b.gstPer || 0), wg: this.inr(wg, 2) };
          const setMap = (key, v) => { const m = { ...this.state.ba[key] }; if (v === '' || v === undefined) delete m[b.id]; else m[b.id] = v; this.setState({ ba: { ...this.state.ba, [key]: m } }); };
          const toList = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.focusId('ba-q'); } else this.baKey(e); };
          const ED = {
            adj: { id: 'ba-a-' + b.id, ic: 'cin r', al: 'Adj Amount', v: adj ?? '', key: toList,
              on: (e) => {
                const v = e.target.value; const ba0 = this.state.ba; const sel = { ...ba0.sel }; const alm = { ...ba0.al };
                if (this.n(v) > 0) { sel[b.id] = v; if (k !== 'rr' && k !== 'pr') { const left = r2(rem0 - this.n(v)); if (Math.abs(left) > 0.004) alm[b.id] = Math.abs(left).toFixed(2); else delete alm[b.id]; } }
                else { delete sel[b.id]; delete alm[b.id]; }
                // old: more than the row's amount in all — this adjustment is taken back
                const tot = Object.values(sel).reduce((a, x) => a + this.n(x), 0);
                if (tot > t.amt + 0.005) { delete sel[b.id]; delete alm[b.id]; this.setState({ ba: { ...ba0, sel, al: alm }, note: 'Adjusted amount is more than the amount of the row.', err: true }); return; }
                this.setState({ ba: { ...ba0, sel, al: alm } });
              } },
            al: { id: 'ba-l-' + b.id, ic: 'cin r', al: 'Add/Less', v: B.al[b.id] ?? '', on: (e) => setMap('al', e.target.value),
              key: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (this.n((this.state.ba.al || {})[b.id])) this.openPanel(b); else this.focusId('ba-q'); } else this.baKey(e); } },
            intp: { id: 'ba-i-' + b.id, ic: 'cin r w5', al: 'Int (%)', v: B.ip[b.id] ?? '18', on: (e) => setMap('ip', e.target.value), key: toList },
            cdp: { id: 'ba-d-' + b.id, ic: 'cin r w5', al: 'Cal Dis(%)', v: B.dp[b.id] ?? '', on: (e) => setMap('dp', e.target.value), key: toList }
          };
          return { no: b.number, on, cls: [b.locked ? 'lk' : '', on ? 'tk' : '', j === B.hi ? 'cur' : ''].join(' ').trim(),
            pick: () => this.setState({ ba: { ...this.state.ba, hi: j } }), tog: () => this.baToggle(b),
            cells: cols.map((c) => ED[c[0]] && (c[0] !== 'al' || (k !== 'rr' && k !== 'pr'))
              ? { ed: true, ro: false, ...ED[c[0]], stop: (e) => e.stopPropagation() }
              : { ed: false, ro: true, v: val[c[0]] ?? '', a: c[2] || '' }) };
        }),
        foot: [{ v: '' }].concat(cols.map((c) => ({ a: c[2] || '', v: c[0] === 'net' ? this.inr(list.reduce((a, b) => a + (Number(b.net) || 0), 0), 2) : c[0] === 'rem' ? this.inr(list.reduce((a, b) => a + (Number(k === 'rr' || k === 'pr' ? b.settled : b.pending) || 0), 0), 2) : c[0] === 'adj' ? this.inr(t.tot, 2) : c[0] === 'no' ? list.length + ' bills' : '' }))),
        ok: () => this.baOk(), close: () => this.setState({ ba: null }), backdrop: (e) => { if (e.target === e.currentTarget && !this.state.ba.pn) this.setState({ ba: null }); },
        pn: { open: false } };
      if (B.pn) {
        const PN = B.pn; const tt = this.pnTotals(PN);
        const accs = lkx.allAccounts;
        ba.pn = { open: true, sub: 'Bill No ' + PN.no + ' · Add/Less ' + this.inr(PN.total, 2), total: this.inr(PN.total, 2), tot: this.inr(tt.totJv, 2), rem: this.inr(tt.rem, 2), remCls: Math.abs(tt.rem) < 0.005 ? 'rem' : 'rem bad',
          hasTds: tt.tds > 0, tds: this.inr(PN.total + tt.tds, 2), noa: !!PN.noa, togNoa: (e) => this.setState({ ba: { ...this.state.ba, pn: { ...this.state.ba.pn, noa: !!e.target.checked } } }),
          msg: PN.msg || '', accs, accCols: lkx.accCols, addRow: () => this.pnAdd(), close: () => this.pnClose(), ok: () => this.pnOk(),
          rows: PN.rows.map((jr, ix) => {
            const gr = this.n(jr.gstRate); const amt = this.n(jr.amount);
            return { idA: 'pn-' + jr.k + '-a', idP: 'pn-' + jr.k + '-p', idQ: 'pn-' + jr.k + '-q', idG: 'pn-' + jr.k + '-g', idM: 'pn-' + jr.k + '-m', idT: 'pn-' + jr.k + '-t',
              accountId: jr.accountId, per: jr.per, qty: jr.qty, gst: jr.gstRate, amount: jr.amount, dc: jr.dc,
              // old Taxable Values: Amt ÷ ((100 + G.S.T.) ÷ 100) when there is G.S.T.
              tax: gr > 0 && amt ? this.inr(Math.round(amt / ((100 + gr) / 100) * 100) / 100, 2) : '',
              pick: (x) => { const a = x ? (lk.ledgers || []).find((y) => String(y.id) === String(x.id)) : null; this.pnSet(jr, { accountId: x ? String(x.id) : '', invType: a ? a.invType : '', ...(a ? { dc: String(a.dorc || '').toUpperCase() === 'DB' ? 'D' : 'C' } : {}) }); },
              // old: Per → Amt = pending × Per ÷ 100; Qty → Amt = the bill's Qty × Qty
              setPer: (e) => { const v = e.target.value; const pv = this.n(v); this.pnSet(jr, { per: v, amount: pv > 0 && PN.pend > 0 ? (Math.round(PN.pend * pv / 100 * 100) / 100).toFixed(2) : '' }); },
              setQty: (e) => { const v = e.target.value; const qv = this.n(v); this.pnSet(jr, { qty: v, amount: qv > 0 && PN.qty > 0 ? (Math.round(PN.qty * qv * 100) / 100).toFixed(2) : '' }); },
              setGst: (e) => this.pnSet(jr, { gstRate: e.target.value }), setAmt: (e) => this.pnSet(jr, { amount: e.target.value }), setDc: (e) => this.pnSet(jr, { dc: e.target.value }),
              // old GridControl2_ProcessGridKey: Enter on the last row's last column asks for a new row, else Add & OK
              typeKey: (e) => {
                if (e.key !== 'Enter' || e.shiftKey) return; e.preventDefault();
                const rowsNow = this.state.ba.pn.rows;
                if (ix < rowsNow.length - 1) { this.focusId('pn-' + rowsNow[ix + 1].k + '-a'); return; }
                if (window.confirm('Do You Want To Add New Row?')) this.pnAdd(); else this.focusId('pn-ok');
              },
              del: () => { const pn0 = this.state.ba.pn; const left = pn0.rows.filter((x) => x.k !== jr.k); this.setState({ ba: { ...this.state.ba, pn: { ...pn0, rows: left.length ? left : [{ k: KEYSEQ++, accountId: '', per: '', qty: '', gstRate: '', amount: '', dc: k !== 'p' ? 'C' : 'D' }] } } }); } };
          }) };
      }
    }
    // Show Vouchers
    const SV = st.sv || { from: f.date, to: f.date, rows: null };
    const svRows = (SV.rows || []).map((x) => ({ no: x.number, dt: this.dmy(x.date), party: x.partyName || '', amt: this.inr(Math.abs(Number(x.netAmount || x.amount) || 0), 2), cls: st.edit && st.edit.id === x.id ? 'cur' : '', open: () => this.openDoc(k, x.id) }));
    const d = st.edit;
    const ud = d ? (d.updatedAt || d.createdAt) : null;
    return {
      theme, seg: { r: k === 'r' ? 'on' : '', p: k === 'p' ? 'on' : '', rr: k === 'rr' ? 'on' : '', c: k === 'c' ? 'on' : '' },
      setR: () => this.setKind('r'), setP: () => this.setKind('p'), setRR: () => this.setKind('rr'), setC: () => this.setKind('c'),
      title: (this.state.sub && !d && SUBT[this.state.sub]) || TITLES[tKey], tagL: d ? 'Edit' : 'New', tagC: d ? 'tag t-blue' : 'tag',
      regHref: this.regPage(), regL: k === 'p' || k === 'pr' ? 'Payment register' : k === 'rr' ? 'Receipt return register' : k === 'c' ? 'Receipt register' : 'Receipt register',
      menuOpen: !!st.menu, menuT: () => this.setState({ menu: !this.state.menu }),
      hrefBank: 'MasterForm' + sfx + '.dc.html#bank-names', hrefNarr: 'MasterForm' + sfx + '.dc.html#narrations', hrefParty: 'AccountMaster' + sfx + '.dc.html',
      nav: { first: () => this.navGo('first'), prev: () => this.navGo('prev'), next: () => this.navGo('next'), last: () => this.navGo('last') },
      svq: st.svq, setSvq: (e) => this.setState({ svq: e.target.value }), svKey: (e) => { if (e.key === 'Enter') { e.preventDefault(); this.findVoucher(e.target.value); } },
      print: () => { if (d) try { window.open('/print/' + SLUG[k] + '/' + d.id, '_blank'); } catch (e) {} }, noPrint: !d,
      // old tool bar: Slip Print on the receipt forms (BANKREC / CASHREC / …), Cheque Print on the bank payment
      canSlip: k === 'r' || k === 'rr', noSlip: !f.bankAccountId || !String(f.slipNo || '').trim(),
      slipPrint: () => { try { window.open('/print/bank-slip?type=' + (k === 'rr' ? 'RECEIPT_RETURN' : 'RECEIPT') + '&bankAccountId=' + f.bankAccountId + '&slipNo=' + encodeURIComponent(String(f.slipNo || '').trim()), '_blank'); } catch (e) {} },
      canChq: k === 'p' && !cash, noChq: !f.bankAccountId,
      chqPrint: () => { const day = this.iso(f.date) || ''; try { window.open('/print/cheques?bankAccountId=' + f.bankAccountId + '&from=' + day + '&to=' + day, '_blank'); } catch (e) {} },
      udt: d && ud ? 'Saved ' + this.dmy(String(ud).slice(0, 10)) + ' ' + String(ud).slice(11, 16) : '',
      showOpen: !!st.show, showT: () => { const on = !this.state.show; this.setState({ show: on }); if (on) setTimeout(() => this.loadShow(), 0); },
      r1Cls: 'orow r1' + (k === 'r' && !cash ? '' : ' nc'), isRec: k === 'r' && !cash,
      bankL: cash ? 'Cash Account' : k === 'c' ? 'Withdraw From' : 'Bank Account', lkx, f, set,
      // old LookUpEditBankAc_Leave: once chosen the bank account is read-only until Cancel
      pickBank: (x) => { this.setBank(x ? String(x.id) : ''); if (x) this.setState({ bankLocked: true }); },
      balance: st.bal ? this.inr(Math.abs(st.bal.balance), 2) + (st.bal.balance >= 0 ? ' DB' : ' CR') : bal === null ? '' : this.inr(Math.abs(bal), 2) + (bal >= 0 ? ' DB' : ' CR'),
      isPay: k === 'p' && !cash, ccl: st.bal && Number(st.bal.creditLimit) ? this.inr(st.bal.creditLimit, 2) : '', bankLocked: !!st.bankLocked, canAdd: cash && k !== 'c',
      modes: MODES, setMode: (e) => { const v = e.target.value; this.setState({ f: { ...this.state.f, modeName: v } }); if (v !== 'CHEQUE' && !this.state.edit) { /* old: a mode other than CHEQUE clears the cheque no */ this.setState({ rows: this.state.rows.map((r) => ({ ...r, chequeNo: k === 'p' ? '' : r.chequeNo })) }); } else if (v === 'CHEQUE' && k === 'p' && !this.state.edit) this.state.rows.forEach((r, i) => { if (r.partyId && !r.chequeNo) this.nextCheque(i); }); },
      docNo: st.nextNo || '', dayName,
      // old TxtVoucherNo_KeyDown: F3 lets a voucher no be typed (on a new entry), Enter opens that voucher of the book
      noEdit: !!st.noEdit, noText: st.noText || '',
      noKey: (e) => {
        if (e.key === 'F3' && !st.edit) { e.preventDefault(); e.stopPropagation(); this.setState({ noEdit: true, noText: '' }); return; }
        if (st.noEdit && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const q = st.noText; this.setState({ noEdit: false, noText: '' }); if (String(q).trim()) void this.findVoucher(q); else this.focusId('p-dt'); }
        if (st.noEdit && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.setState({ noEdit: false, noText: '' }); }
      },
      noChange: (e) => this.setState({ noText: e.target.value }),
      noBlur: () => { if (this.state.noEdit) this.setState({ noEdit: false, noText: '' }); },
      setDate: (v) => {
        const fy = this.api() && this.api().fy; const iso = this.iso(v);
        if (iso && fy && fy.startDate && fy.endDate && (iso < fy.startDate.slice(0, 10) || iso > fy.endDate.slice(0, 10))) { this.setState({ f: { ...this.state.f, date: this.today() }, note: 'Please Enter Date Between ' + this.dmy(fy.startDate) + 'TO' + this.dmy(fy.endDate), err: true }); this.focusId('p-dt'); return; }
        this.setState({ f: { ...this.state.f, date: v } });
      },
      searchKey: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.searchBill(); } },
      ccLimit: '',
      gridT: k === 'c' ? 'Deposit Into' : 'Account Details', gridHint: showBill ? 'Enter on Bill No adjusts the amount against bills · Enter on Remark goes to Remark below' : 'Enter on Remark goes to Remark below',
      partyL: k === 'c' ? 'Account Name' : 'Party Name', showBank, showChq, showBill, grid, noop: () => {},
      addRow: () => this.addRow(),
      footCount: st.rows.filter((r) => r.partyId).length + ' row' + (st.rows.filter((r) => r.partyId).length === 1 ? '' : 's'), footAmt: this.inr(total, 2),
      dueLine, rmkKey: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { e.preventDefault(); const b = document.querySelector('[data-save="1"]'); if (b) b.focus(); } },
      dk: { p: st.dock === 'p' ? 'on' : '', a: st.dock === 'a' ? 'on' : '' }, dockP: () => this.setState({ dock: this.state.dock === 'p' ? '' : 'p' }), dockA: () => this.setState({ dock: this.state.dock === 'a' ? '' : 'a' }),
      dockOpenP: st.dock === 'p', dockOpenA: st.dock === 'a',
      pd: { has: pdItems.length > 0, none: !pdItems.length, items: pdItems },
      ad: { has: adRows.length > 0, none: !adRows.length, rows: adRows },
      sv: { from: SV.from, to: SV.to, setFrom: (v) => { this.setState({ sv: { ...(this.state.sv || {}), from: v, to: (this.state.sv || {}).to || v } }); setTimeout(() => this.loadShow(), 0); }, setTo: (v) => { this.setState({ sv: { ...(this.state.sv || {}), to: v, from: (this.state.sv || {}).from || v } }); setTimeout(() => this.loadShow(), 0); },
        has: svRows.length > 0, none: !svRows.length, rows: svRows, msg: SV.rows === null ? 'Loading…' : 'No vouchers in these dates' },
      ba,
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy, saveL: st.busy ? 'Saving…' : 'Save', save: () => this.save(),
      noDel: !d || !!st.busy, remove: () => this.remove(), cancel: () => { this.newDoc(); this.setState({ bankLocked: false }); this.focusId('p-bank'); },
      // old FrmBankMst: Bank Account → Mode → Voucher No → Date → Slip No. → Search Bill No → the grid's Party Name
      enterMap: JSON.stringify({ 'p-mode': 'p-no', 'p-no': 'p-dt', 'p-coll': 'p-dt', ...(cash && k !== 'c' && st.rows.length ? { ['pr-' + st.rows[st.rows.length - 1].key + '-r']: '!addrow' } : {}) })
    };
  }
}

/* ----- view ----- */
class PaymentsView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap}>
        <div className="sbw">
          <Sidebar active="pay" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.regHref}>
                {v.regL}
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                {v.title}
              </span>
              <span className={v.tagC}>
                {v.tagL}
              </span>
            </div>
            <div className="seg" role="group" aria-label="Voucher type">
              <button type="button" className={v.seg?.r} onClick={v.setR} data-enter="skip">
                Bank Receipt
              </button>
              <button type="button" className={v.seg?.p} onClick={v.setP} data-enter="skip">
                Bank Payment
              </button>
              <button type="button" className={v.seg?.rr} onClick={v.setRR} data-enter="skip">
                Receipt Return
              </button>
              <button type="button" className={v.seg?.c} onClick={v.setC} data-enter="skip">
                Contra
              </button>
            </div>
          </header>
          <div className="tbar" role="toolbar" aria-label="Tools">
            <div className="menu">
              <button className="btn gh sm" type="button" onClick={v.menuT} data-enter="skip" aria-expanded={v.menuOpen}>
                Option ▾
              </button>
              {' '}
              {v.menuOpen ? (
                <>
                  <div className="pop" role="menu">
                    <DcLink role="menuitem" href={v.hrefBank}>
                      Bank Master
                    </DcLink>
                    <DcLink role="menuitem" href={v.hrefNarr}>
                      Narration Master
                    </DcLink>
                    <DcLink role="menuitem" href={v.hrefParty}>
                      Party Master
                    </DcLink>
                  </div>
                </>
              ) : null}
            </div>
            <DcLink className="btn gh sm" href={v.regHref} data-enter="skip" title="The register (Alt+H)">
              Show Record
            </DcLink>
            <div className="rnav" role="group" aria-label="Vouchers of this book">
              <button className="nb" type="button" onClick={v.nav?.first} title="First (Ctrl+Home)" aria-label="First" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 5v14M18 6l-7 6 7 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.prev} title="Previous (Ctrl+PgUp)" aria-label="Previous" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
              {' '}
              <input className="sv" type="search" placeholder="Enter Voucher No Here...." aria-label="Search Voucher No" value={v.svq} onChange={v.setSvq} onKeyDown={v.svKey} data-enter="skip" autoComplete="off" />
              {' '}
              <button className="nb" type="button" onClick={v.nav?.next} title="Next (Ctrl+PgDn)" aria-label="Next" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.last} title="Last (Ctrl+End)" aria-label="Last" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 5v14M6 6l7 6-7 6" />
                </svg>
              </button>
            </div>
            <button className="btn gh sm" type="button" onClick={v.print} disabled={v.noPrint} data-enter="skip">
              Voucher Print
            </button>
            {' '}
            {v.canSlip ? (
              <>
                <button className="btn gh sm" type="button" onClick={v.slipPrint} disabled={v.noSlip} data-enter="skip" title="Bank deposit slip of this slip no">
                  Slip Print
                </button>
              </>
            ) : null}
            {' '}
            {v.canChq ? (
              <>
                <button className="btn gh sm" type="button" onClick={v.chqPrint} disabled={v.noChq} data-enter="skip" title="Print the cheque payments of this bank">
                  Cheque Print
                </button>
              </>
            ) : null}
            {' '}
            <span className="sp" />
            {' '}
            <span className="ut" title="Who saved it last">
              {v.udt}
            </span>
            {' '}
            <button className="btn gh sm" type="button" onClick={v.showT} data-enter="skip" aria-pressed={v.showOpen}>
              Show Vouchers
            </button>
          </div>
          <div className="body">
            <div className="form">
              <section className="ohd" aria-label="Voucher details">
                <div className={v.r1Cls}>
                  <div className="oc">
                    <label htmlFor="p-bank">
                      {v.bankL}
                    </label>
                    <div className="fw">
                      <Lookup fid="p-bank" cls="fi" rows={v.lkx?.banks} cols={v.lkx?.bankCols} value={v.f?.bankAccountId} onPick={v.pickBank} ph={v.bankL} noun="account" disabled={v.bankLocked} />
                    </div>
                  </div>
                  <div className="oc">
                    <label htmlFor="p-bal">
                      Balance
                    </label>
                    <input id="p-bal" className="fi r" type="text" value={v.balance} readOnly tabIndex="-1" />
                  </div>
                  <div className="oc">
                    <label htmlFor="p-mode">
                      Mode
                    </label>
                    <select id="p-mode" className="fi" value={v.f?.modeName} onChange={v.setMode}>
                      {(v.modes || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o}>
                            {o}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                  </div>
                  {v.isPay ? (
                    <>
                      <div className="oc">
                        <label htmlFor="p-ccl">
                          C.C. Limit
                        </label>
                        <input id="p-ccl" className="fi r" type="text" value={v.ccl} readOnly tabIndex="-1" />
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.isRec ? (
                    <>
                      <div className="oc">
                        <label htmlFor="p-coll">
                          Coll Id
                        </label>
                        <input id="p-coll" className="fi" type="text" value={v.f?.collId} onChange={v.set?.collId} autoComplete="off" />
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="orow r2">
                  <div className="oc">
                    <label htmlFor="p-no">
                      Voucher No
                    </label>
                    <input id="p-no" className="fi" type="text" value={v.noEdit ? v.noText : v.docNo} readOnly={!v.noEdit} tabIndex="0" data-stop="1" data-enter={v.noEdit ? 'keep' : undefined}
                      title="F3: type a voucher no, Enter opens it" onKeyDown={v.noKey} onChange={v.noChange} onBlur={v.noBlur} />
                  </div>
                  <div className="oc">
                    <label htmlFor="p-dt">
                      Date
                    </label>
                    <div className="fw dtw">
                      <DateField fid="p-dt" cls="fi" value={v.f?.date} onChange={v.setDate} aria="Date" />
                    </div>
                    <span className="day">
                      {v.dayName}
                    </span>
                  </div>
                  <div className="oc">
                    <label htmlFor="p-slip">
                      Slip No.
                    </label>
                    <input id="p-slip" className="fi" type="text" value={v.f?.slipNo} onChange={v.set?.slipNo} autoComplete="off" />
                  </div>
                  <div className="oc">
                    <label htmlFor="p-sb">
                      Search Bill No
                    </label>
                    <input id="p-sb" className="fi" type="text" value={v.f?.searchBill} onChange={v.set?.searchBill} onKeyDown={v.searchKey} autoComplete="off" />
                  </div>
                  <div className="oc">
                    <label htmlFor="p-cc">
                      Daily CC Limit
                    </label>
                    <input id="p-cc" className="fi r" type="text" value={v.ccLimit} readOnly tabIndex="-1" />
                  </div>
                </div>
              </section>
              <section className="items" aria-label="Accounts">
                <div className="cap">
                  <b>
                    {v.gridT}
                  </b>
                  <span>
                    {v.gridHint}
                  </span>
                  <span style={{"flex":"1"}} />
                  {v.canAdd ? (
                    <>
                      <button className="btn gh sm" type="button" onClick={v.addRow} data-enter="skip">
                        + Add row
                      </button>
                    </>
                  ) : null}
                </div>
                <div className="tw">
                  <table style={{"width":"100%"}} data-noresize="1">
                    <thead>
                      <tr>
                        <th className="n">
                          #
                        </th>
                        <th style={{"width":"27%","minWidth":"220px"}}>
                          {v.partyL}
                        </th>
                        {v.showBank ? (
                          <>
                            <th style={{"width":"15%","minWidth":"140px"}}>
                              Bank Name
                            </th>
                          </>
                        ) : null}
                        {v.showChq ? (
                          <>
                            <th style={{"width":"11%","minWidth":"100px"}}>
                              Cheque No
                            </th>
                          </>
                        ) : null}
                        <th className="r" style={{"width":"12%","minWidth":"110px"}}>
                          Amount
                        </th>
                        {v.showBill ? (
                          <>
                            <th style={{"width":"18%","minWidth":"150px"}}>
                              Bill No
                            </th>
                          </>
                        ) : null}
                        <th style={{"width":"17%","minWidth":"150px"}}>
                          Remark
                        </th>
                        <th style={{"width":"30px"}} />
                      </tr>
                    </thead>
                    <tbody>
                      {(v.grid || []).map((g, $index) => (
                        <Fragment key={$index}>
                          <tr className={g?.cls} onFocus={g?.focus} onMouseDown={g?.focus}>
                            <td className="n">
                              {g?.n}
                            </td>
                            <td>
                              <Lookup fid={g?.idP} cls="cin" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={g?.partyId} onPick={g?.pickParty} ph={v.partyL} noun="party" />
                            </td>
                            {v.showBank ? (
                              <>
                                <td>
                                  <Lookup fid={g?.idB} cls="cin" rows={v.lkx?.bankNames} cols={v.lkx?.bankNameCols} value={g?.bankNameId} text={g?.bankName} onPick={g?.pickBankName} ph="Bank Name" noun="bank" />
                                </td>
                              </>
                            ) : null}
                            {v.showChq ? (
                              <>
                                <td>
                                  <input id={g?.idC} className="cin" type="text" aria-label="Cheque No" value={g?.chequeNo} onChange={g?.setChq} onBlur={g?.chqBlur} autoComplete="off" />
                                </td>
                              </>
                            ) : null}
                            <td>
                              <input id={g?.idA} className="cin r" type="text" inputMode="decimal" aria-label="Amount" value={g?.amount} onChange={g?.setAmt} onKeyDown={g?.amtKey} data-enter="keep" autoComplete="off" />
                            </td>
                            {v.showBill ? (
                              <>
                                <td>
                                  <input id={g?.idN} className="cin bn" type="text" aria-label="Bill No — Enter to adjust bills" title="Enter: adjust against bills" value={g?.billNo} onChange={v.noop} onKeyDown={g?.billKey} onDoubleClick={g?.openAdj} data-enter="keep" autoComplete="off" placeholder="Enter to adjust" />
                                </td>
                              </>
                            ) : null}
                            <td>
                              <Lookup fid={g?.idR} cls="cin" rows={v.lkx?.narrations} cols={v.lkx?.narrCols} value={g?.narrId} text={g?.narrText} onPick={g?.pickNarr} ph="Remark" noun="narration" />
                            </td>
                            <td>
                              <button className="del" type="button" tabIndex="-1" onClick={g?.del} title="Delete this row" aria-label="Delete row">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                  <path d="M6 6l12 12M18 6L6 18" />
                                </svg>
                              </button>
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td />
                        <td>
                          {v.footCount}
                        </td>
                        {v.showBank ? (
                          <>
                            <td />
                          </>
                        ) : null}
                        {v.showChq ? (
                          <>
                            <td />
                          </>
                        ) : null}
                        <td className="r">
                          {v.footAmt}
                        </td>
                        {v.showBill ? (
                          <>
                            <td />
                          </>
                        ) : null}
                        <td />
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
              <div className="due" role="status">
                {v.dueLine}
              </div>
              <div className="rmk">
                <label htmlFor="p-rmk">
                  Remark
                </label>
                <textarea id="p-rmk" className="fi" value={v.f?.remark} onChange={v.set?.remark} onKeyDown={v.rmkKey} />
              </div>
              <section className="dock" aria-label="Details">
                <div className="dtabs" role="tablist">
                  <button type="button" role="tab" className={v.dk?.p} onClick={v.dockP} data-enter="skip">
                    Party Details
                  </button>
                  <button type="button" role="tab" className={v.dk?.a} onClick={v.dockA} data-enter="skip">
                    Adjust Bill Details
                  </button>
                </div>
                {v.dockOpenP ? (
                  <>
                    <div className="dbody">
                      {v.pd?.has ? (
                        <>
                          <div className="pdet">
                            {(v.pd?.items || []).map((x, $index) => (
                              <Fragment key={$index}>
                                <div title={x?.v}>
                                  <b>
                                    {x?.k}
                                  </b>
                                  {x?.v}
                                </div>
                              </Fragment>
                            ))}
                          </div>
                        </>
                      ) : null}
                      {' '}
                      {v.pd?.none ? (
                        <>
                          <div className="muted">
                            Select a party to see its details
                          </div>
                        </>
                      ) : null}
                    </div>
                  </>
                ) : null}
                {' '}
                {v.dockOpenA ? (
                  <>
                    <div className="dbody">
                      {v.ad?.has ? (
                        <>
                          <table className="mini">
                            <thead>
                              <tr>
                                <th>
                                  Reffrence Type
                                </th>
                                <th>
                                  Bill No.
                                </th>
                                <th>
                                  Date
                                </th>
                                <th className="r">
                                  Bill Amount
                                </th>
                                <th className="r">
                                  Amount
                                </th>
                                <th>
                                  Cheque No
                                </th>
                                <th>
                                  Refference No
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(v.ad?.rows || []).map((x, $index) => (
                                <Fragment key={$index}>
                                  <tr tabIndex="0" onDoubleClick={x?.open} onKeyDown={x?.key} title="Double-click or Enter: open the bill" style={{"cursor":"pointer"}}>
                                    <td>
                                      {x?.t}
                                    </td>
                                    <td>
                                      {x?.no}
                                    </td>
                                    <td>
                                      {x?.dt}
                                    </td>
                                    <td className="r">
                                      {x?.net}
                                    </td>
                                    <td className="r">
                                      {x?.amt}
                                    </td>
                                    <td>
                                      {x?.chq}
                                    </td>
                                    <td>
                                      {x?.ref}
                                    </td>
                                  </tr>
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </>
                      ) : null}
                      {' '}
                      {v.ad?.none ? (
                        <>
                          <div className="muted">
                            No bills adjusted on this row yet — Enter on Bill No
                          </div>
                        </>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </section>
            </div>
            {v.showOpen ? (
              <>
                <aside className="rpanel" aria-label="Show Vouchers">
                  <div className="rph">
                    <b>
                      Show Vouchers
                    </b>
                    <span className="muted" style={{"fontSize":"12px"}}>
                      From Dt.
                    </span>
                    <div className="fw">
                      <DateField fid="sv-from" cls="fi" value={v.sv?.from} onChange={v.sv?.setFrom} aria="From Dt." />
                    </div>
                    <span className="muted" style={{"fontSize":"12px"}}>
                      To Dt.
                    </span>
                    <div className="fw">
                      <DateField fid="sv-to" cls="fi" value={v.sv?.to} onChange={v.sv?.setTo} aria="To Dt." />
                    </div>
                  </div>
                  <div className="rpl">
                    {v.sv?.has ? (
                      <>
                        <table className="mini" style={{"width":"100%"}}>
                          <thead>
                            <tr>
                              <th>
                                Voucher No
                              </th>
                              <th>
                                Date
                              </th>
                              <th>
                                Account
                              </th>
                              <th className="r">
                                Amount
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(v.sv?.rows || []).map((x, $index) => (
                              <Fragment key={$index}>
                                <tr className={x?.cls} onClick={x?.open} title="Open">
                                  <td>
                                    {x?.no}
                                  </td>
                                  <td>
                                    {x?.dt}
                                  </td>
                                  <td style={{"maxWidth":"130px","overflow":"hidden","textOverflow":"ellipsis"}}>
                                    {x?.party}
                                  </td>
                                  <td className="r">
                                    {x?.amt}
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </>
                    ) : null}
                    {v.sv?.none ? (
                      <>
                        <div className="pempty">
                          {v.sv?.msg}
                        </div>
                      </>
                    ) : null}
                  </div>
                </aside>
              </>
            ) : null}
          </div>
          <div className="act">
            <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
              {v.note}
            </span>
            <div style={{"flex":"1"}} />
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
              {v.saveL}{" "}
              <kbd>
                F2
              </kbd>
            </button>
            {' '}
            <button className="btn no" type="button" onClick={v.remove} disabled={v.noDel} data-enter="skip">
              Delete
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.cancel} data-enter="skip">
              Cancel
            </button>
            {' '}
            <DcLink className="btn gh" href={v.regHref} data-enter="skip">
              {"Close "}
              <kbd>
                Esc
              </kbd>
            </DcLink>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="pay" />
        </div>
        {v.ba?.open ? (
          <>
            <div className="ov" onMouseDown={v.ba?.backdrop}>
              <div className="dlg" role="dialog" aria-modal="true" aria-label="Bill Adjustment">
                <div className="dh">
                  <b>
                    Bill Adjustment
                  </b>
                  <span>
                    {v.ba?.sub}
                  </span>
                  <input id="ba-q" className="fi sq" type="search" placeholder="Search bill no, date, book, broker…" value={v.ba?.q} onChange={v.ba?.onQ} onKeyDown={v.ba?.key} autoComplete="off" />
                </div>
                <div className="dsum">
                  <span className="rem">
                    Remaining Amount
                    <b>
                      {v.ba?.rem}
                    </b>
                  </span>
                  <span>
                    Adjustment Amount
                    <b>
                      {v.ba?.tot}
                    </b>
                  </span>
                  <span>
                    Paid Amount
                    <b>
                      {v.ba?.paid}
                    </b>
                  </span>
                  {' '}
                  <label className="chk">
                    <input type="checkbox" checked={v.ba?.auto} onChange={v.ba?.togAuto} />
                    {" Auto Adjust Amount"}
                  </label>
                  {' '}
                  <span>
                    Selected Total Bill
                    <b>
                      {v.ba?.selN}
                    </b>
                  </span>
                  {v.ba?.auto ? (
                    <>
                      <span>
                        Selected Bill Net Amount
                        <b>
                          {v.ba?.selAmt}
                        </b>
                      </span>
                    </>
                  ) : null}
                </div>
                <div className="db">
                  {v.ba?.has ? (
                    <>
                      <div className="tw lt">
                        <table>
                          <thead>
                            <tr>
                              {(v.ba?.cols || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  <th className={c?.a}>
                                    {c?.l}
                                  </th>
                                </Fragment>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(v.ba?.rows || []).map((r, $index) => (
                              <Fragment key={$index}>
                                <tr className={r?.cls} onClick={r?.pick}>
                                  <td>
                                    <input type="checkbox" checked={r?.on} onChange={r?.tog} aria-label={r?.no} tabIndex="-1" />
                                  </td>
                                  {(r?.cells || []).map((x, $index) => (
                                    <Fragment key={$index}>
                                      {x?.ed ? (
                                        <>
                                          <td className="r">
                                            <input id={x?.id} className={x?.ic} type="text" inputMode="decimal" aria-label={`${x?.al ?? ""} ${r?.no ?? ""}`} value={x?.v} onChange={x?.on} onKeyDown={x?.key} onClick={x?.stop} autoComplete="off" data-enter="keep" />
                                          </td>
                                        </>
                                      ) : null}
                                      {x?.ro ? (
                                        <>
                                          <td className={x?.a}>
                                            {x?.v}
                                          </td>
                                        </>
                                      ) : null}
                                    </Fragment>
                                  ))}
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              {(v.ba?.foot || []).map((x, $index) => (
                                <Fragment key={$index}>
                                  <td className={x?.a}>
                                    {x?.v}
                                  </td>
                                </Fragment>
                              ))}
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </>
                  ) : null}
                  {v.ba?.none ? (
                    <>
                      <div className="pempty">
                        {v.ba?.msg}
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="df">
                  {v.ba?.more ? (
                    <>
                      <span className="tag t-blue">
                        {v.ba?.more}
                      </span>
                    </>
                  ) : null}
                  <span className="muted">
                    ↑ ↓ move · Enter or click ticks a bill · type the Adj Amount · Enter on Add/Less books it · Ctrl + Enter OK · Esc close
                  </span>
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.ba?.close}>
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                  <button className="btn pr" type="button" onClick={v.ba?.ok}>
                    {"Add & OK "}
                    <kbd>
                      Ctrl+Enter
                    </kbd>
                  </button>
                </div>
              </div>
            </div>
            {v.ba?.pn?.open ? (
              <>
                <div className="pnw">
                  <div className="pnl" role="dialog" aria-modal="true" aria-label="Add / Less" data-entry="1">
                    <div className="dh">
                      <b>
                        Add / Less
                      </b>
                      <span>
                        {v.ba?.pn?.sub}
                      </span>
                    </div>
                    <div className="db">
                      <div className="tw lt">
                        <table style={{"width":"100%"}}>
                          <thead>
                            <tr>
                              <th style={{"minWidth":"260px"}}>
                                Account
                              </th>
                              <th className="r">
                                Per
                              </th>
                              <th className="r">
                                Qty
                              </th>
                              <th className="r">
                                G.S.T.
                              </th>
                              <th className="r">
                                Amount
                              </th>
                              <th>
                                Type
                              </th>
                              <th className="r">
                                Taxable Values
                              </th>
                              <th style={{"width":"28px"}} />
                            </tr>
                          </thead>
                          <tbody>
                            {(v.ba?.pn?.rows || []).map((j, $index) => (
                              <Fragment key={$index}>
                                <tr>
                                  <td>
                                    <Lookup fid={j?.idA} cls="cin" rows={v.ba?.pn?.accs} cols={v.ba?.pn?.accCols} value={j?.accountId} onPick={j?.pick} ph="Account" noun="account" />
                                  </td>
                                  <td className="r">
                                    <input id={j?.idP} className="cin r w5" type="text" inputMode="decimal" aria-label="Per" value={j?.per} onChange={j?.setPer} autoComplete="off" />
                                  </td>
                                  <td className="r">
                                    <input id={j?.idQ} className="cin r w5" type="text" inputMode="decimal" aria-label="Qty" value={j?.qty} onChange={j?.setQty} autoComplete="off" />
                                  </td>
                                  <td className="r">
                                    <input id={j?.idG} className="cin r w5" type="text" inputMode="decimal" aria-label="G.S.T." value={j?.gst} onChange={j?.setGst} autoComplete="off" />
                                  </td>
                                  <td className="r">
                                    <input id={j?.idM} className="cin r w8" type="text" inputMode="decimal" aria-label="Amount" value={j?.amount} onChange={j?.setAmt} autoComplete="off" />
                                  </td>
                                  <td>
                                    <select id={j?.idT} className="cin" aria-label="Type" value={j?.dc} onChange={j?.setDc} onKeyDown={j?.typeKey} data-enter="keep">
                                      <option value="C">
                                        C
                                      </option>
                                      <option value="D">
                                        D
                                      </option>
                                    </select>
                                  </td>
                                  <td className="r">
                                    {j?.tax}
                                  </td>
                                  <td>
                                    <button className="del" type="button" tabIndex="-1" onClick={j?.del} title="Delete this row" aria-label="Delete row">
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                        <path d="M6 6l12 12M18 6L6 18" />
                                      </svg>
                                    </button>
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className="dsum">
                      <span>
                        Totale Amount
                        <b>
                          {v.ba?.pn?.total}
                        </b>
                      </span>
                      <span>
                        Totale Adjust Amount
                        <b>
                          {v.ba?.pn?.tot}
                        </b>
                      </span>
                      <span className={v.ba?.pn?.remCls}>
                        Remain Amount
                        <b>
                          {v.ba?.pn?.rem}
                        </b>
                      </span>
                      {v.ba?.pn?.hasTds ? (
                        <>
                          <span>
                            T.D.S.
                            <b>
                              {v.ba?.pn?.tds}
                            </b>
                          </span>
                        </>
                      ) : null}
                      {' '}
                      <label className="chk">
                        <input type="checkbox" checked={v.ba?.pn?.noa} onChange={v.ba?.pn?.togNoa} data-enter="skip" />
                        {" Not On Account?"}
                      </label>
                    </div>
                    <div className="pnote">
                      Note: if you have received an interest cheque, first adjust it against the sale bill, then create the debit note against the sale bill.
                    </div>
                    <div className="df">
                      <span className="muted">
                        {v.ba?.pn?.msg}
                      </span>
                      <span style={{"flex":"1"}} />
                      <button className="btn gh" type="button" onClick={v.ba?.pn?.addRow} data-enter="skip">
                        + Row
                      </button>
                      <button className="btn gh" type="button" onClick={v.ba?.pn?.close} data-enter="skip">
                        {"Close "}
                        <kbd>
                          Esc
                        </kbd>
                      </button>
                      <button id="pn-ok" className="btn pr" type="button" onClick={v.ba?.pn?.ok}>
                        {"Add & OK"}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </div>
      </>
    );
  }
}

export default function Payments(props) {
  const theme = useTheme();
  return <PaymentsView {...props} theme={theme} />;
}
