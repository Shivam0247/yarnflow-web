/* eslint-disable */
// JournalForm — converted 1:1 from the YarnFlow design (JournalForm.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './JournalForm.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Journal voucher, debit note and credit note — the old software's FrmJounralVoucher (Ftype JOUNRAL / DBNT / CRNT),
 * as its designer layout (no saved layout exists for the note books):
 *   tool bar  Option (Party Master …) · Show Record · |< < [Enter Voucher No Here....] > >| · Print · [ user ] date · Show Vouchers
 *   rows      [Cost Center] Book Name / Voucher No. · Date · Broker · Sales Person · Cr Days · the balance of the account in focus
 *   grid      Account Name · Debit · Credit · [Item Name: book setting ItemInJV] · Bill No (Enter: Bill Adjustment) · Remark
 *             (Narration Master; new text: "Do You Want To Insert Narration?") — Σ Debit / Σ Credit; the amount in words
 *   below     Remark | IRN No · Ack No · Ack Dt · Party Vch No : / Party Vch Dt : · [Cr. Nt. Party Name]
 *             HSN Code (Enter: Hsn Wise Tax Slab) · Tax Slab · Before Tax Amount · Bill No · Bill Date
 *             CGST · SGST / UGST · IGST · TCS · CESS (Per(%) / Amount) · TDS Amount · T.D.S. Details (book Bok_IsTds)
 *   then      Save (F2) · Delete · Cancel · Close (Esc); docked Adjustment Details / History, Show Vouchers.
 * A note has two rows: the first account (party) debited on a debit note and credited on a credit note — its amount
 * goes on the other side of the second row by itself — and the second account. With the totals equal the old
 * CalculationForGst works the tax back out of the amount: TotalTax = CGST % + SGST % (the party in the company's
 * state, else IGST %), TCS = amt × TCS % first, Before Tax = (amt − TCS) ÷ ((100 + TotalTax) ÷ 100), each tax = Before
 * Tax × its % (rounded to paise). The server writes the rows as the old JVMst (documents.ts noteEntryLines).
 * The journal voucher (JOUNRAL) has the free rows, no Broker / IRN / Party Vch / HSN / taxes, as the old form hides.
 */
const KINDS = {
  jv: { ft: 'JOUNRAL', type: 'JOURNAL', slug: 'journals', title: 'Journal Voucher', reg: 'Journal register', list: 'JournalVoucherList', entry: 'JournalVoucherEntry', side: 'jvo', books: [21, 22], auto: [21] },
  dn: { ft: 'DBNT', type: 'DEBIT_NOTE', slug: 'debit-notes', title: 'Debit Note', reg: 'Debit note register', list: 'DebitNoteList', entry: 'DebitNoteEntry', side: 'dn', books: [19, 35], auto: [35] },
  cn: { ft: 'CRNT', type: 'CREDIT_NOTE', slug: 'credit-notes', title: 'Credit Note', reg: 'Credit note register', list: 'CreditNoteList', entry: 'CreditNoteEntry', side: 'cn', books: [20, 34], auto: [34] }
};
// old Bill Adjustment's designer columns (FrmBillAdjustment GridView1, no layout saved for these forms), in their order
const BA_COLS = [['no', 'Bill No'], ['dt', 'Date'], ['net', 'Net Amt', 'r'], ['paid', 'Paid Amt', 'r'], ['rem', 'Remain Amt', 'r'], ['qty', 'Qty', 'r'], ['taxable', 'TaxableAmt', 'r'], ['sgst', 'SGstAmt', 'r'],
  ['cgst', 'CGstAmt', 'r'], ['igst', 'IGstAmt', 'r'], ['brk', 'Broker'], ['intp', 'Int (%)', 'r'], ['diff', 'Difference', 'r'], ['book', 'Book Name'], ['cdp', 'Cal Dis(%)', 'r'], ['cdr', 'Cal Dis(Rs)', 'r'], ['tdisc', 'Tot. Discount', 'r'],
  ['tfr', 'Tot. Frieght', 'r'], ['cp', 'Collection Person'], ['avg', 'Avg Rate', 'r'], ['adj', 'Adj Amount', 'r'], ['al', 'Add/Less', 'r'], ['cr', 'Cr.Days', 'r'], ['dd', 'Diff.Days', 'r'], ['pdi', 'Per Day Int', 'r'],
  ['bi', 'Basic Int.', 'r'], ['gst', 'GST(%)', 'r'], ['wg', 'With GST Amt', 'r']];
// the bills the old journal form adjusts (Sal_PurBillRecAmt Ftype In ('PUR','SAL','GENSAL','GENPUR'))
const ADJ_TYPES = ['SALE_BILL', 'GENERAL_SALE', 'PURCHASE_BILL', 'GENERAL_PURCHASE'];
const RECV = ['SALE_BILL', 'GENERAL_SALE'];
const FT = { SALE_BILL: 'SAL', PURCHASE_BILL: 'PUR', DEBIT_NOTE: 'DBNT', INTEREST_DEBIT_NOTE: 'DBNT', CREDIT_NOTE: 'CRNT', GENERAL_PURCHASE: 'GENPUR', GENERAL_SALE: 'GENSAL', SALE_RETURN: 'SALRTN', PURCHASE_RETURN: 'PURRTN', JOURNAL: 'JOUNRAL', RECEIPT: 'BANKREC', PAYMENT: 'BANKPAY', RECEIPT_RETURN: 'BANKRECRTN', PAYMENT_RETURN: 'BANKPAYRTN', OPENING_BALANCE: 'OPENING' };
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
let KEYSEQ = 1;

