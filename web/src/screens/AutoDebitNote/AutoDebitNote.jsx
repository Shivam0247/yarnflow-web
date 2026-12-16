/* eslint-disable */
// AutoDebitNote — converted 1:1 from the YarnFlow design (AutoDebitNote.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './AutoDebitNote.css?raw';

/* ----- screen logic (same as the design) ----- */
// old frmAutoDebitNote ('Auto DebitNote (Interest)', Ftype DBNT): the header of its saved layout (Layout/AutoDebiteForm),
// the toolbar (First / Previous / Next / Last, Show Records, Print, TDS Details, Delete TDS, Excel Export) and the
// Bill Detail grid with its columns in their saved order. Get Data lists the bills (old spAutoDebitNote), a tick works
// out the row (old Calculation) and the footer the note (old FooterValuCalculation).
// [key, caption, kind (c check, t text, d date, n amount, i int, e editable), footer (s sum, n count)]
const COLS = [['chk', 'Select', 'c'], ['billNo', 'Bill No', 't'], ['billDate', 'Bill Date', 'd', 'n'], ['recDate', 'Recv. Dt', 'd'], ['partyGroup', 'P Group', 't'], ['partyName', 'Party Name', 't'],
  ['item', 'Item Name', 't'], ['broker', 'Broker', 't'], ['pcs', 'Pcs', 'i', 's'], ['qty', 'Qty', 'q', 's'], ['taxable', 'Taxable Amt', 'n', 's'], ['gst', 'GST Amt', 'n', 's'], ['net', 'Net Amt', 'n', 's'],
  ['recOpening', 'Recv Opn', 'n', 's'], ['received', 'Rec Amt', 'n', 's'], ['pending', 'Pending Amt', 'n', 's'], ['retAmt', 'Ret Amt', 'n', 's'], ['tds', 'TDS Amt', 'n', 's'], ['dis', 'Dis Amt', 'n', 's'],
  ['intRec', 'Int Rec', 'n', 's'], ['totDays', 'Tot Days', 'i'], ['crDays', 'Cr Days', 'e'], ['diffDays', 'Diff Days', 'i'], ['noteNo', 'D.Note No', 't'], ['noteDate', 'D.Note Date', 'd'], ['bookName', 'Book', 't'],
  ['deliveryName', 'Delivery Party', 't'], ['salesPerson', 'Sales Person', 't'], ['collectionPerson', 'Collection Person', 't'], ['retDate', 'Return Date', 'd'], ['intAmt', 'Int Amt', 'n', 's'],
  ['brkPer', 'Brokrage(%)', 'e', 's'], ['brkAmt', 'Brokrage Amt', 'n', 's'], ['disPer', 'Dis(%)', 'e', 's'], ['disAmt', 'Dis Amt', 'n', 's'], ['finalAmt', 'Final Amt', 'n', 's']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { lk: null, f: this.blank(), rows: [], fl: {}, note: '', err: false, busy: false, openId: null, open: null, dlg: {}, rl: { rows: [] }, td: {}, book: {} }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  today() { const d = new Date(); const z = (x) => String(x).padStart(2, '0'); return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  n(v) { return Number(String(v ?? '').replace(/,/g, '')) || 0; }
  /** .NET Math.Round(x, d): to even at the half */
  re(x, d) { const f = Math.pow(10, d); const v = x * f; const r = Math.round(v); const half = Math.abs(v - Math.trunc(v)) === 0.5; return (half ? (r % 2 === 0 ? r : r - Math.sign(v)) : r) / f; }
  ra(x) { return Math.sign(x) * Math.round(Math.abs(x) + 1e-9); }
  say(note, err) { this.setState({ note, err: !!err }); }
  // old ClearData: the date today, the amounts 0, the HSN the form setting 44 value; Int (%), Int Calc Days, GST (%), LPC Account stay
  blank(keep) {
    const k = keep || {}; const t = this.today();
    return { bookId: k.bookId || '', number: k.number || '', date: t, gstPct: k.gstPct ?? '5', intPer: k.intPer ?? '18', intDays: k.intDays ?? '365', billType: k.billType ?? 0, status: k.status ?? 0, ic: 0,
      from: k.from || t, to: k.to || t, hsn: k.hsn ?? '', partyId: '', brokerId: '', lpcAccountId: k.lpcAccountId || '', remark: '', onlyReceipt: false,
      taxable: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', tax: '0.00', amount: '0.00', tdsAmt: '0', typed: false };
  }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    this.keyH = (e) => this.onKey(e); window.addEventListener('keydown', this.keyH);
    try {
      const lk = await api.lookups();
      const books = this.books(lk);
      const bookId = books[0] ? String(books[0].id) : '';
      this.setState({ lk, f: { ...this.state.f, bookId } });
      if (bookId) await this.pickBook(bookId, true);
    } catch (e) { this.say(api.message(e), true); }
  }
  componentWillUnmount() { if (this.keyH) window.removeEventListener('keydown', this.keyH); }
  /** the debit note books of the old journal form type 19 (BookDetail Bok_TraType 19) */
  books(lk) { const all = (lk && lk.books) || []; const dn = all.filter((b) => b.voucherType === 'DEBIT_NOTE' && !b.qdBook); const t19 = dn.filter((b) => Number(b.legacyType) === 19); return (t19.length ? t19 : dn).slice().sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0) || String(a.name).localeCompare(String(b.name))); }
  /** old LookUpEditBookName_EditValueChanged: ClearData, GenerateBillId and the book's settings */
  async pickBook(bookId, first) {
    const api = this.api(); if (!api || !bookId) return;
    try {
      const [d, nx] = await Promise.all([api.get('/auto-debit-notes/defaults', { bookId }), api.get('/vouchers/debit-notes/next-number', { bookId })]);
      const keep = { bookId, number: nx.number, gstPct: String(d.gstPct), intPer: String(d.intPer), intDays: String(d.intDays), hsn: d.hsn || this.hsnSetting(), lpcAccountId: d.lpcAccountId ? String(d.lpcAccountId) : '', billType: d.billType || 0 };
      if (!first) { keep.from = this.state.f.from; keep.to = this.state.f.to; keep.status = this.state.f.status; }
      this.setState({ f: this.blank(keep), book: d.book || {}, rows: [], openId: null, open: null, note: '', err: false });
    } catch (e) { this.say(api.message(e), true); }
  }
  hsnSetting() { const lk = this.state.lk; const v = lk && lk.formSettingValues && lk.formSettingValues.DBNT ? lk.formSettingValues.DBNT[44] : ''; return v ? String(v) : ''; }
  rule(n) { const lk = this.state.lk; const r = lk && lk.rules ? lk.rules.DBNT : null; return !!(r && r.includes(n)); }
  party() { const lk = this.state.lk; const id = Number(this.state.f.partyId); return lk && id ? (lk.ledgers || []).find((a) => a.id === id) : null; }
  sameState() { const lk = this.state.lk || {}; const a = this.party(); const st = a ? a.stateCode || String(a.gstin || '').slice(0, 2) : ''; const cs = String(lk.companyStateCode || ''); return !st || !cs || st === cs; }

  /* ---------------------------------------------------------------- Get Data (old BtnGetData_Click) */
  async getData() {
    const api = this.api(); if (!api) return; const f = this.state.f;
    const from = this.iso(f.from), to = this.iso(f.to);
    if (!from || !to || !(this.n(f.intPer) > 0) || !(this.n(f.intDays) > 0)) { if (!f.partyId) this.say('Please Select Party', true); else this.say('Please Enter Proper Date, Int (%) And Int Calc Days', true); return; }
    this.setState({ busy: true, note: 'Loading…', err: false });
    try {
      const r = await api.get('/auto-debit-notes/data', { bookId: f.bookId, from, to, intPer: f.intPer, intDays: f.intDays, billType: f.billType, status: f.status, partyId: f.partyId || undefined, onlyReceipt: f.onlyReceipt ? '1' : '0' });
      // a row already in a note stays as it was saved; the others start unticked
      const rows = r.rows.map((x) => ({ ...x, chk: !!x.noteId }));
      this.setState({ rows, busy: false, openId: null, open: null, book: { ...this.state.book, ...r.settings }, note: rows.length ? '' : 'No bill for these dates', err: false }, () => this.footer());
    } catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  /** old Calculation(CrDays, BrkPer, DisPer, Chk) */
  calc(r, crDays, brkPer, disPer) {
    const f = this.state.f; const bs = this.state.book || {};
    const rw = Number(f.billType) === 0;
    const base = rw ? (bs.onTaxable ? this.n(r.taxable) : bs.onTaxableRecv ? this.n(r.taxRecv) : bs.onNetInRecpt ? this.n(r.net) : this.n(r.received)) : (bs.onTaxable ? this.n(r.taxable) : this.n(r.net));
    const o = { ...r, crDays, brkPer, disPer };
    if (!o.chk) return o;
    o.diffDays = (Number(r.totDays) || 0) - crDays;
    if (o.diffDays > 0) {
      const int = this.re(base * (this.n(f.intPer) * 0.01) / this.n(f.intDays) * o.diffDays, 2);
      if (int > 0) { o.intAmt = int; o.brkAmt = this.re(brkPer * int / 100, 2); o.disAmt = this.re(disPer * int / 100, 2); o.finalAmt = Math.round((int - (o.disAmt + o.brkAmt)) * 100) / 100; }
    }
    return o;
  }
  /** old RepositoryItemCheckEditSelect_CheckStateChanged */
  tick(i) {
    const rows = this.state.rows.slice(); const r = rows[i]; if (!r || r.noteId) return;
    const f = { ...this.state.f };
    let o = { ...r, chk: !r.chk };
    if (o.chk) {
      if (!f.brokerId && r.brokerId) f.brokerId = String(r.brokerId);
      if (!f.hsn && r.hsn) f.hsn = r.hsn;
      if (!f.partyId && r.partyId) f.partyId = String(r.partyId);
      o = this.calc(o, Number(o.crDays) || 0, this.n(o.brkPer), this.n(o.disPer));
    } else { o.brkAmt = 0; o.finalAmt = 0; o.disAmt = 0; }
    rows[i] = o; this.setState({ rows, f }, () => this.footer());
  }
  /** Cr Days / Brokrage(%) / Dis(%) typed on a row (old RepositoryItemTextEdit…_EditValueChanged) */
  edit(i, k, v) {
    const rows = this.state.rows.slice(); const r = rows[i]; if (!r || r.noteId) return;
    let cr = Number(r.crDays) || 0, brk = this.n(r.brkPer), dis = this.n(r.disPer);
    if (k === 'crDays') {
      cr = Math.round(this.n(v));
      if (this.rule(213) && cr > 50) { this.say('Can Not Add CrDays More Than 50', true); cr = 0; }
      const mx = this.state.book && this.state.book.crDaysMax; if (mx !== null && mx !== undefined && cr > mx) { this.say('Can Not Add CrDays More Than ' + mx, true); cr = mx; }
    }
    if (k === 'brkPer') brk = this.n(v); if (k === 'disPer') dis = this.n(v);
    rows[i] = this.calc(r, cr, brk, dis); this.setState({ rows }, () => this.footer());
  }
  /** old FooterValuCalculation: the Final Amt of the rows not yet in a note */
  footer() {
    const st = this.state; if (st.openId) return; const f = st.f;
    const taxable = Math.round(st.rows.reduce((t, r) => t + (r.noteId ? 0 : this.n(r.finalAmt)), 0) * 100) / 100;
    this.setState({ f: { ...f, ...this.taxes(taxable, false), typed: false } });
  }
  taxes(taxable, typed) {
    const g = this.n(this.state.f.gstPct); const same = this.sameState();
    const cgst = same ? this.re((g / 2) * taxable / 100, 2) : 0; const igst = same ? 0 : this.re(g * taxable / 100, 2);
    const tax = Math.round((cgst * 2 + igst) * 100) / 100; const amt = typed ? this.re(taxable + tax, 0) : this.ra(taxable + tax);
    return { taxable: taxable.toFixed(2), cgst: cgst.toFixed(2), sgst: cgst.toFixed(2), igst: igst.toFixed(2), tax: tax.toFixed(2), amount: amt.toFixed(2) };
  }

  /* ---------------------------------------------------------------- Save / open / delete */
  async save() {
    const api = this.api(); if (!api) return; const st = this.state; const f = st.f;
    if (st.openId) return this.say('A saved interest debit note cannot be edited. Delete it and make it again.', true);
    if (!String(f.hsn || '').trim()) return this.say('HSN Code is Blank. Please Enter HSN Code.', true);
    if (!st.book.provisional && !(this.n(f.tax) > 0)) return this.say('Please Enter GST Details.', true);
    if (!f.lpcAccountId) return this.say('Please Select LPC Account', true);
    if (!f.bookId) return this.say('Please Select Book.', true);
    if (!f.partyId) return this.say('Please Select Party.', true);
    if (!f.brokerId) return this.say('Please Select Broker.', true);
    const rows = st.rows.filter((r) => r.chk && !r.noteId && r.recDate);
    if (!window.confirm('Are You Sure Want To Save Voucher ?')) return;
    this.setState({ busy: true });
    try {
      const out = await api.post('/auto-debit-notes', { bookId: f.bookId, date: this.iso(f.date), from: this.iso(f.from), to: this.iso(f.to), intPer: f.intPer, intDays: f.intDays, billType: f.billType, status: f.status,
        onlyReceipt: f.onlyReceipt ? '1' : '0', partyId: f.partyId, brokerId: f.brokerId, lpcAccountId: f.lpcAccountId, hsn: f.hsn, gstPct: this.n(f.gstPct), remark: f.remark,
        taxable: f.typed ? this.n(f.taxable) : null, rows: rows.map((r) => ({ billId: r.billId, recDate: r.recDate, crDays: Number(r.crDays) || 0, brkPer: this.n(r.brkPer), disPer: this.n(r.disPer) })) });
      api.invalidate(); this.setState({ busy: false });
      window.alert(out.message);
      if (st.book.isTds && window.confirm('Are You Sure Want To Add TDS In Voucher ?')) { await this.openNote(out.id); this.openTds(); return; }
      if (window.confirm('Do You Want To Print Voucher?')) { try { window.open('/print/debit-notes/' + out.postingId, '_blank'); } catch (e) {} }
      await this.pickBook(f.bookId);
      this.say(out.message);
    } catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  /** old FillControl */
  async openNote(id) {
    const api = this.api(); if (!api || !id) return;
    try {
      const d = await api.get('/auto-debit-notes/' + id);
      const f = { ...this.blank({ bookId: String(d.bookId || this.state.f.bookId) }), number: d.number, date: this.dmy(d.date), gstPct: String(d.gstPct || ''), intPer: String(d.intPer || ''), intDays: String(d.intDays || ''),
        billType: d.billType || 0, status: d.status ?? this.state.f.status, from: d.from ? this.dmy(d.from) : this.state.f.from, to: d.to ? this.dmy(d.to) : this.state.f.to, hsn: d.hsn || '',
        partyId: d.partyId ? String(d.partyId) : '', brokerId: d.brokerId ? String(d.brokerId) : '', lpcAccountId: d.lpcAccountId ? String(d.lpcAccountId) : '', remark: d.remark || '',
        taxable: this.n(d.taxable).toFixed(2), cgst: this.n(d.cgst).toFixed(2), sgst: this.n(d.sgst).toFixed(2), igst: this.n(d.igst).toFixed(2), tax: (this.n(d.cgst) + this.n(d.sgst) + this.n(d.igst)).toFixed(2), amount: this.n(d.amount).toFixed(2),
        tdsAmt: d.tds ? String(d.tds.amt) : '0' };
      this.setState({ f, rows: d.rows, openId: d.id, open: d, dlg: {}, note: '', err: false });
    } catch (e) { this.say(api.message(e), true); }
  }
  async del() {
    const api = this.api(); const st = this.state; if (!api) return;
    if (!st.openId) return this.say('Please Select Voucher', true);
    if (!window.confirm('Are You Sure Want To Delete Voucher ?')) return;
    this.setState({ busy: true });
    try { const r = await api.del('/auto-debit-notes/' + st.openId); api.invalidate(); this.setState({ busy: false }); await this.pickBook(st.f.bookId); this.say(r.message); }
    catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  async nav(dir) {
    const api = this.api(); const f = this.state.f; if (!api || !f.bookId) return this.say('Please Select Book', true);
    try { const r = await api.get('/auto-debit-notes/nav', { bookId: f.bookId, id: this.state.openId || undefined, dir }); if (r.id) await this.openNote(r.id); else this.say(dir === 'next' || dir === 'last' ? 'This is the last voucher' : 'This is the first voucher'); }
    catch (e) { this.say(api.message(e), true); }
  }
  async records() {
    const api = this.api(); const st = this.state; if (!st.f.bookId) return this.say('Please Select Book', true);
    const rl = { ...st.rl, from: st.rl.from || st.f.from, to: st.rl.to || st.f.to };
    this.setState({ dlg: { records: true }, rl });
    try { const rows = await api.get('/auto-debit-notes', { bookId: st.f.bookId, from: this.iso(rl.from) || undefined, to: this.iso(rl.to) || undefined }); this.setState({ rl: { ...this.state.rl, rows } }); }
    catch (e) { this.say(api.message(e), true); }
  }

  /* ---------------------------------------------------------------- T.D.S. Details (old BarBtnTDSDetails / BarBtnSaveTDS / BarBtnDeleteTds) */
  openTds() {
    const st = this.state; if (!st.openId) return this.say('Please Select Voucher', true);
    const a = this.party(); if (a && !String(a.pan || '').trim()) return this.say('Please Enter Pan no For Party : ' + a.name, true);
    const t = (st.open && st.open.tds) || {};
    this.setState({ dlg: { tds: true }, td: { gross: st.f.taxable, accountId: t.accountId || '', sectionId: t.sectionId || '', section: t.section || '', pct: t.pct || '', sur: t.sur || '0', cess: t.cess || '0', amt: t.amt || '', msg: '' } });
  }
  tdsCalc(td) { const g = this.n(td.gross), p = this.n(td.pct); if (!g || !p) return td; const base = g * p / 100; const sur = base * this.n(td.sur) / 100; const cess = (base + sur) * this.n(td.cess) / 100; return { ...td, amt: String(Math.round(base + sur + cess)) }; }
  async tdsOk() {
    const api = this.api(); const td = this.state.td; const id = this.state.openId;
    if (!(td.accountId && this.n(td.amt) > 0 && this.n(td.gross) > 0 && (td.sectionId || td.section))) { this.setState({ td: { ...td, msg: 'Please Enter Proper Details.' } }); return; }
    try {
      const r = await api.put('/auto-debit-notes/' + id + '/tds', { accountId: td.accountId, sectionId: td.sectionId || null, section: td.section || '', pct: this.n(td.pct), sur: this.n(td.sur), cess: this.n(td.cess), amt: this.n(td.amt), gross: this.n(td.gross), date: this.iso(this.state.f.date) || null });
      api.invalidate(); window.alert(r.message);
      if (window.confirm('Do You Want To Print Voucher?')) this.print();
      await this.openNote(id); this.say(r.message);
    } catch (e) { this.setState({ td: { ...td, msg: api.message(e) } }); }
  }
  async delTds() {
    const api = this.api(); const id = this.state.openId; if (!id) return this.say('Please Select Voucher', true);
    if (!(this.state.open && this.state.open.tds)) return this.say('No T.D.S. in this voucher', true);
    if (!window.confirm('Are You Sure Want To Delete TDS In Voucher ?')) return;
    try { const r = await api.del('/auto-debit-notes/' + id + '/tds'); api.invalidate(); await this.openNote(id); this.say(r.message); } catch (e) { this.say(api.message(e), true); }
  }
  print() { const o = this.state.open; if (!o || !o.postingId) return this.say('Please Select Voucher', true); try { window.open('/print/debit-notes/' + o.postingId, '_blank'); } catch (e) {} }
  async excel() {
    const XLSX = await import('@e965/xlsx'); const cols = COLS.filter((c) => c[2] !== 'c');
    const aoa = [cols.map((c) => c[1])].concat(this.visible().map(({ r }) => cols.map((c) => (c[2] === 'd' ? this.dmy(r[c[0]]) : r[c[0]] ?? ''))));
    const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'AutoDebitNote'); XLSX.writeFile(wb, 'AutoDebitNote.xlsx');
  }
  onKey(e) {
    if (!e || this.state.dlg.records || this.state.dlg.tds) return;
    if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's')) { e.preventDefault(); this.save(); return; }
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'l') { const id = this.state.f.partyId; if (id) { e.preventDefault(); try { window.localStorage.setItem('yf-ledger', JSON.stringify({ id: Number(id) })); } catch (x) {} const a = document.createElement('a'); a.href = 'Ledger' + ((this.props.theme ?? 'dark') === 'light' ? 'Light' : '') + '.dc.html'; document.body.appendChild(a); a.click(); a.remove(); } }
  }
  visible() { const fl = this.state.fl; const keys = Object.keys(fl).filter((k) => String(fl[k] || '').trim()); return this.state.rows.map((r, i) => ({ r, i })).filter(({ r }) => keys.every((k) => { const c = COLS.find((x) => x[0] === k); const v = c && c[2] === 'd' ? this.dmy(r[k]) : String(r[k] ?? ''); return v.toLowerCase().includes(String(fl[k]).toLowerCase()); })); }
  lkx(lk) {
    const c = this._lkx; if (c && c.lk === lk) return c.v; const api = this.api();
    const persons = (arr) => (arr || []).map((p) => ({ id: String(p.id), name: p.name, code: p.code || '', phone: p.phone || p.mobile || '', city: p.city || '' }));
    const led = (lk && lk.ledgers) || [];
    const v = {
      parties: (lk && (lk.parties || lk.customers)) || [], partyCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      brokers: persons(lk && lk.brokers), personCols: [{ k: 'name', l: 'Name', w: 240 }, { k: 'code', l: 'Code', w: 96 }, { k: 'phone', l: 'Phone', w: 130 }, { k: 'city', l: 'City', w: 120 }],
      // old: PartyMst Where P_InvType In ('BANK RECEIPT','BANK RECEIPT INT','BANK RECEIPT DISC')
      lpc: led.filter((a) => ['BANK RECEIPT', 'BANK RECEIPT INT', 'BANK RECEIPT DISC'].includes(String(a.invType || '').toUpperCase())).map((a) => ({ ...a, dc: a.dorc || '' })),
      lpcCols: [{ k: 'name', l: 'Name', w: 300 }, { k: 'dc', l: 'DCType', w: 70 }],
      tdsAccounts: led.filter((a) => String(a.invType || '').toUpperCase() === 'TDS'),
      tdsSections: ((lk && lk.tdsSections) || []).map((x) => ({ v: String(x.id), l: x.name, rate: x.rate }))
    };
    this._lkx = { lk, v }; return v;
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const sfx = theme === 'light' ? 'Light' : ''; const f = st.f; const api = this.api();
    const lkx = this.lkx(st.lk);
    const inr = (x) => { const v = Number(x) || 0; const s0 = Math.abs(v).toFixed(2); let [i, fr] = s0.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + '.' + fr; };
    const upd = (k) => (e) => this.setState({ f: { ...this.state.f, [k]: e && e.target ? e.target.value : e } });
    const vis = this.visible();
    const ro = !!st.openId;
    const rows = vis.map(({ r, i }) => ({
      rc: r.noteId ? 'dn' : r.chk ? 'on' : '',
      cells: COLS.map(([k, l, t]) => {
        if (t === 'c') return { chk: true, v: !!r.chk, on: () => this.tick(i), c: '' };
        if (t === 'e') return { inp: true, l, v: String(r[k] ?? ''), dis: !!r.noteId || ro || (k === 'crDays' && this.rule(279)), on: (e) => this.edit(i, k, e.target.value), c: 'r' };
        const v = r[k];
        const shown = t === 'd' ? this.dmy(v) : t === 'n' ? (v === null || v === undefined ? '' : inr(v)) : t === 'q' ? (Number(v) || 0).toFixed(3) : t === 'i' ? (v === null || v === undefined ? '' : String(v)) : v === null || v === undefined ? '' : String(v);
        return { txt: true, v: shown, c: ['n', 'i', 'q'].includes(t) ? 'r' : '' };
      })
    }));
    const foot = COLS.map(([k, , t, s]) => {
      if (s === 'n') return { v: String(vis.length), c: '' };
      if (s !== 's') return { v: '', c: '' };
      const tot = vis.reduce((a, { r }) => a + (Number(r[k]) || 0), 0);
      return { v: t === 'q' ? tot.toFixed(3) : t === 'i' ? String(tot) : inr(tot), c: 'r' };
    });
    const flt = COLS.map(([k, l, t]) => ({ on: t !== 'c', l: l + ' filter', v: st.fl[k] || '', set: (e) => this.setState({ fl: { ...this.state.fl, [k]: e.target.value } }) }));
    const books = this.books(st.lk);
    const td = st.td || {};
    const tdu = (k, calc) => (e) => { const v = e && e.target ? e.target.value : e; let n2 = { ...this.state.td, [k]: v }; if (calc) n2 = this.tdsCalc(n2); this.setState({ td: n2 }); };
    const o = st.open;
    return {
      theme, dnHref: 'DebitNoteList' + sfx + '.dc.html', bootCls: api && !st.lk && !st.err ? 'booting' : '',
      who: o ? (o.user ? '[ ' + o.user + ' ] ' : '') + 'D.Note ' + o.number : '',
      f, ro, busy: !!st.busy, taxRo: ro || !!(st.book && st.book.disableTaxable), showTds: !!(st.book && st.book.isTds),
      bookOpts: books.map((b) => ({ v: String(b.id), t: b.name })),
      icWith: Number(f.ic) === 0, icWithout: Number(f.ic) === 1, blR: Number(f.billType) === 0, blB: Number(f.billType) === 1,
      bsP: Number(f.status) === 0, bsC: Number(f.status) === 1, bsA: Number(f.status) === 2,
      lkx,
      set: {
        bookId: (e) => this.pickBook(e.target.value), date: upd('date'), from: upd('from'), to: upd('to'), hsn: upd('hsn'), remark: upd('remark'), intPer: upd('intPer'), intDays: upd('intDays'),
        gstPct: (e) => this.setState({ f: { ...this.state.f, gstPct: e.target.value } }, () => (this.state.f.typed ? this.setState({ f: { ...this.state.f, ...this.taxes(this.n(this.state.f.taxable), true) } }) : this.footer())),
        taxable: (e) => { const v = e.target.value; const t = this.n(v); this.setState({ f: { ...this.state.f, ...(t > 0 ? this.taxes(t, true) : { taxable: v, cgst: '0.00', sgst: '0.00', igst: '0.00', tax: '0.00', amount: '0.00' }), taxable: v, typed: true } }); },
        icWith: () => this.setState({ f: { ...f, ic: 0 } }), icWithout: () => this.setState({ f: { ...f, ic: 1 } }),
        blR: () => this.setState({ f: { ...f, billType: 0 } }), blB: () => this.setState({ f: { ...f, billType: 1 } }),
        bsP: () => this.setState({ f: { ...f, status: 0 } }), bsC: () => this.setState({ f: { ...f, status: 1 } }), bsA: () => this.setState({ f: { ...f, status: 2 } }),
        onlyReceipt: () => this.setState({ f: { ...f, onlyReceipt: !f.onlyReceipt } }),
        party: (r) => this.setState({ f: { ...this.state.f, partyId: r ? String(r.id) : '' } }, () => this.footer()),
        broker: (r) => this.setState({ f: { ...this.state.f, brokerId: r ? String(r.id) : '' } }),
        lpc: (r) => this.setState({ f: { ...this.state.f, lpcAccountId: r ? String(r.id) : '' } })
      },
      act: {
        getData: () => this.getData(), save: () => this.save(), del: () => this.del(), clear: () => this.pickBook(f.bookId),
        first: () => this.nav('first'), prev: () => this.nav('prev'), next: () => this.nav('next'), last: () => this.nav('last'),
        records: () => this.records(), print: () => this.print(), tds: () => this.openTds(), delTds: () => this.delTds(), excel: () => this.excel()
      },
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'tag t-red' : 'muted',
      heads: COLS.map((c) => ({ l: c[1], c: ['n', 'i', 'q', 'e'].includes(c[2]) ? 'r' : '' })), rows, foot, flt,
      dlg: st.dlg, recTitle: 'Interest debit notes',
      rl: { from: st.rl.from || f.from, to: st.rl.to || f.to, setFrom: (v) => this.setState({ rl: { ...this.state.rl, from: v } }), setTo: (v) => this.setState({ rl: { ...this.state.rl, to: v } }), load: () => this.records(),
        rows: (st.rl.rows || []).map((x) => ({ number: x.number, date: this.dmy(x.date), party: x.party, amount: inr(x.amount), open: () => this.openNote(x.id) })), count: (st.rl.rows || []).length + ' voucher(s)', close: () => this.setState({ dlg: {} }) },
      td: { gross: td.gross || '', accountId: td.accountId || '', sectionId: td.sectionId || '', pct: td.pct || '', sur: td.sur || '', cess: td.cess || '', amt: td.amt || '', msg: td.msg || '',
        setGross: tdu('gross', true), setPct: tdu('pct', true), setSur: tdu('sur', true), setCess: tdu('cess', true), setAmt: tdu('amt'),
        pickAcc: (r) => this.setState({ td: { ...this.state.td, accountId: r ? String(r.id) : '' } }),
        setSection: (e) => { const v = e.target.value; const s = lkx.tdsSections.find((x) => x.v === v); this.setState({ td: this.tdsCalc({ ...this.state.td, sectionId: v, section: s ? s.l : '', ...(s ? { pct: String(s.rate || 0), sur: '0', cess: '0' } : {}) }) }); },
        ok: () => this.tdsOk(), close: () => this.setState({ dlg: {} }) }
    };
  }
}