/** the old NumberToString.InWords: "Ten Thousand Fifty One Rupees Only" */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty ', 'Thirty ', 'Fourty ', 'Fifty ', 'Sixty ', 'Seventy ', 'Eighty ', 'Ninety '];
function w2(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + ONES[n % 10]; }
function inWords(v) {
  const x = Math.abs(Number(v) || 0); let rs = Math.floor(x + 1e-9); const ps = Math.round((x - rs) * 100);
  const cr = Math.floor(rs / 1e7); rs %= 1e7; const lk = Math.floor(rs / 1e5); rs %= 1e5; const th = Math.floor(rs / 1e3); rs %= 1e3; const hu = Math.floor(rs / 100); const te = rs % 100;
  let s = '';
  if (cr) s += w2(cr) + ' Crore '; if (lk) s += w2(lk) + ' Lakh '; if (th) s += w2(th) + ' Thousand '; if (hu) s += ONES[hu] + ' Hundred '; if (te) s += w2(te);
  const whole = Math.floor(x + 1e-9);
  s = s.trim() + (whole === 1 ? ' Rupee ' : ' Rupees ');
  if (ps) s += ' And ' + w2(ps) + ' Paise ';
  return (s + ' Only').replace(/\s+/g, ' ').trim();
}

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { f: this.blank(), rows: [this.blankRow()], tds: this.blankTds(), cur: 0, note: '', err: false, busy: false, edit: null, ba: null, hs: null, td: null, menu: false, dock: '', show: false, sv: null, svq: '', ro: { bt: true, c: true, s: true, i: true }, noEdit: false, bookLocked: false, bal: null };
  }
  K() { return KINDS[this.props.kind] || KINDS.dn; }
  isNote() { return this.props.kind !== 'jv'; }
  isDN() { return this.props.kind === 'dn' || !this.props.kind; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  n(v) { return Number(String(v ?? '').replace(/[₹,\s]/g, '')) || 0; }
  fx(v) { const x = r2(v); return x ? String(x) : '0'; }
  inr(v, d = 2) { const x = Number(v) || 0; const s = Math.abs(x).toFixed(d); let [i, f] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (x < 0 ? '-' : '') + rest + l3 + (f ? '.' + f : ''); }
  // old ClearText: taxes and TDS 0, HSN the form setting 44 value (HSN Coded For CRNT And DBNT?), the rest empty; the date stays
  blank(date, lk0) {
    const lk = lk0 || (this.state && this.state.lk) || {}; const fs = (lk.formSettings || {})[this.K().ft] || [];
    const hsn = this.isNote() && fs.includes(44) ? String((lk.formSettingValues || {})['44'] || '') : '';
    return { costCenterId: '', bookId: '', date: date || this.today(), brokerId: '', salesPersonId: '', crDays: '0', remark: '', irn: '', ackNo: '', ackDt: '', partyVchNo: '', partyVchDt: '', crPartyId: '', crParty: '',
      hsn, slab: '', beforeTax: '0', billNo: '', billDate: '', cgstPct: '0', cgst: '0', sgstPct: '0', sgst: '0', igstPct: '0', igst: '0', tcsPct: '0', tcs: '0', cessPct: '0', cess: '0', tdsAmt: '0' };
  }
  blankRow() { return { key: KEYSEQ++, accountId: '', debit: '', credit: '', billNo: '', narr: '', narrText: '', itemId: '', allocs: null }; }
  blankTds() { return { accountId: '', sectionId: '', pct: '', sur: '', cess: '', amt: '', gross: '', date: '' }; }
  fail(m) { this.setState({ note: m, err: true }); return null; }
  say(m) { try { window.alert(m); } catch (e) {} }
  focusId(id) { setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); try { el.select && el.select(); } catch (e) {} } }, 30); }
  ledger(id) { const lk = this.state.lk || {}; return (lk.ledgers || []).find((a) => String(a.id) === String(id)) || null; }
  book() { const lk = this.state.lk || {}; return (lk.books || []).find((b) => String(b.id) === String(this.state.f.bookId)) || null; }
  rule(n, setting) { const lk = this.state.lk; const src = lk ? (setting ? lk.formSettings : lk.rules) : null; const r = src ? src[this.K().ft] : null; return !!(r && r.includes(n)); }
  bookSet(name) { const b = this.book(); return !!(b && (b.settings || []).includes(name)); }

  componentDidMount() {
    const api = this.api(); if (!api) return;
    let ed = null;
    try { ed = JSON.parse(window.localStorage.getItem('yf-view-' + this.props.kind) || 'null'); } catch (e) {}
    try { const fl = window.localStorage.getItem('yf-flash'); if (fl) { window.localStorage.removeItem('yf-flash'); this.setState({ note: fl }); } } catch (e) {}
    this.onKeys = (e) => this.globalKey(e);
    // old GridControl1_ProcessGridKey: Enter on the last column (Temp) of the last row
    this.onEnterAct = (e) => { if (e.detail && e.detail.name === 'temp') this.tempEnter(); };
    try { window.addEventListener('keydown', this.onKeys); document.addEventListener('yf-enter', this.onEnterAct); } catch (e) {}
    this.init().then(() => { if (this.props.mode === 'view' && ed && ed.id) this.openDoc(ed.id); else this.focusId('j-book'); });
  }
  componentWillUnmount() { try { window.removeEventListener('keydown', this.onKeys); document.removeEventListener('yf-enter', this.onEnterAct); } catch (e) {} }

  /** the form's books (old FillBookList: Bok_TraType 19,35 / 20,34 / 21,22, not provisional, not QD) */
  books(lk) {
    const K = this.K();
    return (lk.books || []).filter((b) => b.voucherType === K.type && b.isActive !== false && !b.provisional && !b.qdBook && (b.legacyType == null || K.books.includes(Number(b.legacyType))));
  }
  async init() {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups();
      const f0 = this.blank(undefined, lk);
      this.setState({ lk, f: f0 });
      const list = this.books(lk); const K = this.K();
      // the old list keeps BookPositionMst's order (none saved here): the user's own book — the default one, else the most used — first
      const manual = list.filter((b) => !K.auto.includes(Number(b.legacyType)));
      let book = manual.find((b) => b.isDefault) || null;
      if (!book && manual.length > 1) { try { const u = await api.get('/vouchers/' + K.slug + '/book-usage'); const top = (u || []).find((x) => manual.some((b) => b.id === x.id)); if (top) book = manual.find((b) => b.id === top.id); } catch (e) {} }
      if (!book) book = manual[0] || list[0] || null;
      const cc = (lk.costCenters || []).find((c) => c.isDefault) || (lk.costCenters || [])[0];
      this.setState({ f: { ...f0, bookId: book ? String(book.id) : '', costCenterId: cc ? String(cc.id) : '' } });
      this.number(book ? book.id : null);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async number(bookId) {
    const api = this.api(); if (!api) return;
    this.setState({ nextNo: '' });
    try { const nx = await api.get('/vouchers/' + this.K().slug + '/next-number', bookId ? { bookId } : undefined); if (!this.state.edit) this.setState({ nextNo: nx.number }); }
    catch (e) { this.setState({ note: api.message(e), err: true }); }
  }

  /* ------------------------------------------------------------------------------------ rows */
  setRow(i, patch, then) { const rows = this.state.rows.slice(); rows[i] = { ...rows[i], ...patch }; this.setState({ rows, note: this.state.err ? '' : this.state.note, err: false }, then); }
  totals(rows = this.state.rows) { return { db: r2(rows.reduce((a, r) => a + this.n(r.debit), 0)), cr: r2(rows.reduce((a, r) => a + this.n(r.credit), 0)) }; }
  /** an account picked on a row (old SetPartyEditValues): one already on another row is not taken; on the first row its
   *  broker and credit days come with it; the balance shows beside Cr Days (OnPartySelection) */
  pickAcc(i, x) {
    if (!x) { this.setRow(i, { accountId: '', allocs: null, billNo: '' }); return; }
    if (this.state.rows.some((r, j) => j !== i && String(r.accountId) === String(x.id))) return;
    const r = this.state.rows[i];
    this.setRow(i, { accountId: String(x.id), ...(String(r.accountId) === String(x.id) ? {} : { allocs: null, billNo: '' }) });
    const a = this.ledger(x.id);
    if (i === 0 && a) this.setState({ f: { ...this.state.f, brokerId: a.brokerId ? String(a.brokerId) : '', crDays: a.creditDays != null ? String(a.creditDays) : '0' } });
    this.setState({ cur: i, bal: a ? Number(a.balance) || 0 : 0 });
  }
  /** old RepositoryItemTextEditDb_EditValueChanged / ..Cr_: the other side of the row is cleared; on a note the first
   *  row's amount goes on the other side of the second row; GridView1_CellValueChanged: the first account of a debit
   *  note is debited, of a credit note credited */
  setAmt(i, side, v) {
    const rows = this.state.rows.slice(); const other = side === 'debit' ? 'credit' : 'debit';
    rows[i] = { ...rows[i], [side]: v };
    if (this.n(v) && this.n(rows[i][other])) rows[i][other] = '';
    if (this.isNote() && i === 0 && rows[1]) rows[1] = { ...rows[1], [other]: v, ...(this.n(v) && this.n(rows[1][side]) ? { [side]: '' } : {}) };
    this.setState({ rows, note: this.state.err ? '' : this.state.note, err: false }, () => this.calcGst());
  }
  amtBlur(i, side) {
    if (!this.isNote() || i !== 0) return;
    const r = this.state.rows[0]; const v = this.n(r[side]);
    if (!(v > 0)) return;
    if (this.isDN() && side === 'credit') { this.say('First account should be debited.'); this.setRow(0, { credit: '' }); if (this.state.rows[1]) this.setRow(1, { debit: '' }); }
    else if (!this.isDN() && side === 'debit') { this.say('First account should be credited.'); this.setRow(0, { debit: '' }); if (this.state.rows[1]) this.setRow(1, { credit: '' }); }
  }
  addRow() {
    // old: a new row takes the first row's Remark and Bill No; a note's second row its amount on the other side; a
    // journal's the difference of the totals
    const rows = this.state.rows.slice(); const r0 = rows[0] || {}; const nr = { ...this.blankRow(), narr: r0.narr, narrText: r0.narrText, billNo: '' };
    nr.billNo = r0.billNo ? r0.billNo : '';
    const t = this.totals(rows);
    if (this.isNote()) { if (this.isDN()) nr.credit = r0.debit; else nr.debit = r0.credit; }
    else if (this.n(r0.debit) > 0 && t.db > 0) { if (t.db - t.cr) nr.credit = this.fx(t.db - t.cr); }
    else if (t.cr - t.db) nr.debit = this.fx(t.cr - t.db);
    rows.push(nr);
    this.setState({ rows, cur: rows.length - 1 }, () => this.calcGst());
    this.focusId('jr-' + nr.key + '-a');
  }
  delRow(i) {
    const r = this.state.rows[i];
    if (!window.confirm('Are You Sure Want To Delete Selected Item?')) return;
    let rows = this.state.rows.filter((_, j) => j !== i); if (!rows.length) rows = [this.blankRow()];
    this.setState({ rows, cur: Math.min(this.state.cur, rows.length - 1) }, () => this.calcGst());
    void r;
  }
  /** old GridControl1_ProcessGridKey, Enter on the last column of the last row */
  tempEnter() {
    const rows = this.state.rows; const t = this.totals();
    if (this.isNote() && rows.length === 2) { this.calcGst(); this.focusId('j-rmk'); return; }
    if (t.db === t.cr && t.db > 0) { this.focusId('j-rmk'); return; }
    if (window.confirm('Do You Want To Add New Row?')) this.addRow(); else this.focusId('j-rmk');
  }
  /** a remark typed that is not in the Narration Master (old RepositoryItemLookUpEditRemark_KeyDown) */
  async newNarr(i, text) {
    const api = this.api(); if (!api) return;
    if (!window.confirm('Do You Want To Insert Narration?')) return;
    try {
      const out = await api.post('/masters/narrations', { name: String(text).toUpperCase() });
      api.invalidate(); const lk = await api.lookups(); this._lkx = null;
      const hit = (lk.narrationList || []).find((x) => x.id === out.id) || (lk.narrationList || []).find((x) => x.name === String(text).toUpperCase());
      this.setState({ lk });
      if (hit) this.setRow(i, { narr: String(hit.code), narrText: hit.name });
    } catch (e) { this.fail(api.message(e)); }
  }

  /* ----------------------------------------------------------- GST (old CalculationForGst and the slab) */
  sameState() {
    const lk = this.state.lk || {}; const a = this.ledger((this.state.rows[0] || {}).accountId);
    const st = a ? a.stateCode || String(a.gstin || '').slice(0, 2) : '';
    return !!st && String(st) === String(lk.companyStateCode || '');
  }
  /** old CalculationForGst: with Σ Debit = Σ Credit the tax is worked back out of the amount */
  calcGst() {
    if (!this.isNote()) return;
    const f = { ...this.state.f }; const t = this.totals();
    if (!(t.db > 0 && t.db === t.cr) || !this.state.rows.some((r) => r.accountId)) return;
    const n = (k) => this.n(f[k]);
    const total = this.sameState() ? n('cgstPct') + n('sgstPct') : n('igstPct');
    let amt = r2(t.db);
    if (n('tcsPct') > 0) amt -= r2(amt * n('tcsPct') / 100);
    const before = r2(amt / ((100 + total) / 100));
    if (n('cgstPct') > 0) f.cgst = this.fx(before * n('cgstPct') / 100);
    if (n('sgstPct') > 0) f.sgst = this.fx(before * n('sgstPct') / 100);
    if (n('igstPct') > 0) f.igst = this.fx(before * n('igstPct') / 100);
    if (n('tcsPct') > 0) f.tcs = this.fx(amt * n('tcsPct') / 100);
    f.beforeTax = this.fx(before);
    this.setState({ f });
  }
  /** old ComboBoxEditGstSlab_EditValueChanged: the other side's tax goes to 0 (IGST for a party in the state, else CGST / SGST) */
  slabChanged(patch) {
    const f = { ...this.state.f, ...(patch || {}) };
    if (f.slab !== '' && this.state.rows.some((r) => r.accountId)) {
      if (this.sameState()) Object.assign(f, { igstPct: '0', igst: '0' });
      else Object.assign(f, { cgstPct: '0', sgstPct: '0', cgst: '0', sgst: '0' });
    }
    this.setState({ f }, () => this.calcGst());
  }
  /** old GetGstPerList: the HSN's slab (Tax_Type 1) — else the tax code's — with its rates as on the date */
  gstPer(hsn, dateIso, code) {
    const lk = this.state.lk || {}; const all = lk.taxSlabs || [];
    const s = (hsn && all.find((x) => x.hsnWise && String(x.name).trim() === String(hsn).trim())) || (code && all.find((x) => String(x.code) === String(code))) || null;
    if (!s) return null;
    const rates = (s.rates || []).filter((x) => !dateIso || !x.date || x.date <= dateIso).sort((a, b) => (a.date < b.date ? 1 : -1));
    const r = rates[0] || (s.rates || [])[0]; if (!r) return null;
    return { c: r.cgst, s: r.sgst, i: r.igst, code: String(s.code) };
  }
  /** old DateEditEntry_EditValueChanged: with an HSN and a slab the rates of the new date */
  dateGst() {
    const f = this.state.f; if (!this.isNote() || !f.slab || !String(f.hsn || '').trim() || !(this.n(f.slab) > 0)) return;
    const g = this.gstPer(f.hsn, this.iso(f.date), f.slab); if (!g) return;
    this.slabChanged({ cgstPct: String(g.c), sgstPct: String(g.s), igstPct: String(g.i), slab: g.code });
  }
  /** old FillGstDataFromHsn (a row picked in Hsn Wise Tax Slab) */
  useHsn(s) {
    const r = (s.rates || []).filter((x) => !x.date || x.date <= (this.iso(this.state.f.date) || '9999')).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || (s.rates || [])[0] || { cgst: 0, sgst: 0, igst: 0 };
    this.setState({ hs: null });
    this.slabChanged({ cgstPct: String(r.cgst), sgstPct: String(r.sgst), igstPct: String(r.igst), hsn: s.name, slab: String(s.code) });
    this.focusId(this.showSlab() ? 'j-slab' : 'j-bno');
  }
  showSlab() { const b = this.book(); return this.isNote() && !!(b && b.isTds); }

  /* ------------------------------------------------------------ Bill Adjustment (old FrmBillAdjustment) */
  mainGroupOk(acc) {
    // old: Gr_MainGroup 5 / 6 — an account under CURRENT ASSETS or CURRENT LIABILITIES
    const lk = this.state.lk || {}; const gs = new Map((lk.accountGroups || []).map((g) => [g.id, g]));
    let g = acc ? gs.get(acc.groupId) : null; let guard = 0;
    while (g && g.parentId && gs.get(g.parentId) && guard++ < 20) g = gs.get(g.parentId);
    const nm = g ? String(g.name || '').trim().toUpperCase() : '';
    return nm === 'CURRENT ASSETS' || nm === 'CURRENT LIABILITIES';
  }
  billKey(i, e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const r = this.state.rows[i];
      const can = r.accountId && (this.n(r.debit) || this.n(r.credit)) && !(this.isNote() && i === 1) && this.mainGroupOk(this.ledger(r.accountId));
      if (can) this.openAdj(i); else this.focusId('jr-' + r.key + '-r');
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const r = this.state.rows[i]; if (r.allocs && r.allocs.length && window.confirm('Remove the bill adjustment of this row?')) this.setRow(i, { allocs: null, billNo: '' }); }
  }
  async openAdj(i) {
    const api = this.api(); const r = this.state.rows[i]; if (!api || !r) return;
    const edit = this.state.edit;
    this.setState({ ba: { i, bills: null, sel: {}, ip: {}, dp: {}, q: '', hi: 0 }, note: '', err: false });
    try {
      const qy = (side) => ({ side, asOn: this.iso(this.state.f.date) || undefined, ...(edit ? { exclude: edit.id } : {}) });
      const [a, b] = await Promise.all([api.get('/accounts/' + r.accountId + '/open-bills', qy('receivable')), api.get('/accounts/' + r.accountId + '/open-bills', qy('payable'))]);
      let bills = a.concat(b).filter((x) => ADJ_TYPES.includes(x.type)).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : String(x.number).localeCompare(String(y.number), 'en', { numeric: true })));
      const sel = {}; const have = new Set(bills.map((x) => x.id));
      (r.allocs || []).forEach((al) => { sel[al.billId] = String(Math.abs(al.amount)); if (!have.has(al.billId)) bills = bills.concat([{ id: al.billId, number: al.number, date: al.date, net: al.net || Math.abs(al.amount), pending: Math.abs(al.amount), type: al.type, qty: 0 }]); });
      const st = this.state.ba; if (!st || st.i !== i) return;
      this.setState({ ba: { ...st, bills, sel } });
      setTimeout(() => this.focusId('ba-q'), 60);
    } catch (e) { this.setState({ ba: null, note: api.message(e), err: true }); }
  }
  baRows() {
    const ba = this.state.ba; if (!ba || !ba.bills) return [];
    const q = String(ba.q || '').trim().toLowerCase(); if (!q) return ba.bills;
    return ba.bills.filter((b) => [b.number, this.dmy(b.date), b.bookName, b.brokerName].join(' ').toLowerCase().includes(q));
  }
  baTotals() { const ba = this.state.ba; const r = this.state.rows[ba.i] || {}; const amt = this.n(r.debit) || this.n(r.credit); const tot = Object.values(ba.sel).reduce((a, v) => a + this.n(v), 0); return { amt, tot: r2(tot), rem: r2(amt - tot) }; }
  baToggle(b) {
    const ba = this.state.ba; if (!ba) return;
    if (b.locked) { this.say('Bill Is Locked, You Can Not Select It.'); return; }
    const sel = { ...ba.sel };
    if (sel[b.id] !== undefined) delete sel[b.id];
    else { const t = this.baTotals(); const a = Math.min(b.pending, Math.max(0, t.rem)); if (!(a > 0.004)) { this.setState({ note: 'Nothing left to adjust', err: false }); return; } sel[b.id] = a.toFixed(2); }
    this.setState({ ba: { ...ba, sel } });
  }
  /** the sign of a settlement: what the row does to the party against the bill's side (debit note on a sale bill opens it again) */
  allocSign(i, billType) { const r = this.state.rows[i]; const debit = this.n(r.debit) > 0; const recv = RECV.includes(billType); return recv ? (debit ? -1 : 1) : (debit ? 1 : -1); }
  baOk() {
    const ba = this.state.ba; if (!ba || !ba.bills) return;
    const t = this.baTotals();
    if (t.tot > t.amt + 0.005) { this.say('Adjusted amount is more than the amount of the row.'); return; }
    if (Math.abs(t.rem) > 0.005 && t.tot > 0) { if (!window.confirm('Are You Sure Want To Adjust Remaining Amount As On Account?')) { this.say('First You Need To Adjust Remain Amount.'); return; } }
    const picked = ba.bills.filter((b) => this.n(ba.sel[b.id]) > 0);
    const allocs = picked.map((b) => ({ billId: b.id, amount: r2(this.allocSign(ba.i, b.type) * this.n(ba.sel[b.id])), number: b.number, date: b.date, net: b.net, type: b.type }));
    const r = this.state.rows[ba.i];
    this.setRow(ba.i, { allocs, billNo: allocs.map((a) => a.number).join(',') });
    this.setState({ ba: null });
    // old: on a new entry the first ticked bill fills Bill No / Bill Date and the sales person (the bill's, else its
    // party's); with form setting 44 off the HSN and its rates come from the bill's item
    if (!this.state.edit && picked.length) {
      const b0 = picked[0]; const patch = { billNo: b0.number, billDate: this.dmy(b0.date) };
      if (b0.salesPersonId) patch.salesPersonId = String(b0.salesPersonId);
      const bk = this.book();
      if (this.isNote() && !this.rule(44, true) && bk && bk.taxFlag && b0.itemHsn) {
        patch.hsn = b0.itemHsn;
        const g = this.gstPer(b0.itemHsn, this.iso(this.state.f.date), '');
        if (g) Object.assign(patch, { cgstPct: String(g.c), sgstPct: String(g.s), igstPct: String(g.i), ...(this.n(g.code) ? { slab: g.code } : {}) });
        this.slabChanged(patch);
      } else this.setState({ f: { ...this.state.f, ...patch } });
    }
    this.focusId('jr-' + r.key + '-r');
  }
  baKey(e) {
    const ba = this.state.ba; if (!ba) return; const list = this.baRows();
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const r = this.state.rows[ba.i]; this.setState({ ba: null }); if (r) this.focusId('jr-' + r.key + '-b'); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.baOk(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const hi = Math.max(0, Math.min(Math.min(list.length, 400) - 1, ba.hi + (e.key === 'ArrowDown' ? 1 : -1))); this.setState({ ba: { ...ba, hi } }); return; }
    if ((e.key === 'Enter' && e.target.id === 'ba-q') || (e.key === ' ' && e.ctrlKey)) { e.preventDefault(); if (list[ba.hi]) this.baToggle(list[ba.hi]); return; }
    if (e.key === 'Enter') { e.preventDefault(); this.focusId('ba-q'); }
  }

  /* ------------------------------------------------------------------- T.D.S. Details (FrmTDSEntry) */
  openTds() {
    const a = this.ledger((this.state.rows[0] || {}).accountId);
    // old BtnTdsDetails_Click: the party's PAN first
    if (a && !String(a.pan || '').trim() && !String(a.gstin || '').trim()) { this.say('Please Enter Pan no For Party : ' + a.name); return; }
    const t = this.state.tds;
    this.setState({ td: { ...t, gross: this.state.f.beforeTax, date: t.date || this.state.f.date, msg: '' } });
    setTimeout(() => this.focusId(t.accountId ? 'td-s' : 'td-a'), 60);
  }
  tdsCalc(td) {
    // old TxtCess_KeyDown: G × T % + its Surcharge % + Cess % on both, to the rupee
    const g = this.n(td.gross), p = this.n(td.pct); if (!g || !p) return td;
    const base = g * p / 100; const sur = base * this.n(td.sur) / 100; const cess = (base + sur) * this.n(td.cess) / 100;
    return { ...td, amt: String(Math.round(base + sur + cess)) };
  }
  tdsOk() {
    const td = this.state.td; if (!td) return;
    if (this.n(td.amt) > 0 && !td.accountId) { this.setState({ td: { ...td, msg: 'Select the T.D.S. Account' } }); return; }
    this.setState({ tds: { accountId: td.accountId, sectionId: td.sectionId, pct: td.pct, sur: td.sur, cess: td.cess, amt: td.amt, gross: td.gross, date: td.date }, td: null, f: { ...this.state.f, tdsAmt: String(this.n(td.amt)) } });
    this.focusId('j-tds');
  }

  /* ------------------------------------------------------------------------- open / new / delete */
  async openDoc(id) {
    const api = this.api(); if (!api) return;
    try { const d = await api.get('/vouchers/' + this.K().slug + '/' + id); this.fill(d); this.navList().then(() => {}).catch(() => {}); }
    catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  fill(d) {
    const x = d.extra || {}; const s = (v) => (v === null || v === undefined ? '' : String(v)); const lk = this.state.lk || {};
    const narrOf = (code) => { const nr = (lk.narrationList || []).find((n) => String(n.code) === s(code)); return { narr: s(code), narrText: nr ? nr.name : s(code) }; };
    const allocs = (d.allocations || []).map((a) => ({ billId: a.billId, amount: r2(Number(a.amount)), number: a.number, date: a.date, net: a.net, type: a.type }));
    let rows;
    if (this.isNote()) {
      // a note: the party and the second account (old FillControl: two rows — the party on its side, the second account on the other)
      const l0 = (d.lines || []).find((l) => String(l.accountId) === s(d.partyId)) || (d.lines || [])[0] || {};
      const amt = Math.abs(Number(d.amount) || 0).toFixed(2);
      const n0 = narrOf(l0.remark1); const bill = s(l0.remark2) || allocs.map((a) => a.number).join(',');
      const r0 = { ...this.blankRow(), accountId: s(d.partyId), ...n0, billNo: bill, itemId: s(l0.itemId), allocs, debit: this.isDN() ? amt : '', credit: this.isDN() ? '' : amt };
      const r1 = { ...this.blankRow(), accountId: s(x.secondAccountId), ...n0, billNo: bill, debit: this.isDN() ? '' : amt, credit: this.isDN() ? amt : '' };
      rows = [r0, r1];
    } else {
      rows = (d.lines || []).map((l) => ({ ...this.blankRow(), accountId: s(l.accountId), debit: Number(l.debit) ? Number(l.debit).toFixed(2) : '', credit: Number(l.credit) ? Number(l.credit).toFixed(2) : '', billNo: s(l.remark2), ...narrOf(l.remark1), itemId: s(l.itemId) }));
      if (allocs.length) { const ix = rows.findIndex((r) => this.mainGroupOk(this.ledger(r.accountId))); if (ix >= 0) rows[ix].allocs = allocs; }
      if (!rows.length) rows = [this.blankRow()];
    }
    const f = { ...this.blank(this.dmy(d.date)), bookId: s(d.bookId), costCenterId: s(d.costCenterId), brokerId: s(d.brokerId), salesPersonId: s(d.salesPersonId), crDays: d.creditDays != null ? s(d.creditDays) : '0', remark: s(d.remark || d.narration).trim(),
      irn: s(d.irn || x.irn), ackNo: s(d.ackNo || x.ackNo), ackDt: s(x.ackDate || x.ackDt), partyVchNo: s(x.partyVchNo), partyVchDt: s(x.partyVchDate), crParty: s(x.crNoteParty), crPartyId: s(x.crNotePartyId),
      hsn: s(x.hsn), slab: s(x.taxSlab), beforeTax: s(x.beforeTax) || '0', billNo: s(x.billNo || d.refNo), billDate: s(x.billDate) || this.dmy(d.refDate),
      cgstPct: s(x.cgstPct) || '0', cgst: s(x.cgst) || '0', sgstPct: s(x.sgstPct) || '0', sgst: s(x.sgst) || '0', igstPct: s(x.igstPct) || '0', igst: s(x.igst) || '0', tcsPct: s(x.tcsPct) || '0', tcs: s(x.tcs) || '0', cessPct: s(x.cessPct) || '0', cess: s(x.cess) || '0', tdsAmt: s(x.tdsAmt) || '0' };
    const tds = { accountId: s(x.tdsAccountId), sectionId: s(x.tdsSectionId), pct: s(x.tdsPct), sur: s(x.tdsSurcharge), cess: s(x.tdsCess), amt: s(x.tdsAmt), gross: s(x.tdsGross || x.beforeTax), date: s(x.tdsDate) };
    const a0 = this.ledger(rows[0] && rows[0].accountId);
    this.setState({ edit: d, nextNo: d.number, rows, f, tds, cur: 0, ba: null, note: '', err: false, bookLocked: true, noEdit: false, bal: a0 ? Number(a0.balance) || 0 : null, dock: (d.settledBy || []).length ? 'a' : this.state.dock });
  }
  /** old ClearText + GetId: a blank entry in the same book; the date stays (Cancel: today) */
  newDoc(date) {
    const f0 = this.state.f;
    this.setState({ edit: null, rows: [this.blankRow()], tds: this.blankTds(), cur: 0, ba: null, ro: { bt: true, c: true, s: true, i: true }, noEdit: false, bal: null,
      f: { ...this.blank(date || f0.date), bookId: f0.bookId, costCenterId: f0.costCenterId } });
    this.number(f0.bookId ? Number(f0.bookId) : null);
  }
  async remove() {
    const api = this.api(); const d = this.state.edit; if (!api || !d) return;
    const x = d.extra || {};
    if (x.autoNote === 'Yes' || x.fromVoucherId) { this.say('You Can Not Delete Auto JV Details. Please Remove From Transaction => Journal Entries => Auto DebitNote (Interest) Menu'); return; }
    if (String(this.state.f.irn || '').trim()) { this.say('E-Invoice Generated, You Can Not Delete It.'); return; }
    if ((d.settledBy || []).some((s) => ['RECEIPT', 'PAYMENT', 'RECEIPT_RETURN', 'PAYMENT_RETURN'].includes(s.type))) { this.say(this.isDN() ? 'Please Remove Bank Adjustment Against Debit Note' : 'Please Remove Bank Adjustment Against Credit Note'); return; }
    if (!window.confirm('Are You Sure Want To Delete Voucher ?')) return;
    this.setState({ busy: true });
    try {
      await api.del('/vouchers/' + this.K().slug + '/' + d.id); api.invalidate(); this._nav = null;
      this.say('Voucher Deleted Successfully With No. :- ' + d.number);
      this.newDoc(); this.setState({ busy: false, bookLocked: true, note: 'Voucher Deleted Successfully With No. :- ' + d.number, err: false });
      this.focusId('j-dt');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  /* --------------------------------------------------------------------------------- save */
  /** the old Save (BtnSave_Click): its checks, in its order and with its messages; null stops */
  checks() {
    const st = this.state; const f = st.f; const api = this.api(); const lk = st.lk || {}; const K = this.K(); const bk = this.book(); const note = this.isNote();
    const date = this.iso(f.date);
    if (!date) { this.focusId('j-dt'); return this.fail('Please Enter date'); }
    const admin = !!(api && api.session && api.session.user && api.session.user.role === 'ADMIN');
    if (this.rule(344) && !admin && date > (this.iso(this.today()) || date)) { this.focusId('j-dt'); this.say('Future Date Entry Not Allow'); return null; }
    const gstAmt = this.n(f.cgst) + this.n(f.sgst) + this.n(f.igst) + this.n(f.cess);
    if (bk && !bk.taxFlag && gstAmt > 0) { this.say('Gst Is Not Applicable On This Book'); return null; }
    if (note && bk && bk.taxFlag && st.rows[0] && st.rows[0].accountId) {
      if (this.sameState()) { if (this.n(f.igst) > 0 || this.n(f.igstPct) > 0) { this.say('Can Not Add IGST For Same State Party.'); return null; } }
      else if (this.n(f.cgst) + this.n(f.sgst) > 0 || this.n(f.cgstPct) + this.n(f.sgstPct) > 0) { this.say('Can Not Add CGST/SGST For Same State Party.'); return null; }
    }
    if (bk && bk.remarkReq && String(f.remark || '').trim().length <= 1) { this.focusId('j-rmk'); this.say('Please Add Remark.'); return null; }
    const d = st.edit; const x = (d && d.extra) || {};
    if (d && (x.autoNote === 'Yes' || x.fromVoucherId)) { this.say('You Can Not Edit Auto JV Details.'); return null; }
    if (note && !f.brokerId) { this.focusId('j-brk'); this.say('Please Select Broker.'); return null; }
    if (bk && K.auto.includes(Number(bk.legacyType))) { this.say('You Can Not Edit Auto JV Details.'); return null; }
    if (note && String(f.hsn || '').trim() && !(lk.taxSlabs || []).some((s) => String(s.name).trim() === String(f.hsn).trim())) { this.say('This Hsn Is Not Available In Tax Slab Master'); this.focusId('j-hsn'); return null; }
    const fy = api && api.fy;
    if (fy && fy.startDate && fy.endDate && (date < fy.startDate.slice(0, 10) || date > fy.endDate.slice(0, 10))) { this.focusId('j-dt'); this.say('Please Enter Date Between ' + this.dmy(fy.startDate) + 'TO' + this.dmy(fy.endDate)); return null; }
    const rows = st.rows.filter((r) => r.accountId || this.n(r.debit) || this.n(r.credit));
    const t = this.totals(rows);
    if (!f.bookId) { this.focusId('j-book'); this.say('Please Select Book'); return null; }
    if (!(t.db !== 0 && t.cr !== 0 && t.db === t.cr)) { this.say('Debit And Credit Amount Not Match'); return null; }
    for (const r of rows) {
      if (!r.accountId) { this.focusId('jr-' + r.key + '-a'); this.say('Please Select Account Name First...'); return null; }
      const a = this.ledger(r.accountId);
      if (a && a.status === 'BLOCKED' && this.rule(214)) { this.say('This Party is Block.\nPlease Un-Block this party for transaction.'); return null; }
      if (this.bookSet('ItemInJV') && !r.itemId) { this.focusId('jr-' + r.key + '-i'); this.say('Please Select Item First...'); return null; }
    }
    if (note && rows.length !== 2) { this.say('Debit And Credit Amount Not Match'); return null; }
    if (note && this.bookSet('AdjustmentEntryCompulsoryReq') && !rows.some((r) => r.allocs && r.allocs.length)) { this.say('Please Select Bill To Adjust ' + (this.isDN() ? 'Debit Note' : 'Credit Note')); return null; }
    return rows;
  }
  bodyOf(rows, withTds) {
    const st = this.state; const f = st.f; const K = this.K(); const tds = st.tds; const id = (v) => (v ? Number(v) : null);
    const keep = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v ?? '').trim()]));
    const allocs = rows.flatMap((r) => (r.allocs || []).map((a) => ({ billId: a.billId, amount: a.amount })));
    const base = { format: 'journal', bookId: id(f.bookId), ...(f.costCenterId ? { costCenterId: id(f.costCenterId) } : {}), date: this.iso(f.date), brokerId: id(f.brokerId), salesPersonId: id(f.salesPersonId),
      creditDays: this.n(f.crDays) || null, refNo: f.billNo || null, refDate: this.iso(f.billDate), narration: f.remark || null, remark: f.remark || null, allocations: allocs };
    const taxes = { hsn: f.hsn, taxSlab: f.slab, beforeTax: f.beforeTax, cgstPct: f.cgstPct, cgst: f.cgst, sgstPct: f.sgstPct, sgst: f.sgst, igstPct: f.igstPct, igst: f.igst, tcsPct: f.tcsPct, tcs: f.tcs, cessPct: f.cessPct, cess: f.cess,
      billNo: f.billNo, billDate: f.billDate, partyVchNo: f.partyVchNo, partyVchDate: f.partyVchDt, irn: f.irn, ackNo: f.ackNo, ackDate: f.ackDt, crNoteParty: f.crParty, crNotePartyId: f.crPartyId,
      ...(withTds && this.n(f.tdsAmt) > 0 ? { tdsAmt: f.tdsAmt, tdsAccountId: tds.accountId, tdsSectionId: tds.sectionId, tdsPct: tds.pct, tdsSurcharge: tds.sur, tdsCess: tds.cess, tdsGross: tds.gross, tdsDate: tds.date } : { tdsAmt: '', tdsAccountId: '' }) };
    if (this.isNote()) {
      const r0 = rows[0], r1 = rows[1]; const a0 = this.ledger(r0.accountId); const a1 = this.ledger(r1.accountId);
      const total = this.sameState() ? this.n(f.cgstPct) + this.n(f.sgstPct) : this.n(f.igstPct);
      return { ...base, partyId: Number(r0.accountId), amount: this.isDN() ? this.n(r0.debit) : this.n(r0.credit), irn: f.irn || null, ackNo: f.ackNo || null,
        lines: [{ accountId: Number(r0.accountId), itemId: id(r0.itemId), remark1: r0.narr || null, remark2: r0.billNo || null, debit: 0, credit: 0 }],
        extra: keep({ ...taxes, noteEntry: '1', secondAccountId: r1.accountId, secondAccount: a1 ? a1.name : '', gstPct: total ? String(total) : '', gstTranType: a0 && a0.gstin ? 'CDNR' : 'CDNUR', partyDc: this.isDN() ? 'Dr' : 'Cr' }) };
    }
    void K;
    return { ...base, amount: this.totals(rows).db,
      lines: rows.map((r) => ({ accountId: Number(r.accountId), itemId: id(r.itemId), debit: this.n(r.debit), credit: this.n(r.credit), remark1: r.narr || null, remark2: r.billNo || null })),
      extra: keep(taxes) };
  }
  async save() {
    const api = this.api(); if (!api) { this.setState({ note: 'Saved (design preview)' }); return; }
    if (this.state.busy) return;
    const rows = this.checks(); if (!rows) return;
    const K = this.K(); const d = this.state.edit; const f = this.state.f;
    // old: with T.D.S. on the book and a TDS amount, "Are You Sure Want To Save TDS Entry ?" (its party's PAN first)
    let withTds = this.n(f.tdsAmt) > 0;
    if (withTds) {
      const bk = this.book();
      if (bk && bk.isTds) {
        withTds = window.confirm('Are You Sure Want To ' + (d ? 'Edit' : 'Save') + ' TDS Entry ?');
        const a = this.ledger(rows[0].accountId);
        if (withTds && a && !String(a.pan || '').trim() && !String(a.gstin || '').trim()) { this.say('Please Enter Pan no For Party : ' + a.name); return; }
        if (withTds && !this.state.tds.accountId) { this.say('Select the T.D.S. Account in T.D.S. Details'); return; }
      }
    }
    this.setState({ busy: true, note: 'Saveing Data.....', err: false });
    try {
      const body = this.bodyOf(rows, withTds);
      const out = d ? await api.put('/vouchers/' + K.slug + '/' + d.id, body) : await api.post('/vouchers/' + K.slug, body);
      api.invalidate(); this._nav = null;
      this.setState({ busy: false });
      this.say('Voucher Save Successfully With No. :- ' + out.number);
      if (window.confirm('Do You Want To Print Voucher?')) { try { window.open('/print/' + K.slug + '/' + out.id, '_blank'); } catch (e) {} }
      // old: ClearText, GetId, the Show Vouchers list again, FocusedAfterSave (Date)
      this.newDoc(); this.setState({ note: 'Voucher Save Successfully With No. :- ' + out.number, err: false, bookLocked: true });
      if (this.state.show) setTimeout(() => this.loadShow(), 0);
      this.focusId(this.book() && this.book().focusOn === 'COSTCENTER' ? 'j-cc' : 'j-dt');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  /* ---------------------------------------------------- |< < > >|, voucher no, Show Vouchers */
  async navList() {
    const api = this.api(); const bookId = String(this.state.f.bookId || ''); if (!api) return [];
    if (this._nav && this._nav.bookId === bookId && Date.now() - this._nav.t < 60000) return this._nav.list;
    const r = await api.get('/vouchers/' + this.K().slug, { view: 'nav', bookId: bookId || undefined, pageSize: 100000 });
    const list = (r.data || []).map((x) => ({ id: x.id, number: x.number, date: String(x.date).slice(0, 10) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.number).localeCompare(String(b.number), 'en', { numeric: true }) || a.id - b.id));
    this._nav = { bookId, t: Date.now(), list }; return list;
  }
  async navGo(to) {
    const api = this.api(); if (!api) return;
    try {
      const list = await this.navList(); if (!list.length) return;
      const d = this.state.edit; const cur = d ? list.findIndex((x) => x.id === d.id) : -1;
      const i = to === 'first' ? 0 : to === 'last' ? list.length - 1 : to === 'prev' ? (cur < 0 ? list.length - 1 : cur - 1) : cur < 0 ? -1 : cur + 1;
      if (i < 0 || i >= list.length) return;
      this.openDoc(list[i].id);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async findVoucher(no) {
    const api = this.api(); const q = String(no || '').trim(); if (!api || !q) return false;
    try {
      const list = await this.navList();
      const hit = list.find((x) => String(x.number).toUpperCase() === q.toUpperCase()) || list.find((x) => String(x.number).replace(/^\D+/, '').split('/')[0] === q);
      if (!hit) { this.fail('Voucher No Not Found.'); return false; }
      this.setState({ svq: '' }); await this.openDoc(hit.id); return true;
    } catch (e) { this.setState({ note: api.message(e), err: true }); return false; }
  }
  async loadShow() {
    const api = this.api(); if (!api) return;
    const sv = this.state.sv || { from: this.state.f.date || this.today(), to: this.state.f.date || this.today() };
    this.setState({ sv: { ...sv, rows: null } });
    try {
      const r = await api.get('/vouchers/' + this.K().slug, { bookId: this.state.f.bookId || undefined, from: this.iso(sv.from), to: this.iso(sv.to), pageSize: 1000 });
      this.setState({ sv: { ...sv, rows: r.data || [] } });
    } catch (e) { this.setState({ sv: { ...sv, rows: [] }, note: api.message(e), err: true }); }
  }

  /** F2 save, Esc Esc close, Alt+S / D / C save / delete / cancel, Alt+H Show Record, Ctrl+L ledger, Ctrl+Home / PgUp / PgDn / End */
  globalKey(e) {
    if (this.state.ba) { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) this.baKey(e); return; }
    if (this.state.hs) { if (e.key === 'Escape') { e.preventDefault(); this.setState({ hs: null }); this.focusId('j-hsn'); } return; }
    if (this.state.td) { if (e.key === 'Escape' && !document.querySelector('.lkp')) { e.preventDefault(); this.setState({ td: null }); } return; }
    if (e.key === 'F2') { e.preventDefault(); this.save(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (document.querySelector('.lkp')) return;
      if (this.state.menu) { this.setState({ menu: false }); return; }
      e.preventDefault(); this.escN = (this.escN || 0) + 1; if (this.escN >= 2) { this.escN = 0; this.go(this.regPage()); } return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = String(e.key || '').toLowerCase();
      if (k === 'h') { e.preventDefault(); this.go(this.regPage()); return; }
      if (k === 's') { e.preventDefault(); this.save(); return; }
      if (k === 'd') { e.preventDefault(); this.remove(); return; }
      if (k === 'c') { e.preventDefault(); this.cancel(); return; }
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const to = { Home: 'first', PageUp: 'prev', PageDown: 'next', End: 'last' }[e.key]; if (to) { e.preventDefault(); this.navGo(to); return; }
      const k = String(e.key || '').toLowerCase();
      if (k === 's') { e.preventDefault(); this.save(); return; }
      // old Ctrl+L: the ledger of the account in focus
      if (k === 'l') { const r = this.state.rows[this.state.cur]; if (r && r.accountId) { e.preventDefault(); try { window.localStorage.setItem('yf-ledger', JSON.stringify({ id: Number(r.accountId) })); } catch (err) {} this.go('Ledger' + this.sfx() + '.dc.html'); } }
    }
  }
  cancel() { this.newDoc(this.today()); this.setState({ bookLocked: false, note: '', err: false }); this.focusId('j-no'); }
  regPage() { return this.K().list + this.sfx() + '.dc.html'; }

  /* ------------------------------------------------------------------- lists (built once per lookups) */
  lkx(lk) {
    const c = this._lkx; if (c && c.lk === lk) return c.v;
    const api = this.api();
    const persons = (arr) => (arr || []).map((p) => ({ id: String(p.id), name: p.name, code: p.code || '', phone: p.phone || p.mobile || '', city: p.city || '' }));
    const v = {
      // old CreateParty: every Party / BOOK account (no transporters, no deleted ones)
      accounts: (lk.ledgers || []).filter((a) => !a.partyType || ['party', 'book'].includes(String(a.partyType).toLowerCase())),
      accCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      brokers: persons(lk.brokers), salesPersons: persons(lk.salesPersons),
      personCols: [{ k: 'name', l: 'Name', w: 240 }, { k: 'code', l: 'Code', w: 96 }, { k: 'phone', l: 'Phone', w: 130 }, { k: 'city', l: 'City', w: 120 }],
      narrations: (lk.narrationList || []).map((x) => ({ id: String(x.code), name: x.name, code: x.code })),
      narrCols: [{ k: 'name', l: 'Narration', w: 360 }, { k: 'code', l: 'Code', w: 80 }],
      items: (lk.items || []).map((i) => ({ ...i, id: String(i.id) })), itemCols: [{ k: 'name', l: 'Item', w: 240 }, { k: 'code', l: 'Code', w: 110 }, { k: 'hsn', l: 'HSN', w: 100 }],
      tdsAccounts: (lk.ledgers || []).filter((a) => String(a.invType || '').toUpperCase() === 'TDS'),
      tdsSections: (lk.tdsSections || []).map((x) => ({ v: String(x.id), l: x.name, rate: x.rate })),
      slabs: (lk.taxSlabs || []).slice().sort((a, b) => (Number(a.code) || 0) - (Number(b.code) || 0))
    };
    this._lkx = { lk, v }; return v;
  }

  renderVals() {
    const v = this.renderVals0();
    const st = this.state || {};
    v.bootCls = typeof window !== 'undefined' && window.YF_API && window.YF_API.session && !st.lk && !st.err ? 'booting' : '';
    return v;
  }
  renderVals0() {
    const st = this.state; const K = this.K(); const theme = this.props.theme ?? 'dark'; const sfx = this.sfx(); const note = this.isNote();
    const lk = st.lk || {}; const f = st.f; const lkx = this.lkx(lk); const bk = this.book(); const d = st.edit;
    const set = {};
    ['costCenterId', 'crDays', 'remark', 'irn', 'ackNo', 'partyVchNo', 'hsn', 'beforeTax', 'billNo', 'cgstPct', 'cgst', 'sgstPct', 'sgst', 'igstPct', 'igst', 'tcs', 'cessPct', 'cess', 'tdsAmt'].forEach((k) => { set[k] = (e) => this.setState({ f: { ...this.state.f, [k]: e.target.value } }); });
    set.ackDtV = (v) => this.setState({ f: { ...this.state.f, ackDt: v } }); set.partyVchDtV = (v) => this.setState({ f: { ...this.state.f, partyVchDt: v } }); set.billDateV = (v) => this.setState({ f: { ...this.state.f, billDate: v } });
    const t = this.totals();
    const grid = st.rows.map((r, i) => {
      const id = (s) => 'jr-' + r.key + '-' + s;
      return { n: i + 1, cls: i === st.cur ? 'on' : '', focus: () => { if (this.state.cur !== i) { const a = this.ledger(r.accountId); this.setState({ cur: i, bal: a ? Number(a.balance) || 0 : this.state.bal }); } },
        idA: id('a'), idD: id('d'), idC: id('c'), idI: id('i'), idB: id('b'), idR: id('r'), idT: id('t'),
        accountId: r.accountId, pickAcc: (x) => this.pickAcc(i, x),
        debit: r.debit, credit: r.credit, setDr: (e) => this.setAmt(i, 'debit', e.target.value), setCr: (e) => this.setAmt(i, 'credit', e.target.value), blurDr: () => this.amtBlur(i, 'debit'), blurCr: () => this.amtBlur(i, 'credit'),
        itemId: r.itemId, pickItem: (x) => this.setRow(i, { itemId: x ? String(x.id) : '' }),
        billNo: r.billNo, billKey: (e) => this.billKey(i, e), openAdj: () => { const can = r.accountId && (this.n(r.debit) || this.n(r.credit)) && !(note && i === 1) && this.mainGroupOk(this.ledger(r.accountId)); if (can) this.openAdj(i); },
        narr: r.narr, narrText: r.narrText, pickNarr: (x) => this.setRow(i, { narr: x ? String(x.id) : '', narrText: x ? x.name : '' }), newNarr: (txt) => this.newNarr(i, txt),
        del: () => this.delRow(i) };
    });
    const slabOpts = lkx.slabs.map((s) => ({ v: String(s.code), l: s.name }));
    // Bill Adjustment
    let ba = { open: false };
    if (st.ba) {
      const B = st.ba; const tt = B.bills ? this.baTotals() : { amt: 0, tot: 0, rem: 0 }; const list = this.baRows(); const today = new Date((this.iso(f.date) || '') + 'T00:00:00').getTime();
      const selected = (B.bills || []).filter((b) => this.n(B.sel[b.id]) > 0); const prow = st.rows[B.i] || {}; const pp = this.ledger(prow.accountId);
      ba = { open: true, sub: (pp ? pp.name : '') + ' · Amount ' + this.inr(tt.amt, 2), q: B.q, onQ: (e) => this.setState({ ba: { ...this.state.ba, q: e.target.value, hi: 0 } }), key: (e) => this.baKey(e),
        rem: this.inr(tt.rem, 2), tot: this.inr(tt.tot, 2), selN: String(selected.length), selAmt: this.inr(selected.reduce((a, b) => a + (Number(b.net) || 0), 0), 2),
        cols: [{ l: '..', a: '' }].concat(BA_COLS.map((c) => ({ l: c[1], a: c[2] || '' }))),
        has: !!B.bills && list.length > 0, none: !B.bills || !list.length, msg: !B.bills ? 'Loading pending bills…' : B.q ? 'No bill matches "' + B.q + '"' : 'No pending bills',
        more: list.length > 400 ? 'Showing 400 of ' + list.length.toLocaleString('en-IN') + ' bills — type in the search box to find others' : '',
        rows: list.slice(0, 400).map((b, j) => {
          const on = this.n(B.sel[b.id]) > 0; const adj = B.sel[b.id]; const ramt = this.n(adj);
          const paid = b.net - b.pending + (on ? ramt : 0); const rem = r2(b.net - paid);
          const dd = today ? Math.max(0, Math.round((today - new Date(String(b.date).slice(0, 10) + 'T00:00:00').getTime()) / 864e5) - (Number(b.creditDays) || 0)) : 0;
          const ip = B.ip[b.id] !== undefined ? this.n(B.ip[b.id]) : 18; const al = on ? r2(b.pending - ramt) : 0;
          const pdi = on ? ramt * ip * 0.01 / 365 : 0; const bi = on ? pdi * dd : 0; const wg = on ? (100 + (Number(b.gstPer) || 0)) / 100 * bi : 0; const cdp = this.n(B.dp[b.id]);
          const val = { no: b.number, dt: this.dmy(b.date), net: this.inr(b.net, 2), paid: this.inr(paid, 2), rem: this.inr(rem, 2), qty: b.qty ? this.inr(b.qty, 3) : '', taxable: this.inr(b.taxable || 0, 2), sgst: this.inr(b.sgst || 0, 2), cgst: this.inr(b.cgst || 0, 2), igst: this.inr(b.igst || 0, 2),
            brk: b.brokerName || '', diff: this.inr(wg - al, 2), book: b.bookName || '', cdr: this.inr(b.net * cdp / 100, 2), tdisc: b.disc ? this.inr(b.disc, 2) : '', tfr: b.freight ? this.inr(b.freight, 2) : '', cp: b.collectionPersonName || '', avg: b.avgRate ? this.inr(b.avgRate, 2) : '',
            al: al ? this.inr(al, 2) : '', cr: String(b.creditDays || 0), dd: String(dd), pdi: this.inr(pdi, 2), bi: this.inr(bi, 2), gst: String(b.gstPer || 0), wg: this.inr(wg, 2) };
          const setMap = (key, v) => { const m = { ...this.state.ba[key] }; if (v === '' || v === undefined) delete m[b.id]; else m[b.id] = v; this.setState({ ba: { ...this.state.ba, [key]: m } }); };
          const toList = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.focusId('ba-q'); } else this.baKey(e); };
          const ED = {
            adj: { id: 'ba-a-' + b.id, ic: 'cin r', al: 'Adj Amount', v: adj ?? '', key: toList,
              on: (e) => { const v = e.target.value; const ba0 = this.state.ba; const sel = { ...ba0.sel }; if (this.n(v) > 0) sel[b.id] = v; else delete sel[b.id];
                const tot = Object.values(sel).reduce((a, x) => a + this.n(x), 0); if (tot > tt.amt + 0.005) { delete sel[b.id]; this.setState({ ba: { ...ba0, sel }, note: 'Adjusted amount is more than the amount of the row.', err: true }); return; } this.setState({ ba: { ...ba0, sel } }); } },
            intp: { id: 'ba-i-' + b.id, ic: 'cin r w5', al: 'Int (%)', v: B.ip[b.id] ?? '18', on: (e) => setMap('ip', e.target.value), key: toList },
            cdp: { id: 'ba-d-' + b.id, ic: 'cin r w5', al: 'Cal Dis(%)', v: B.dp[b.id] ?? '', on: (e) => setMap('dp', e.target.value), key: toList }
          };
          return { no: b.number, on, cls: [b.locked ? 'lk' : '', on ? 'tk' : '', j === B.hi ? 'cur' : ''].join(' ').trim(), pick: () => this.setState({ ba: { ...this.state.ba, hi: j } }), tog: () => this.baToggle(b),
            cells: BA_COLS.map((c) => (ED[c[0]] ? { ed: true, ro: false, ...ED[c[0]], stop: (e) => e.stopPropagation() } : { ed: false, ro: true, v: val[c[0]] ?? '', a: c[2] || '' })) };
        }),
        foot: [{ v: '' }].concat(BA_COLS.map((c) => ({ a: c[2] || '', v: c[0] === 'net' ? this.inr(list.reduce((a, b) => a + (Number(b.net) || 0), 0), 2) : c[0] === 'rem' ? this.inr(list.reduce((a, b) => a + (Number(b.pending) || 0), 0), 2) : c[0] === 'adj' ? this.inr(tt.tot, 2) : c[0] === 'no' ? list.length + ' bills' : '' }))),
        ok: () => this.baOk(), close: () => this.setState({ ba: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ ba: null }); } };
    }
    // Hsn Wise Tax Slab (old FrmItemSelection 'HsnWiseTax': TaxMst Tax_Type 1 with its dated rates)
    let hs = { open: false };
    if (st.hs) {
      const H = st.hs; const q = String(H.q || '').trim().toLowerCase();
      const rows = lkx.slabs.filter((s) => s.hsnWise).flatMap((s) => (s.rates && s.rates.length ? s.rates : [{}]).map((r) => ({ s, r }))).filter(({ s }) => !q || [s.name, s.desc].join(' ').toLowerCase().includes(q));
      const hi = Math.min(H.hi || 0, Math.max(0, rows.length - 1));
      hs = { open: true, q: H.q, has: rows.length > 0, none: !rows.length,
        onQ: (e) => this.setState({ hs: { ...this.state.hs, q: e.target.value, hi: 0 } }),
        key: (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.setState({ hs: { ...this.state.hs, hi: Math.max(0, Math.min(rows.length - 1, hi + (e.key === 'ArrowDown' ? 1 : -1))) } }); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (rows[hi]) this.useHsn(rows[hi].s); } },
        rows: rows.slice(0, 300).map(({ s, r }, j) => ({ cls: j === hi ? 'cur' : '', name: s.name, dt: this.dmy(r.date), desc: s.desc, c: String(r.cgst ?? ''), s: String(r.sgst ?? ''), i: String(r.igst ?? ''), pick: () => this.setState({ hs: { ...this.state.hs, hi: j } }), use: () => this.useHsn(s) })),
        close: () => { this.setState({ hs: null }); this.focusId('j-hsn'); }, backdrop: (e) => { if (e.target === e.currentTarget) { this.setState({ hs: null }); this.focusId('j-hsn'); } } };
    }
    // T.D.S. Details
    let td = { open: false };
    if (st.td) {
      const T = st.td; const upd = (patch, calc) => this.setState({ td: calc ? this.tdsCalc({ ...this.state.td, ...patch }) : { ...this.state.td, ...patch } });
      td = { open: true, gross: T.gross, accountId: T.accountId, sectionId: T.sectionId, pct: T.pct, sur: T.sur, cess: T.cess, amt: T.amt, date: T.date, msg: T.msg || '',
        setGross: (e) => upd({ gross: e.target.value }), pickAcc: (x) => upd({ accountId: x ? String(x.id) : '' }),
        // old LookUpEditTdsSection_EditValueChanged: the section's T.D.S. %, surcharge and cess
        setSection: (e) => { const v = e.target.value; const s = lkx.tdsSections.find((x) => x.v === v); upd({ sectionId: v, ...(s ? { pct: String(s.rate || 0), sur: '0', cess: '0' } : {}) }); },
        setPct: (e) => upd({ pct: e.target.value }), setSur: (e) => upd({ sur: e.target.value }), setCess: (e) => upd({ cess: e.target.value }), setAmt: (e) => upd({ amt: e.target.value }), setDate: (v) => upd({ date: v }),
        cessKey: (e) => { if (e.key === 'Enter') upd({}, true); },
        ok: () => this.tdsOk(), close: () => this.setState({ td: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ td: null }); } };
    }
    // Show Vouchers (old GridControlShowBills: Voucher No · Date · Account Name · Expense Name · Bill No · Debit · Credit · Remark · Book Name · Is E-Invoice Cancle? · Collection Person)
    const SV = st.sv || { from: f.date, to: f.date, rows: null };
    const svRows = (SV.rows || []).map((x) => { const e = x.extra || {}; const amt = Math.abs(Number(x.amount || x.netAmount) || 0); const dn = (e.partyDc || (this.isDN() ? 'Dr' : 'Cr')) === 'Dr';
      return { no: x.number, dt: this.dmy(x.date), party: x.partyName || '', exp: e.secondAccount || '', bill: e.billNo || x.refNo || '', dr: note && dn ? this.inr(amt, 2) : !note ? this.inr(amt, 2) : '', cr: note && !dn ? this.inr(amt, 2) : !note ? this.inr(amt, 2) : '',
        rmk: x.remark || x.narration || '', book: x.bookName || '', canc: x.status === 'CANCELLED' ? 'Yes' : '', coll: x.collectionPersonName || '', cls: d && d.id === x.id ? 'cur' : '', open: () => this.openDoc(x.id) }; });
    // Adjustment Details / History (old GridControlAdjustmentDetails, TxtRecievedAmtDetails)
    const sb = (d && d.settledBy) || [];
    const adRows = sb.map((x) => ({ code: String(x.voucherId), t: FT[x.type] || x.type || '', no: d.number, dt: this.dmy(d.date), rdt: this.dmy(x.date), ref: x.number, acc: (this.ledger(d.partyId) || {}).name || '', amt: this.inr(Math.abs(Number(x.amount)), 2), net: this.inr(Math.abs(Number(d.amount) || 0), 2), chq: x.instrumentNo || '', adj: '', ec: '' }));
    const hist = sb.length ? sb.map((x) => (FT[x.type] || x.type) + ' ' + x.number + ' (' + this.dmy(x.date) + ') : ' + this.inr(Math.abs(Number(x.amount)), 2)).join('\n') + '\nTotal Adjusted : ' + this.inr(sb.reduce((a, x) => a + Math.abs(Number(x.amount)), 0), 2) : '';
    const cc = (lk.costCenters || []);
    const ud = d ? d.updatedAt || d.createdAt : null;
    const showTds = note && !!(bk && bk.isTds);
    const rowsN = st.rows.filter((r) => r.accountId).length;
    const lastT = st.rows.length ? 'jr-' + st.rows[st.rows.length - 1].key + '-t' : '';
    return {
      theme, side: K.side, title: K.title, regHref: this.regPage(), regL: K.reg, tagL: d ? 'Edit' : 'New', tagC: d ? 'tag t-blue' : 'tag',
      menuOpen: !!st.menu, menuT: () => this.setState({ menu: !this.state.menu }), hrefParty: 'AccountMaster' + sfx + '.dc.html', hrefNarr: 'MasterForm' + sfx + '.dc.html#narrations',
      nav: { first: () => this.navGo('first'), prev: () => this.navGo('prev'), next: () => this.navGo('next'), last: () => this.navGo('last') },
      svq: st.svq, setSvq: (e) => this.setState({ svq: e.target.value }), svKey: (e) => { if (e.key === 'Enter') { e.preventDefault(); this.findVoucher(e.target.value); } },
      print: () => { if (d) try { window.open('/print/' + K.slug + '/' + d.id, '_blank'); } catch (e) {} }, noPrint: !d,
      udt: d && ud ? ((d.updatedByName || d.createdByName) ? '[ ' + (d.updatedByName || d.createdByName) + ' ] ' : '') + this.dmy(String(ud).slice(0, 10)) + ' ' + String(ud).slice(11, 16) : '-',
      showOpen: !!st.show, showT: () => { const on = !this.state.show; this.setState({ show: on }); if (on) setTimeout(() => this.loadShow(), 0); },
      lkx, f, set, isNote: note, showCc: false, ccOpts: cc.map((c) => ({ v: String(c.id), l: c.name })), r1Cls: 'orow r1',
      bookOpts: this.books(lk).map((b) => ({ v: String(b.id), l: b.name })), bookLocked: !!st.bookLocked,
      setBook: (e) => { const v = e.target.value; this.setState({ f: { ...this.state.f, bookId: v }, sv: null }); this._nav = null; if (!this.state.edit) this.number(v ? Number(v) : null); if (this.state.show) setTimeout(() => this.loadShow(), 0); },
      // old LookUpEditBookName_Leave: once chosen the book is read-only until Cancel
      bookBlur: () => { if (this.state.f.bookId) this.setState({ bookLocked: true }); },
      docNo: st.noEdit ? st.noTyped || '' : st.nextNo || '', noRo: !st.noEdit,
      setNo: (e) => this.setState({ noTyped: e.target.value }),
      // old TxtVouch_KeyDown: F3 lets a voucher no be typed; Enter opens it, then the date
      noKey: (e) => {
        if (e.key === 'F3' && !this.state.edit) { e.preventDefault(); this.setState({ noEdit: true, noTyped: '' }); return; }
        if (e.key === 'Enter' && this.state.noEdit) { e.preventDefault(); const no = this.state.noTyped; this.setState({ noEdit: false }); if (String(no || '').trim()) this.findVoucher(no).then(() => this.focusId('j-dt')); else this.focusId('j-dt'); }
      },
      setDate: (v) => { const fy = this.api() && this.api().fy; const iso = this.iso(v);
        if (iso && fy && fy.startDate && fy.endDate && (iso < fy.startDate.slice(0, 10) || iso > fy.endDate.slice(0, 10))) { this.say('Please Enter Date Between ' + this.dmy(fy.startDate) + 'TO' + this.dmy(fy.endDate)); this.setState({ f: { ...this.state.f, date: this.today() } }); this.focusId('j-dt'); return; }
        this.setState({ f: { ...this.state.f, date: v } }, () => this.dateGst()); },
      // old DateEditEntry_KeyDown: + / − a day, T today
      dateKey: (e) => {
        const k = e.key; if (k !== '+' && k !== '-' && k !== 't' && k !== 'T') return;
        const cur = this.iso(this.state.f.date); e.preventDefault(); e.stopPropagation();
        let dt = cur ? new Date(cur + 'T00:00:00') : new Date();
        if (k === '+') dt.setDate(dt.getDate() + 1); else if (k === '-') dt.setDate(dt.getDate() - 1); else dt = new Date();
        const z = (x) => String(x).padStart(2, '0'); this.setState({ f: { ...this.state.f, date: z(dt.getDate()) + '-' + z(dt.getMonth() + 1) + '-' + dt.getFullYear() } }, () => this.dateGst());
      },
      pickBroker: (x) => this.setState({ f: { ...this.state.f, brokerId: x ? String(x.id) : '' } }), pickSp: (x) => this.setState({ f: { ...this.state.f, salesPersonId: x ? String(x.id) : '' } }),
      balL: st.bal == null ? '0.00' : this.inr(Math.abs(st.bal), 2) + (st.bal > 0 ? ' DB' : ' CR'),
      grid, gridRo: false, showItem: this.bookSet('ItemInJV'), noop: () => {},
      footN: rowsN + ' row' + (rowsN === 1 ? '' : 's'), dbTot: this.inr(t.db, 2), crTot: this.inr(t.cr, 2),
      words: t.db > 0 ? inWords(t.db) : '-',
      lr1Cls: note ? 'lr1' : 'lr1 jv',
      // old TxtRmk_KeyDown: Enter on an empty last line leaves the remark (IRN No when shown, else Save); otherwise a new line
      rmkKey: (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.altKey) return;
        const v = String(e.target.value || '');
        if (v === '' || /\n\s*$/.test(v)) { e.preventDefault(); const nv = v.replace(/\s+$/, ''); if (nv !== v) this.setState({ f: { ...this.state.f, remark: nv } }); if (note) this.focusId('j-irn'); else { const b = document.querySelector('[data-save="1"]'); if (b) b.focus(); } }
      },
      showCrParty: note && this.bookSet('OnBehalfPaymentAutoCrNote'), pickCrParty: (x) => this.setState({ f: { ...this.state.f, crPartyId: x ? String(x.id) : '', crParty: x ? x.name : '' } }),
      // old TxtHsnCode_KeyDown: Enter opens Hsn Wise Tax Slab (books with GST)
      hsnKey: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (bk && bk.taxFlag) { this.setState({ hs: { q: this.state.f.hsn || '', hi: 0 } }); setTimeout(() => this.focusId('hs-q'), 60); } else this.focusId(this.showSlab() ? 'j-slab' : 'j-bno'); } },
      showSlab: this.showSlab(), showSlabGap: note && !this.showSlab(), slabOpts, setSlab: (e) => this.slabChanged({ slab: e.target.value }),
      setTcsPct: (e) => this.setState({ f: { ...this.state.f, tcsPct: e.target.value } }, () => this.calcGst()),
      roBt: st.ro.bt, roC: st.ro.c, roS: st.ro.s, roI: st.ro.i,
      // old Txt…_KeyDown: F3 lets the Before Tax / CGST / SGST / IGST amount be typed
      f3: { bt: (e) => { if (e.key === 'F3') { e.preventDefault(); this.setState({ ro: { ...this.state.ro, bt: false } }); } }, c: (e) => { if (e.key === 'F3') { e.preventDefault(); this.setState({ ro: { ...this.state.ro, c: false } }); } },
        s: (e) => { if (e.key === 'F3') { e.preventDefault(); this.setState({ ro: { ...this.state.ro, s: false } }); } }, i: (e) => { if (e.key === 'F3') { e.preventDefault(); this.setState({ ro: { ...this.state.ro, i: false } }); } } },
      showTds, openTds: () => this.openTds(),
      dk: { a: st.dock === 'a' ? 'on' : '', h: st.dock === 'h' ? 'on' : '' }, dockA: () => this.setState({ dock: this.state.dock === 'a' ? '' : 'a' }), dockH: () => this.setState({ dock: this.state.dock === 'h' ? '' : 'h' }),
      dockOpenA: st.dock === 'a', dockOpenH: st.dock === 'h', ad: { has: adRows.length > 0, none: !adRows.length, rows: adRows }, hist: hist || '-',
      sv: { from: SV.from, to: SV.to, setFrom: (v) => { this.setState({ sv: { ...(this.state.sv || {}), from: v, to: (this.state.sv || {}).to || v } }); setTimeout(() => this.loadShow(), 0); }, setTo: (v) => { this.setState({ sv: { ...(this.state.sv || {}), to: v, from: (this.state.sv || {}).from || v } }); setTimeout(() => this.loadShow(), 0); },
        has: svRows.length > 0, none: !svRows.length, rows: svRows, msg: SV.rows === null ? 'Loading…' : 'No vouchers in these dates' },
      ba, hs, td,
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy, saveL: st.busy ? 'Saving…' : 'Save', save: () => this.save(),
      noDel: !d || !!st.busy, remove: () => this.remove(), cancel: () => this.cancel(),
      // old Enter: Book Name → Voucher No. → Date → the grid's first Account Name (Broker / Sales Person / Cr Days by mouse
      // or Tab); the last row's last column asks for a new row; T.D.S. Details' Total T.D.S. → its Save
      enterMap: JSON.stringify({ 'j-no': 'j-dt', 'j-dt': st.rows.length ? 'jr-' + st.rows[0].key + '-a' : 'j-rmk', ...(lastT ? { [lastT]: '!temp' } : {}), 'td-t': 'td-d' })
    };
  }
}