/* ----- view ----- */
class AutoDebitNoteView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="adn" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`} style={{"height":"100vh"}}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.dnHref}>
                Debit notes
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                Interest debit notes
              </span>
            </div>
          </header>
          <div className="tb" role="toolbar" aria-label="Tools">
            <button className="btn sm" type="button" onClick={v.act?.first} title="First" aria-label="First">
              ⏮
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.prev} title="Previous" aria-label="Previous">
              ◀
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.next} title="Next" aria-label="Next">
              ▶
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.last} title="Last" aria-label="Last">
              ⏭
            </button>
            {' '}
            <span className="sep" />
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.records}>
              Show Records
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.print}>
              Print
            </button>
            {' '}
            {v.showTds ? (
              <>
                <button className="btn sm" type="button" onClick={v.act?.tds}>
                  TDS Details
                </button>
                <button className="btn sm" type="button" onClick={v.act?.delTds}>
                  Delete TDS
                </button>
              </>
            ) : null}
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.excel}>
              Excel Export
            </button>
            {' '}
            <span className="who">
              {v.who}
            </span>
          </div>
          <div className="lay">
            <div className="f c4">
              <span>
                Book Name
              </span>
              <select className="inp" aria-label="Book Name" value={v.f?.bookId} onChange={v.set?.bookId}>
                {(v.bookOpts || []).map((o, $index) => (
                  <Fragment key={$index}>
                    <option value={o?.v}>
                      {o?.t}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            <div className="f">
              <span>
                D.Note No
              </span>
              <input className="inp" type="text" aria-label="D.Note No" value={v.f?.number} readOnly />
            </div>
            <div className="f">
              <span>
                D.Note Date
              </span>
              <DateField fid="a-date" cls="inp" value={v.f?.date} onChange={v.set?.date} aria="D.Note Date" />
            </div>
            <div className="f">
              <span>
                GST (%)
              </span>
              <input className="inp r" type="text" inputMode="decimal" aria-label="GST (%)" value={v.f?.gstPct} onChange={v.set?.gstPct} />
            </div>
            <div className="f">
              <span>
                Int (%)
              </span>
              <input className="inp r" type="text" inputMode="decimal" aria-label="Int (%)" value={v.f?.intPer} onChange={v.set?.intPer} />
            </div>
            <div className="f">
              <span>
                Int Calc Days
              </span>
              <input className="inp r" type="text" inputMode="numeric" aria-label="Int Calc Days" value={v.f?.intDays} onChange={v.set?.intDays} />
            </div>
            <div className="f">
              <span>
                Total Taxable Amt
              </span>
              <input className="inp r" type="text" inputMode="decimal" aria-label="Total Taxable Amt" value={v.f?.taxable} onChange={v.set?.taxable} readOnly={v.taxRo} />
            </div>
            <div className="f">
              <span>
                Total Tax Amt
              </span>
              <input className="inp r" type="text" aria-label="Total Tax Amt" value={v.f?.tax} readOnly />
            </div>
            <div className="f">
              <span>
                Total Tds Amt
              </span>
              <input className="inp r" type="text" aria-label="Total Tds Amt" value={v.f?.tdsAmt} readOnly />
            </div>
            <div className="f">
              <span>
                Debit Note Amt
              </span>
              <input className="inp r" type="text" aria-label="Debit Note Amt" value={v.f?.amount} readOnly />
            </div>
            <div className="f">
              <span>
                Interest Calc On
              </span>
              <div className="rg">
                <label>
                  <input type="radio" name="ic" checked={v.icWith} onChange={v.set?.icWith} />
                  {" With GST"}
                </label>
                <label>
                  <input type="radio" name="ic" checked={v.icWithout} onChange={v.set?.icWithout} />
                  {" Without GST"}
                </label>
              </div>
            </div>
            <div className="f">
              <span>
                Bill List On
              </span>
              <div className="rg">
                <label>
                  <input type="radio" name="bl" checked={v.blR} onChange={v.set?.blR} />
                  {" Receipt Wise"}
                </label>
                <label>
                  <input type="radio" name="bl" checked={v.blB} onChange={v.set?.blB} />
                  {" Bill Wise"}
                </label>
              </div>
            </div>
            <div className="f">
              <span>
                Bill Status On
              </span>
              <div className="rg">
                <label>
                  <input type="radio" name="bs" checked={v.bsP} onChange={v.set?.bsP} />
                  {" Pending"}
                </label>
                <label>
                  <input type="radio" name="bs" checked={v.bsC} onChange={v.set?.bsC} />
                  {" Clear"}
                </label>
                <label>
                  <input type="radio" name="bs" checked={v.bsA} onChange={v.set?.bsA} />
                  {" All"}
                </label>
                <label>
                  <input type="checkbox" checked={v.f?.onlyReceipt} onChange={v.set?.onlyReceipt} />
                  {" Only receipts"}
                </label>
              </div>
            </div>
            <div className="f">
              <span>
                From Date
              </span>
              <DateField fid="a-from" cls="inp" value={v.f?.from} onChange={v.set?.from} aria="From Date" />
            </div>
            <div className="f">
              <span>
                To Date
              </span>
              <DateField fid="a-to" cls="inp" value={v.f?.to} onChange={v.set?.to} aria="To Date" />
            </div>
            <div className="f">
              <span>
                CGST
              </span>
              <input className="inp r" type="text" aria-label="CGST" value={v.f?.cgst} readOnly />
            </div>
            <div className="f">
              <span>
                SGST
              </span>
              <input className="inp r" type="text" aria-label="SGST" value={v.f?.sgst} readOnly />
            </div>
            <div className="f">
              <span>
                IGST
              </span>
              <input className="inp r" type="text" aria-label="IGST" value={v.f?.igst} readOnly />
            </div>
            <div className="f c2">
              <span>
                HSN Code
              </span>
              <input className="inp" type="text" aria-label="HSN Code" value={v.f?.hsn} onChange={v.set?.hsn} />
            </div>
            <div className="f c2">
              <span>
                Party
              </span>
              <Lookup fid="a-party" cls="inp" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.set?.party} ph="Party" noun="party" disabled={v.ro} />
            </div>
            <div className="bt c2">
              <button className="btn" type="button" onClick={v.act?.getData} disabled={v.busy}>
                Get Data
              </button>
              <button className="btn pr" type="button" onClick={v.act?.save} disabled={v.busy}>
                Save (F2)
              </button>
            </div>
            <div className="f c3">
              <span>
                Remark
              </span>
              <input className="inp" type="text" aria-label="Remark" value={v.f?.remark} onChange={v.set?.remark} />
            </div>
            <div className="f c2">
              <span>
                Broker
              </span>
              <Lookup fid="a-broker" cls="inp" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.set?.broker} ph="Broker" noun="broker" />
            </div>
            <div className="f c2">
              <span>
                LPC Account
              </span>
              <Lookup fid="a-lpc" cls="inp" rows={v.lkx?.lpc} cols={v.lkx?.lpcCols} value={v.f?.lpcAccountId} onPick={v.set?.lpc} ph="LPC Account" noun="account" />
            </div>
            <div className="bt c2">
              <button className="btn no" type="button" onClick={v.act?.del} disabled={v.busy}>
                Delete
              </button>
              <button className="btn" type="button" onClick={v.act?.clear}>
                Clear
              </button>
            </div>
          </div>
          {v.hasNote ? (
            <>
              <div className="note2" role="status">
                <span className={v.noteCls}>
                  {v.note}
                </span>
              </div>
            </>
          ) : null}
          <div className="ttl">
            Bill Detail
          </div>
          <div className="eg">
            <table>
              <thead>
                <tr>
                  {(v.heads || []).map((h, $index) => (
                    <Fragment key={$index}>
                      <th className={h?.c}>
                        {h?.l}
                      </th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="flt">
                  {(v.flt || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <td>
                        {x?.on ? (
                          <>
                            <input type="text" size="3" aria-label={x?.l} value={x?.v} onChange={x?.set} />
                          </>
                        ) : null}
                      </td>
                    </Fragment>
                  ))}
                </tr>
                {(v.rows || []).map((r, $index) => (
                  <Fragment key={$index}>
                    <tr className={r?.rc}>
                      {(r?.cells || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <td className={c?.c}>
                            {c?.chk ? (
                              <>
                                <input type="checkbox" aria-label="Select" checked={c?.v} onChange={c?.on} />
                              </>
                            ) : null}
                            {c?.txt ? (
                              <>
                                {c?.v}
                              </>
                            ) : null}
                            {c?.inp ? (
                              <>
                                <input className="ci" type="text" inputMode="decimal" aria-label={c?.l} value={c?.v} onChange={c?.on} disabled={c?.dis} />
                              </>
                            ) : null}
                          </td>
                        </Fragment>
                      ))}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  {(v.foot || []).map((t, $index) => (
                    <Fragment key={$index}>
                      <td className={t?.c}>
                        {t?.v}
                      </td>
                    </Fragment>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        {v.dlg?.records ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Record List">
                <b>
                  {v.recTitle}
                </b>
                <div style={{"display":"flex","gap":"10px","alignItems":"center"}}>
                  <span className="muted">
                    From
                  </span>
                  <DateField fid="r-from" cls="inp" value={v.rl?.from} onChange={v.rl?.setFrom} aria="From" />
                  <span className="muted">
                    To
                  </span>
                  <DateField fid="r-to" cls="inp" value={v.rl?.to} onChange={v.rl?.setTo} aria="To" />
                  <button className="btn sm" type="button" onClick={v.rl?.load}>
                    Show
                  </button>
                </div>
                <div className="lst">
                  <table>
                    <thead>
                      <tr>
                        <th>
                          Voucher No
                        </th>
                        <th>
                          Date
                        </th>
                        <th>
                          Party
                        </th>
                        <th style={{"textAlign":"right"}}>
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(v.rl?.rows || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <tr onClick={x?.open}>
                            <td>
                              {x?.number}
                            </td>
                            <td>
                              {x?.date}
                            </td>
                            <td>
                              {x?.party}
                            </td>
                            <td style={{"textAlign":"right"}}>
                              {x?.amount}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="act">
                  <span className="muted" style={{"marginRight":"auto"}}>
                    {v.rl?.count}
                  </span>
                  <button className="btn" type="button" onClick={v.rl?.close}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {' '}
        {v.dlg?.tds ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="T.D.S. Details">
                <b>
                  T.D.S. Details
                </b>
                <div className="f">
                  <span>
                    Gross Amount
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="Gross Amount" value={v.td?.gross} onChange={v.td?.setGross} />
                </div>
                <div className="f">
                  <span>
                    T.D.S. Account
                  </span>
                  <Lookup fid="td-a" cls="inp" rows={v.lkx?.tdsAccounts} cols={v.lkx?.lpcCols} value={v.td?.accountId} onPick={v.td?.pickAcc} ph="T.D.S. Account" noun="account" />
                </div>
                <div className="f">
                  <span>
                    T.D.S. Section
                  </span>
                  <select className="inp" aria-label="T.D.S. Section" value={v.td?.sectionId} onChange={v.td?.setSection}>
                    <option value="" />
                    {(v.lkx?.tdsSections || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div className="f">
                  <span>
                    T.D.S. (%)
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="T.D.S. (%)" value={v.td?.pct} onChange={v.td?.setPct} />
                </div>
                <div className="f">
                  <span>
                    Surcharge(%)
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="Surcharge(%)" value={v.td?.sur} onChange={v.td?.setSur} />
                </div>
                <div className="f">
                  <span>
                    Cess
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="Cess" value={v.td?.cess} onChange={v.td?.setCess} />
                </div>
                <div className="f">
                  <span>
                    Total T.D.S.
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="Total T.D.S." value={v.td?.amt} onChange={v.td?.setAmt} />
                </div>
                <div className="act">
                  <span className="muted" style={{"marginRight":"auto"}}>
                    {v.td?.msg}
                  </span>
                  <button className="btn" type="button" onClick={v.td?.close}>
                    Close
                  </button>
                  <button className="btn pr" type="button" onClick={v.td?.ok}>
                    Save
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="adn" />
        </div>
      </div>
      </>
    );
  }
}

export default function AutoDebitNote(props) {
  const theme = useTheme();
  return <AutoDebitNoteView {...props} theme={theme} />;
}