/* ----- view ----- */
class JournalFormView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap}>
        <div className="sbw">
          <Sidebar active={v.side} />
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
                    <DcLink role="menuitem" href={v.hrefParty}>
                      Party Master
                    </DcLink>
                    <DcLink role="menuitem" href={v.hrefNarr}>
                      Narration Master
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
              Print
            </button>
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
                  {v.showCc ? (
                    <>
                      <div className="oc">
                        <label htmlFor="j-cc">
                          Cost Center
                        </label>
                        <select id="j-cc" className="fi" value={v.f?.costCenterId} onChange={v.set?.costCenterId}>
                          {(v.ccOpts || []).map((o, $index) => (
                            <Fragment key={$index}>
                              <option value={o?.v}>
                                {o?.l}
                              </option>
                            </Fragment>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : null}
                  <div className="oc">
                    <label htmlFor="j-book">
                      Book Name
                    </label>
                    <select id="j-book" className="fi" value={v.f?.bookId} onChange={v.setBook} onBlur={v.bookBlur} disabled={v.bookLocked}>
                      {(v.bookOpts || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o?.v}>
                            {o?.l}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                  </div>
                  <div />
                </div>
                <div className="orow r2">
                  <div className="oc">
                    <label htmlFor="j-no">
                      Voucher No.
                    </label>
                    <input id="j-no" className="fi" type="text" value={v.docNo} readOnly={v.noRo} data-stop="1" tabIndex="0" onChange={v.setNo} onKeyDown={v.noKey} autoComplete="off" title="F3: type a voucher no to open it" />
                  </div>
                  <div className="oc">
                    <label htmlFor="j-dt">
                      Date
                    </label>
                    <div className="fw dtw" onKeyDown={v.dateKey}>
                      <DateField fid="j-dt" cls="fi" value={v.f?.date} onChange={v.setDate} aria="Date" />
                    </div>
                  </div>
                  {v.isNote ? (
                    <>
                      <div className="oc">
                        <label htmlFor="j-brk">
                          Broker
                        </label>
                        <div className="fw">
                          <Lookup fid="j-brk" cls="fi" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.pickBroker} ph="Broker" noun="broker" />
                        </div>
                      </div>
                    </>
                  ) : null}
                  <div className="oc">
                    <label htmlFor="j-sp">
                      Sales Person
                    </label>
                    <div className="fw">
                      <Lookup fid="j-sp" cls="fi" rows={v.lkx?.salesPersons} cols={v.lkx?.personCols} value={v.f?.salesPersonId} onPick={v.pickSp} ph="Sales Person" noun="person" />
                    </div>
                  </div>
                  <div className="oc">
                    <label htmlFor="j-cd">
                      Cr Days
                    </label>
                    <input id="j-cd" className="fi r" type="text" inputMode="numeric" value={v.f?.crDays} onChange={v.set?.crDays} autoComplete="off" />
                  </div>
                  <span className="bal" title="Balance of the account in focus">
                    {v.balL}
                  </span>
                </div>
              </section>
              <section className="items" aria-label="Accounts">
                <div className="tw">
                  <table data-noresize="1">
                    <thead>
                      <tr>
                        <th className="n">
                          #
                        </th>
                        <th style={{"width":"26%","minWidth":"230px"}}>
                          Account Name
                        </th>
                        <th className="r" style={{"width":"13%","minWidth":"110px"}}>
                          Debit
                        </th>
                        <th className="r" style={{"width":"13%","minWidth":"110px"}}>
                          Credit
                        </th>
                        {v.showItem ? (
                          <>
                            <th style={{"width":"12%","minWidth":"140px"}}>
                              Item Name
                            </th>
                          </>
                        ) : null}
                        <th style={{"width":"13%","minWidth":"120px"}}>
                          Bill No
                        </th>
                        <th style={{"minWidth":"220px"}}>
                          Remark
                        </th>
                        <th style={{"width":"16px"}} />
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
                              <Lookup fid={g?.idA} cls="cin" rows={v.lkx?.accounts} cols={v.lkx?.accCols} value={g?.accountId} onPick={g?.pickAcc} ph="Account Name" noun="account" disabled={v.gridRo} />
                            </td>
                            <td>
                              <input id={g?.idD} className="cin r" type="text" inputMode="decimal" aria-label="Debit" value={g?.debit} onChange={g?.setDr} onBlur={g?.blurDr} autoComplete="off" disabled={v.gridRo} />
                            </td>
                            <td>
                              <input id={g?.idC} className="cin r" type="text" inputMode="decimal" aria-label="Credit" value={g?.credit} onChange={g?.setCr} onBlur={g?.blurCr} autoComplete="off" disabled={v.gridRo} />
                            </td>
                            {v.showItem ? (
                              <>
                                <td>
                                  <Lookup fid={g?.idI} cls="cin" rows={v.lkx?.items} cols={v.lkx?.itemCols} value={g?.itemId} onPick={g?.pickItem} ph="Item Name" noun="item" disabled={v.gridRo} />
                                </td>
                              </>
                            ) : null}
                            <td>
                              <input id={g?.idB} className="cin bn" type="text" aria-label="Bill No — Enter to adjust bills" title="Enter: adjust against bills" value={g?.billNo} onChange={v.noop} onKeyDown={g?.billKey} onDoubleClick={g?.openAdj} data-enter="keep" autoComplete="off" readOnly data-stop="1" tabIndex="0" />
                            </td>
                            <td>
                              <Lookup fid={g?.idR} cls="cin" rows={v.lkx?.narrations} cols={v.lkx?.narrCols} value={g?.narr} text={g?.narrText} onPick={g?.pickNarr} onNew={g?.newNarr} ph="Remark" noun="narration" disabled={v.gridRo} />
                            </td>
                            <td>
                              <span id={g?.idT} className="tmp" tabIndex="0" data-stop="1" aria-label="End of row" />
                            </td>
                            <td>
                              <button className="del" type="button" tabIndex="-1" onClick={g?.del} title="Delete this row" aria-label="Delete row" disabled={v.gridRo}>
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
                          {v.footN}
                        </td>
                        <td className="r">
                          {v.dbTot}
                        </td>
                        <td className="r">
                          {v.crTot}
                        </td>
                        {v.showItem ? (
                          <>
                            <td />
                          </>
                        ) : null}
                        <td />
                        <td />
                        <td />
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
              <div className="words" role="status">
                {v.words}
              </div>
              <section className="low" aria-label="Remark and taxes">
                <div className={v.lr1Cls}>
                  <div className="rmk">
                    <label htmlFor="j-rmk">
                      Remark
                    </label>
                    <textarea id="j-rmk" className="fi" value={v.f?.remark} onChange={v.set?.remark} onKeyDown={v.rmkKey} data-enter="keep" />
                  </div>
                  {v.isNote ? (
                    <>
                      <div className="einv">
                        <div className="oc">
                          <label htmlFor="j-irn">
                            IRN No
                          </label>
                          <input id="j-irn" className="fi" type="text" value={v.f?.irn} onChange={v.set?.irn} autoComplete="off" />
                        </div>
                        <div className="oc">
                          <label htmlFor="j-ack">
                            Ack No
                          </label>
                          <input id="j-ack" className="fi" type="text" value={v.f?.ackNo} onChange={v.set?.ackNo} autoComplete="off" />
                        </div>
                        <div className="oc">
                          <label htmlFor="j-ackdt">
                            Ack Dt
                          </label>
                          <div className="fw dtw">
                            <DateField fid="j-ackdt" cls="fi" value={v.f?.ackDt} onChange={v.set?.ackDtV} aria="Ack Dt" />
                          </div>
                        </div>
                        <div className="pair">
                          <div className="oc">
                            <label htmlFor="j-pvn">
                              Party Vch No :
                            </label>
                            <input id="j-pvn" className="fi" type="text" value={v.f?.partyVchNo} onChange={v.set?.partyVchNo} autoComplete="off" />
                          </div>
                          <div className="oc">
                            <label htmlFor="j-pvd">
                              Party Vch Dt :
                            </label>
                            <div className="fw dtw">
                              <DateField fid="j-pvd" cls="fi" value={v.f?.partyVchDt} onChange={v.set?.partyVchDtV} aria="Party Vch Dt" />
                            </div>
                          </div>
                        </div>
                        {v.showCrParty ? (
                          <>
                            <div className="oc">
                              <label htmlFor="j-crp">
                                Cr. Nt. Party Name
                              </label>
                              <div className="fw">
                                <Lookup fid="j-crp" cls="fi" rows={v.lkx?.accounts} cols={v.lkx?.accCols} value={v.f?.crPartyId} text={v.f?.crParty} onPick={v.pickCrParty} ph="Cr. Nt. Party Name" noun="account" />
                              </div>
                            </div>
                          </>
                        ) : null}
                      </div>
                      <div />
                    </>
                  ) : null}
                </div>
                <div className="lr2">
                  {v.isNote ? (
                    <>
                      <div className="oc">
                        <label htmlFor="j-hsn">
                          HSN Code
                        </label>
                        <input id="j-hsn" className="fi" type="text" value={v.f?.hsn} onChange={v.set?.hsn} onKeyDown={v.hsnKey} data-enter="keep" autoComplete="off" />
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.showSlab ? (
                    <>
                      <div className="oc">
                        <label htmlFor="j-slab">
                          Tax Slab
                        </label>
                        <select id="j-slab" className="fi" value={v.f?.slab} onChange={v.setSlab}>
                          <option value="" />
                          {(v.slabOpts || []).map((o, $index) => (
                            <Fragment key={$index}>
                              <option value={o?.v}>
                                {o?.l}
                              </option>
                            </Fragment>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.showSlabGap ? (
                    <>
                      <div />
                    </>
                  ) : null}
                  <div />
                  <div className="oc">
                    <label htmlFor="j-bt">
                      Before Tax Amount
                    </label>
                    <input id="j-bt" className="fi r" type="text" value={v.f?.beforeTax} readOnly={v.roBt} onChange={v.set?.beforeTax} onKeyDown={v.f3?.bt} autoComplete="off" title="F3: edit" />
                  </div>
                  <div className="oc">
                    <label htmlFor="j-bno">
                      Bill No
                    </label>
                    <input id="j-bno" className="fi" type="text" value={v.f?.billNo} onChange={v.set?.billNo} autoComplete="off" />
                  </div>
                  <div className="oc">
                    <label htmlFor="j-bdt">
                      Bill Date
                    </label>
                    <div className="fw dtw">
                      <DateField fid="j-bdt" cls="fi" value={v.f?.billDate} onChange={v.set?.billDateV} aria="Bill Date" />
                    </div>
                  </div>
                </div>
                {v.isNote ? (
                  <>
                    <div className="taxg">
                      <div className="grp">
                        <b>
                          CGST
                        </b>
                        <div className="two">
                          <div>
                            <label htmlFor="j-cgp">
                              Per(%)
                            </label>
                            <input id="j-cgp" className="fi r" type="text" inputMode="decimal" value={v.f?.cgstPct} onChange={v.set?.cgstPct} autoComplete="off" />
                          </div>
                          <div>
                            <label htmlFor="j-cga">
                              Amount
                            </label>
                            <input id="j-cga" className="fi r" type="text" value={v.f?.cgst} readOnly={v.roC} onChange={v.set?.cgst} onKeyDown={v.f3?.c} autoComplete="off" title="F3: edit" />
                          </div>
                        </div>
                      </div>
                      <div className="grp">
                        <b>
                          SGST / UGST
                        </b>
                        <div className="two">
                          <div>
                            <label htmlFor="j-sgp">
                              Per(%)
                            </label>
                            <input id="j-sgp" className="fi r" type="text" inputMode="decimal" value={v.f?.sgstPct} onChange={v.set?.sgstPct} autoComplete="off" />
                          </div>
                          <div>
                            <label htmlFor="j-sga">
                              Amount
                            </label>
                            <input id="j-sga" className="fi r" type="text" value={v.f?.sgst} readOnly={v.roS} onChange={v.set?.sgst} onKeyDown={v.f3?.s} autoComplete="off" title="F3: edit" />
                          </div>
                        </div>
                      </div>
                      <div className="grp">
                        <b>
                          IGST
                        </b>
                        <div className="two">
                          <div>
                            <label htmlFor="j-igp">
                              Per(%)
                            </label>
                            <input id="j-igp" className="fi r" type="text" inputMode="decimal" value={v.f?.igstPct} onChange={v.set?.igstPct} autoComplete="off" />
                          </div>
                          <div>
                            <label htmlFor="j-iga">
                              Amount
                            </label>
                            <input id="j-iga" className="fi r" type="text" value={v.f?.igst} readOnly={v.roI} onChange={v.set?.igst} onKeyDown={v.f3?.i} autoComplete="off" title="F3: edit" />
                          </div>
                        </div>
                      </div>
                      <div className="grp">
                        <b>
                          TCS
                        </b>
                        <div className="two">
                          <div>
                            <label htmlFor="j-tcp">
                              Per(%)
                            </label>
                            <input id="j-tcp" className="fi r" type="text" inputMode="decimal" value={v.f?.tcsPct} onChange={v.setTcsPct} autoComplete="off" />
                          </div>
                          <div>
                            <label htmlFor="j-tca">
                              Amount
                            </label>
                            <input id="j-tca" className="fi r" type="text" value={v.f?.tcs} onChange={v.set?.tcs} autoComplete="off" />
                          </div>
                        </div>
                      </div>
                      <div className="grp">
                        <b>
                          CESS
                        </b>
                        <div className="two">
                          <div>
                            <label htmlFor="j-cep">
                              Per(%)
                            </label>
                            <input id="j-cep" className="fi r" type="text" inputMode="decimal" value={v.f?.cessPct} onChange={v.set?.cessPct} autoComplete="off" />
                          </div>
                          <div>
                            <label htmlFor="j-cea">
                              Amount
                            </label>
                            <input id="j-cea" className="fi r" type="text" value={v.f?.cess} onChange={v.set?.cess} autoComplete="off" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                ) : null}
                {' '}
                {v.showTds ? (
                  <>
                    <div className="lr3">
                      <div className="oc">
                        <label htmlFor="j-tds">
                          TDS Amount
                        </label>
                        <input id="j-tds" className="fi r" type="text" inputMode="decimal" value={v.f?.tdsAmt} onChange={v.set?.tdsAmt} autoComplete="off" />
                      </div>
                      <button className="btn" type="button" onClick={v.openTds}>
                        T.D.S. Details
                      </button>
                    </div>
                  </>
                ) : null}
              </section>
              <section className="dock" aria-label="Details">
                <div className="dtabs" role="tablist">
                  <button type="button" role="tab" className={v.dk?.a} onClick={v.dockA} data-enter="skip">
                    Adjustment Details
                  </button>
                  <button type="button" role="tab" className={v.dk?.h} onClick={v.dockH} data-enter="skip">
                    History
                  </button>
                </div>
                {v.dockOpenA ? (
                  <>
                    <div className="dbody">
                      {v.ad?.has ? (
                        <>
                          <table className="mini">
                            <thead>
                              <tr>
                                <th>
                                  Code
                                </th>
                                <th>
                                  Reffrence Type
                                </th>
                                <th>
                                  Bill No.
                                </th>
                                <th>
                                  Date
                                </th>
                                <th>
                                  Recv. Dt
                                </th>
                                <th>
                                  Refference No
                                </th>
                                <th>
                                  Refference Account
                                </th>
                                <th className="r">
                                  Amount
                                </th>
                                <th className="r">
                                  Bill Amount
                                </th>
                                <th>
                                  Cheque No
                                </th>
                                <th>
                                  Bill Adjustment
                                </th>
                                <th>
                                  EntryCode
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(v.ad?.rows || []).map((x, $index) => (
                                <Fragment key={$index}>
                                  <tr>
                                    <td>
                                      {x?.code}
                                    </td>
                                    <td>
                                      {x?.t}
                                    </td>
                                    <td>
                                      {x?.no}
                                    </td>
                                    <td>
                                      {x?.dt}
                                    </td>
                                    <td>
                                      {x?.rdt}
                                    </td>
                                    <td>
                                      {x?.ref}
                                    </td>
                                    <td>
                                      {x?.acc}
                                    </td>
                                    <td className="r">
                                      {x?.amt}
                                    </td>
                                    <td className="r">
                                      {x?.net}
                                    </td>
                                    <td>
                                      {x?.chq}
                                    </td>
                                    <td>
                                      {x?.adj}
                                    </td>
                                    <td>
                                      {x?.ec}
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
                            Nothing is adjusted against this voucher
                          </div>
                        </>
                      ) : null}
                    </div>
                  </>
                ) : null}
                {' '}
                {v.dockOpenH ? (
                  <>
                    <div className="dbody">
                      <b style={{"fontSize":"12.5px"}}>
                        Jv Adjustment Details
                      </b>
                      <pre>
                        {v.hist}
                      </pre>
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
                      From Dt
                    </span>
                    <div className="fw">
                      <DateField fid="sv-from" cls="fi" value={v.sv?.from} onChange={v.sv?.setFrom} aria="From Dt" />
                    </div>
                    <span className="muted" style={{"fontSize":"12px"}}>
                      To Dt
                    </span>
                    <div className="fw">
                      <DateField fid="sv-to" cls="fi" value={v.sv?.to} onChange={v.sv?.setTo} aria="To Dt" />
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
                                Account Name
                              </th>
                              <th>
                                Expense Name
                              </th>
                              <th>
                                Bill No
                              </th>
                              <th className="r">
                                Debit
                              </th>
                              <th className="r">
                                Credit
                              </th>
                              <th>
                                Remark
                              </th>
                              <th>
                                Book Name
                              </th>
                              <th>
                                Is E-Invoice Cancle?
                              </th>
                              <th>
                                Collection Person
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
                                  <td style={{"maxWidth":"160px","overflow":"hidden","textOverflow":"ellipsis"}}>
                                    {x?.party}
                                  </td>
                                  <td style={{"maxWidth":"140px","overflow":"hidden","textOverflow":"ellipsis"}}>
                                    {x?.exp}
                                  </td>
                                  <td>
                                    {x?.bill}
                                  </td>
                                  <td className="r">
                                    {x?.dr}
                                  </td>
                                  <td className="r">
                                    {x?.cr}
                                  </td>
                                  <td style={{"maxWidth":"160px","overflow":"hidden","textOverflow":"ellipsis"}}>
                                    {x?.rmk}
                                  </td>
                                  <td>
                                    {x?.book}
                                  </td>
                                  <td>
                                    {x?.canc}
                                  </td>
                                  <td>
                                    {x?.coll}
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
          <Assistant page="led" />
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
                    Selected Total Bill
                    <b>
                      {v.ba?.selN}
                    </b>
                  </span>
                  <span>
                    Selected Bill Net Amount
                    <b>
                      {v.ba?.selAmt}
                    </b>
                  </span>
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
                    ↑ ↓ move · Enter or click ticks a bill · type the Adj Amount · Ctrl + Enter OK · Esc close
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
          </>
        ) : null}
        {' '}
        {v.hs?.open ? (
          <>
            <div className="ov" onMouseDown={v.hs?.backdrop}>
              <div className="dlg md" role="dialog" aria-modal="true" aria-label="Hsn Wise Tax Slab">
                <div className="dh">
                  <b>
                    Hsn Wise Tax Slab
                  </b>
                  <input id="hs-q" className="fi sq" type="search" placeholder="Search" value={v.hs?.q} onChange={v.hs?.onQ} onKeyDown={v.hs?.key} autoComplete="off" />
                </div>
                <div className="db">
                  {v.hs?.has ? (
                    <>
                      <div className="tw lt">
                        <table style={{"width":"100%"}}>
                          <thead>
                            <tr>
                              <th>
                                Hsn Code
                              </th>
                              <th>
                                Applicable Dt
                              </th>
                              <th>
                                Description
                              </th>
                              <th className="r">
                                CGST
                              </th>
                              <th className="r">
                                SGST
                              </th>
                              <th className="r">
                                IGST
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(v.hs?.rows || []).map((r, $index) => (
                              <Fragment key={$index}>
                                <tr className={r?.cls} onClick={r?.pick} onDoubleClick={r?.use}>
                                  <td>
                                    {r?.name}
                                  </td>
                                  <td>
                                    {r?.dt}
                                  </td>
                                  <td>
                                    {r?.desc}
                                  </td>
                                  <td className="r">
                                    {r?.c}
                                  </td>
                                  <td className="r">
                                    {r?.s}
                                  </td>
                                  <td className="r">
                                    {r?.i}
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : null}
                  {v.hs?.none ? (
                    <>
                      <div className="pempty">
                        No HSN matches
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="df">
                  <span className="muted">
                    ↑ ↓ move · Enter picks · Esc close
                  </span>
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.hs?.close}>
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {' '}
        {v.td?.open ? (
          <>
            <div className="ov" onMouseDown={v.td?.backdrop}>
              <div className="dlg sm" role="dialog" aria-modal="true" aria-label="T.D.S. Details" data-entry="1">
                <div className="dh">
                  <b>
                    T.D.S. Details
                  </b>
                </div>
                <div className="tdsf">
                  <label htmlFor="td-g">
                    Gross Amount
                  </label>
                  <input id="td-g" className="fi r" type="text" inputMode="decimal" value={v.td?.gross} onChange={v.td?.setGross} autoComplete="off" />
                  {' '}
                  <label htmlFor="td-a">
                    T.D.S. Account
                  </label>
                  <Lookup fid="td-a" cls="fi" rows={v.lkx?.tdsAccounts} cols={v.lkx?.accCols} value={v.td?.accountId} onPick={v.td?.pickAcc} ph="T.D.S. Account" noun="account" />
                  <label htmlFor="td-s">
                    T.D.S. Section
                  </label>
                  <select id="td-s" className="fi" value={v.td?.sectionId} onChange={v.td?.setSection}>
                    <option value="" />
                    {(v.lkx?.tdsSections || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                  {' '}
                  <label htmlFor="td-p">
                    T.D.S. (%)
                  </label>
                  <input id="td-p" className="fi r" type="text" inputMode="decimal" value={v.td?.pct} onChange={v.td?.setPct} autoComplete="off" />
                  {' '}
                  <label htmlFor="td-u">
                    Surcharge(%)
                  </label>
                  <input id="td-u" className="fi r" type="text" inputMode="decimal" value={v.td?.sur} onChange={v.td?.setSur} autoComplete="off" />
                  {' '}
                  <label htmlFor="td-c">
                    Cess
                  </label>
                  <input id="td-c" className="fi r" type="text" inputMode="decimal" value={v.td?.cess} onChange={v.td?.setCess} onKeyDown={v.td?.cessKey} autoComplete="off" />
                  {' '}
                  <label htmlFor="td-t">
                    Total T.D.S.
                  </label>
                  <input id="td-t" className="fi r" type="text" inputMode="decimal" value={v.td?.amt} onChange={v.td?.setAmt} autoComplete="off" />
                  {' '}
                  <label htmlFor="td-d">
                    T.D.S. Date
                  </label>
                  <DateField fid="td-d" cls="fi" value={v.td?.date} onChange={v.td?.setDate} aria="T.D.S. Date" />
                </div>
                <div className="df">
                  <span className="muted">
                    {v.td?.msg}
                  </span>
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.td?.close} data-enter="skip">
                    Close
                  </button>
                  <button className="btn pr" type="button" onClick={v.td?.ok} data-save="1">
                    Save
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
      </>
    );
  }
}

export default function JournalForm(props) {
  const theme = useTheme();
  return <JournalFormView {...props} theme={theme} />;
}
