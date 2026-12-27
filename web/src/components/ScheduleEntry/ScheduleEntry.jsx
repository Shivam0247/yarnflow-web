/* eslint-disable */
// ScheduleEntry — converted 1:1 from the YarnFlow design (ScheduleEntry.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';
import { oldEntryKeys } from '@/dc/oldKeys';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './ScheduleEntry.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Dispatch schedule — the old software's FrmDispatchSchedule (trading), field for field and step for step:
 *  Book Name · Order No · Order Date / Sch. No · Sch. Date · Delivery Party · List All / Party Name · Agent · Sales Person /
 *  Supplier Name · Del Date · Credit Days / Transporter · Vehical No · Challan No · Challan Dt / Item Details /
 *  Delivery Address / Remarks / Save (F2) · Delete · Cancel · Close (Esc).
 *  1. Enter on Order No → Pending Sales Order List; the order line picked fills the header and the item.
 *  2. Enter on Purchase Id → Purchase Stock Pending List (the item's pending stock bought from the supplier's party
 *     group); the purchase line picked fills Purchase Id, Pur Inv No, Challan No / Date, Lot No, Grade, Cartton, Cops,
 *     Sch. Qty, Lr No, Box/Pallet, the transporter and vehicle, and the rate of that grade on the order.
 *  3. Save (F2) saves the schedule and the sale bill made with it (in the book's sale book).
 */
/** where Enter goes, as the old FrmDispatchSchedule (book focus settings at their default 'None'): Book → Order No;
 *  Sch. Date → Party → Supplier → Delivery Party → Agent → the grid's Grade; Transporter → Delivery Party; Del Date →
 *  Credit Days → Vehical No → Grade; Sales Person → Challan No → Challan Dt → Delivery Address → Remarks → Save; in the
 *  grid each column in turn, and Pending Sch. Qty → Remarks. */
const ENTER_MAP = JSON.stringify({
  's-bk': 's-on', 's-od': 's-no', 's-dt': 's-pt', 's-pt': 's-sp', 's-sp': 's-dp', 's-tr': 's-dp', 's-dp': 's-ag', 's-ag': 's-c-grade',
  's-dd': 's-cd', 's-cd': 's-vh', 's-vh': 's-c-grade', 's-sm': 's-ac', 's-ac': 's-acd', 's-acd': 's-da', 's-da': 's-rm', 's-rm': '@save',
  's-c-pen': 's-rm'
});
const ORDER_COLS = [
  { k: 'partyGroup', l: 'Party Group' }, { k: 'orderNo', l: 'Order Id' }, { k: 'dt', l: 'Order Date' }, { k: 'partyName', l: 'Party Name' },
  { k: 'deliveryParty', l: 'Delivery Party' }, { k: 'rateT', l: 'Rate', a: 'r' }, { k: 'creditDays', l: 'Cr Days', a: 'r' }, { k: 'itemName', l: 'Item Name' },
  { k: 'brand', l: 'Brand' }, { k: 'lotNo', l: 'Lot No' }, { k: 'ordQtyT', l: 'Sal. Ord. Qty', a: 'r', t: 'ordQty' }, { k: 'dispQtyT', l: 'Disp. Qty', a: 'r', t: 'dispQty' },
  { k: 'pendingT', l: 'Pending Qty', a: 'r', t: 'pending' }, { k: 'grade', l: 'Grd Rmk' }, { k: 'broker', l: 'Broker' }, { k: 'remark', l: 'Remark' },
  { k: 'status', l: 'Status' }, { k: 'brkPctT', l: 'Brokrage Rs(%)', a: 'r' }, { k: 'brkKgT', l: 'Brokrage (Kg)', a: 'r' }, { k: 'supplier', l: 'Purchase Party' }
];
const STOCK_COLS = [
  { k: 'purchaseId', l: 'Purchase Id' }, { k: 'dt', l: 'Purchase Date' }, { k: 'invNo', l: 'Pur Inv No' }, { k: 'challanNo', l: 'Challan No' },
  { k: 'chDt', l: 'Challan Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'itemName', l: 'Item Name' }, { k: 'brand', l: 'Brand' }, { k: 'lot', l: 'Lot No' },
  { k: 'grade', l: 'Grade' }, { k: 'cops', l: 'Cops', a: 'r' }, { k: 'purQtyT', l: 'Pur. Qty', a: 'r', t: 'purQty' }, { k: 'dispQtyT', l: 'Dis. Qty', a: 'r', t: 'dispQty' },
  { k: 'pendingQtyT', l: 'Pending Qty', a: 'r', t: 'pendingQty' }, { k: 'pendingBox', l: 'Pending Box', a: 'r', t: 'pendingBox', d: 0 }, { k: 'rateT', l: 'Pur Rate', a: 'r' },
  { k: 'avgRate', l: 'Avg Rate', a: 'r' }, { k: 'godown', l: 'Godown' }, { k: 'transporter', l: 'Transpoter' }, { k: 'deliveryParty', l: 'Delivery Party' },
  { k: 'supplier', l: 'Supplier Name' }, { k: 'lrNo', l: 'Pur Lr No' }, { k: 'company', l: 'Company Name' }, { k: 'vehicleNo', l: 'Vehical No' }, { k: 'lock', l: 'Is Lock' }
];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { f: this.blank(), ln: this.blankLine(), note: '', err: false, busy: false, pl: null, cs: null }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  isView() { return this.props.mode === 'view'; }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  blank() { return { bookId: '', number: '', date: this.today(), orderNo: '', orderDate: '', orderLineId: null, orderVoucherId: null, deliveryPartyId: '', listAll: false, partyId: '', brokerId: '', salesPersonId: '', millId: '', delDate: '', creditDays: '', transporterId: '', vehicleNo: '', actChallanNo: '', actChallanDate: '', deliveryAddress: '', remark: '' }; }
  blankLine() { return { itemId: null, itemCode: '', itemName: '', brand: '', lotNo: '', hsn: '', purchaseRef: '', purchaseInvNo: '', challanNo: '', challanDate: '', unit: '', grade: '', ordQty: '', salQty: '', pending: 0, rate: '', pcs: '', qty: '', lrNo: '', remark1: '', boxType: '', cops: '', stockLineId: null, gstRate: '', rb: null, ordLot: '', godownId: null }; }

  componentDidMount() {
    try { const b = JSON.parse(window.localStorage.getItem('yf-back') || 'null'); if (b && b.href) this.setState({ back: b }); } catch (e) {}
    try { const fl = window.localStorage.getItem('yf-flash'); if (fl) { window.localStorage.removeItem('yf-flash'); this.setState({ note: fl }); } } catch (e) {}
    this.onKeys = (e) => this.globalKey(e);
    try { window.addEventListener('keydown', this.onKeys); } catch (e) {}
    this.init();
    if (!this.isView()) { setTimeout(() => { const el = document.getElementById('s-on'); if (el) el.focus(); }, 300); return; }
    const rd = () => { try { const raw = window.localStorage.getItem('yf-view-ds'); if (raw && raw !== this._raw) { this._raw = raw; this.openRec(JSON.parse(raw)); } } catch (e) {} };
    this._rd = rd; rd(); this._iv = setInterval(rd, 700);
    try { window.addEventListener('storage', rd); window.addEventListener('focus', rd); } catch (e) {}
  }
  componentDidUpdate() { this.loadCredit(); }
  componentWillUnmount() { clearInterval(this._iv); try { window.removeEventListener('keydown', this.onKeys); window.removeEventListener('storage', this._rd); window.removeEventListener('focus', this._rd); } catch (e) {} }

  async init() {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups();
      let keep = ''; try { keep = window.localStorage.getItem('yf-ds-book') || ''; window.localStorage.removeItem('yf-ds-book'); } catch (e) {}
      const book = (keep && lk.books.find((b) => String(b.id) === keep)) || lk.books.find((b) => b.voucherType === 'DISPATCH_SCHEDULE' && b.isDefault) || lk.books.find((b) => b.voucherType === 'DISPATCH_SCHEDULE');
      const f = this.state.f;
      this.setState({ lk, f: { ...f, bookId: f.bookId || (book ? String(book.id) : '') } });
      if (!this.isView()) this.peekNumber(book ? book.id : null);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async peekNumber(bookId) {
    const api = this.api(); if (!api) return;
    try { const nx = await api.get('/vouchers/dispatch-schedules/next-number', bookId ? { bookId } : undefined); this.setState({ nextNo: nx.number }); } catch (e) {}
  }
  async openRec(rec) {
    const api = this.api(); if (!api || !rec || !rec.id) return;
    try { const d = await api.get('/vouchers/dispatch-schedules/' + rec.id); this.fill(d); this.navList().then(() => this.setState({ navT: Date.now() })).catch(() => {}); } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** the old Dispatch Schedule Show Record List (FrmPendingPurOrder, DisSchChallan_ShowList) */
  /** the register (Show Records) */
  regPage() { return 'DispatchScheduleList' + this.sfx() + '.dc.html'; }
  /** where |< < > >| looks and opens */
  navSpec() { return { slug: 'dispatch-schedules', view: 'yf-view-ds', viewPage: 'DispatchScheduleView' }; }

  /* ------------------------------------- |< < > >| through the records of the book chosen on the screen (old bar) */
  openId(id, no) {
    const S = this.navSpec();
    try { window.localStorage.setItem(S.view, JSON.stringify({ t: Date.now(), id, no })); } catch (e) {}
    if (this.isView()) { this._raw = null; this._rd && this._rd(); } else this.go(S.viewPage + this.sfx() + '.dc.html');
  }
  async navList() {
    const api = this.api(); const S = this.navSpec(); const bookId = String(this.state.f.bookId || '');
    if (!api) return [];
    if (this._nav && this._nav.bookId === bookId && Date.now() - this._nav.t < 60000) return this._nav.list;
    const r = await api.get('/vouchers/' + S.slug, { view: 'nav', bookId: bookId || undefined, pageSize: 100000 });
    const list = (r.data || []).map((x) => ({ id: x.id, number: x.number, date: String(x.date).slice(0, 10) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.number).localeCompare(String(b.number), 'en', { numeric: true }) || a.id - b.id));
    this._nav = { bookId, t: Date.now(), list };
    return list;
  }
  async navGo(to) {
    const api = this.api(); if (!api) return;
    try {
      const list = await this.navList(); if (!list.length) return;
      const cur = this.state.doc ? list.findIndex((x) => x.id === this.state.doc.id) : -1;
      const i = to === 'first' ? 0 : to === 'last' ? list.length - 1 : to === 'prev' ? (cur < 0 ? list.length - 1 : cur - 1) : cur < 0 ? -1 : cur + 1;
      if (i < 0 || i >= list.length) { this.setState({ note: to === 'next' ? 'This is the last one of the book' : 'This is the first one of the book', err: false }); return; }
      this.openId(list[i].id, list[i].number);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** Alt+H (the register, as Show Records), Ctrl+Home / PgUp / PgDn / End; true when the key was taken */
  srKey(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyH' || e.key === 'h' || e.key === 'H')) { e.preventDefault(); this.go(this.regPage()); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const to = { Home: 'first', PageUp: 'prev', PageDown: 'next', End: 'last' }[e.key];
      if (to) { e.preventDefault(); this.navGo(to); return true; }
    }
    return false;
  }
  srVals() {
    const st = this.state; const f = st.f;
    const nv = this._nav && this._nav.bookId === String(f.bookId || '') ? this._nav.list : null;
    const at = nv && st.doc ? nv.findIndex((x) => x.id === st.doc.id) : -1;
    return { nav: { first: () => this.navGo('first'), prev: () => this.navGo('prev'), next: () => this.navGo('next'), last: () => this.navGo('last'), off: !this.api(),
      pos: at >= 0 ? (at + 1).toLocaleString('en-IN') + ' / ' + nv.length.toLocaleString('en-IN') : st.doc ? '' : 'New' } };
  }


  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  fill(d) {
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    const x = d.extra || {}; const l = (d.lines || [])[0] || {}; const lx = l.extra || {};
    this.setState({
      doc: d, pl: null,
      f: { bookId: s(d.bookId), number: s(d.number), date: this.dmy(d.date), orderNo: s(d.refNo), orderDate: this.dmy(d.refDate), orderLineId: l.sourceLineId || null, orderVoucherId: null,
        deliveryPartyId: s(d.deliveryPartyId), listAll: false, partyId: s(d.partyId), brokerId: s(d.brokerId), salesPersonId: s(d.salesPersonId), millId: s(d.millId),
        delDate: this.dmy(d.expDeliveryDate), creditDays: s(d.creditDays), transporterId: s(d.transporterId), vehicleNo: s(d.vehicleNo),
        actChallanNo: s(x.actChallanNo), actChallanDate: this.dmy(x.actChallanDate), deliveryAddress: s(d.deliveryAddress), remark: s(d.remark) },
      ln: { itemId: l.itemId || null, itemCode: s(l.itemCode), itemName: s(l.itemName || l.description), brand: s(l.brand), lotNo: s(l.lotNo), hsn: s(l.hsn),
        purchaseRef: s(l.purchaseRef), purchaseInvNo: s(l.purchaseInvNo), challanNo: s(l.challanNo), challanDate: this.dmy(l.challanDate), unit: s(l.unit), grade: s(l.grade),
        ordQty: s(lx.ordQty), salQty: '', pending: Number(lx.ordQty) || 0, rate: s(l.rate), pcs: Number(l.pcs) ? s(l.pcs) : '', qty: s(l.qty), lrNo: s(l.lrNo), remark1: s(l.remark1),
        boxType: s(lx.boxType), cops: Number(l.cops) ? s(l.cops) : '', stockLineId: l.stockLineId || null, gstRate: s(l.gstRate), rb: null, ordLot: '', godownId: l.godownId || null,
        // pending before this schedule = what is pending now + what this schedule takes (for Pending Sch. Qty)
        base: l.pendingQty != null ? null : null }
    });
    this.loadBill(d.id);
  }
  async loadBill(id) {
    const api = this.api(); if (!api) return;
    try { const r = await api.get('/vouchers/dispatch-schedules/' + id + '/related'); const b = Array.isArray(r) ? r.find((x) => x.type === 'SALE_BILL') : null; this.setState({ bill: b || null }); } catch (e) {}
  }

  /* ---------------------------------------------------------------- dropdown lists, built once per lookups */
  lkx(live, lk) {
    const bookId = this.state && this.state.f ? String(this.state.f.bookId || '') : '';
    const k = this._lkx; if (k && k.lk === lk && k.live === live && k.bookId === bookId) return k.v;
    const api = this.api();
    // the old lists (FrmDispatchSchedule_Load / Clear / GetDeliveryParty):
    //  Party Name — parties (P_Type Party) of group 5 (Sundry Debtors) and the groups under it;
    //  Delivery Party — parties and delivery parties of the book's account groups (DISPATCH SCHEDULE: 27; all when none),
    //    only those of the party's group (P_MtryCode) unless List All is ticked;
    //  Supplier Name — every party; Transporter — the transport parties; Sales Person — BrokerMst SALEPERSON
    const bk = live && bookId ? (lk.books || []).find((b) => String(b.id) === bookId) : null;
    const ag = bk && bk.accountGroups && bk.accountGroups.length ? new Set(bk.accountGroups) : null;
    const kids = new Map(); for (const g of live ? lk.accountGroups || [] : []) { if (g.parentId == null) continue; const a = kids.get(g.parentId); if (a) a.push(g.id); else kids.set(g.parentId, [g.id]); }
    const g5 = new Set([5]); { const st = [5]; while (st.length) for (const c of kids.get(st.pop()) || []) if (!g5.has(c)) { g5.add(c); st.push(c); } }
    const pt = (a) => String(a.partyType || (['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind) ? '' : 'Party')).toLowerCase();
    const acc = (live ? lk.ledgers || [] : []).filter((a) => pt(a));
    const v = {
      partyCols: api ? api.partyCols('order') : [{ k: 'name', l: 'Party Name', w: 260 }],
      millCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      personCols: [{ k: 'name', l: 'Name', w: 240 }, { k: 'code', l: 'Code', w: 96 }, { k: 'phone', l: 'Phone', w: 130 }, { k: 'city', l: 'City', w: 120 }],
      transCols: [{ k: 'name', l: 'Transporter', w: 250 }, { k: 'transporterId', l: 'Transporter ID', w: 150 }, { k: 'gstin', l: 'GST No', w: 150 }, { k: 'mobile', l: 'Mobile', w: 120 }],
      vehCols: [{ k: 'number', l: 'Vehical No', w: 180 }],
      parties: acc.filter((a) => pt(a) === 'party' && g5.has(a.groupId)),
      allParties: acc.filter((a) => (pt(a) === 'party' || pt(a) === 'delparty') && (!ag || ag.has(a.groupId))),
      suppliers: acc,
      brokers: live ? lk.brokers || [] : [], salesPersons: live ? (lk.salesPersons || []).filter((p) => p.role === 'SALES_PERSON') : [], transporters: live ? lk.transporters || [] : [],
      vehicles: live ? (lk.vehicles || []).filter((x) => x.number) : [], grades: live ? lk.grades || [] : []
    };
    v.at = new Map((live ? lk.ledgers || [] : []).map((c) => [String(c.id), c]));
    v.vehBy = new Map(v.vehicles.map((x) => [String(x.number).trim().toUpperCase(), x]));
    v.gradeBy = new Map(v.grades.map((g) => [String(g.name).trim().toLowerCase(), g]));
    v.itemAt = new Map((live ? lk.items || [] : []).map((i) => [i.id, i]));
    this._lkx = { lk, live, bookId, v }; return v;
  }
  L() { return this.lkx(!!this.api() && !!this.state.lk, this.state.lk || {}); }
  /** delivery parties: those of the party's group (old P_MtryCode), every one with List All */
  delParties(L) {
    const f = this.state.f; const p = L.at.get(String(f.partyId));
    const cur = f.deliveryPartyId ? String(f.deliveryPartyId) : '';
    const key = (f.listAll || !p || !p.partyGroupId ? 'all' : p.partyGroupId) + '|' + cur;
    if (this._dp && this._dp.key === key && this._dp.L === L) return this._dp.rows;
    let rows = key.startsWith('all|') ? L.allParties : L.allParties.filter((a) => a.partyGroupId === p.partyGroupId);
    // the delivery party the order (or the saved schedule) names stays in the list, so it shows
    if (cur && !rows.some((a) => String(a.id) === cur)) { const a = L.at.get(cur); if (a) rows = [a, ...rows]; }
    this._dp = { key, L, rows }; return rows;
  }

  /* ---------------------------------------------------------------- header */
  setF(patch) { this.setState({ f: { ...this.state.f, ...patch }, note: this.state.err ? '' : this.state.note, err: false }); }
  setL(patch) { this.setState({ ln: { ...this.state.ln, ...patch }, note: this.state.err ? '' : this.state.note, err: false }); }
  focusId(id) { setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); if (el.select) try { el.select(); } catch (e) {} } }, 30); }

  /* ---------------------------------------------------------------- the pick lists */
  async openOrders() {
    const api = this.api(); if (!api) return;
    const iso = this.iso(this.state.f.date) || undefined;
    this.setState({ pl: { mode: 'orders', rows: [], q: '', cur: 0, msg: 'Loading…' } });
    this.focusId('pl-q');
    try {
      const r = await api.get('/dispatch-schedule/orders', { to: iso, exclude: this.state.doc ? this.state.doc.id : undefined });
      if (this.state.pl && this.state.pl.mode === 'orders') this.setState({ pl: { ...this.state.pl, rows: r.rows, msg: r.rows.length ? '' : 'No pending sales order' } });
    } catch (e) { if (this.state.pl) this.setState({ pl: { ...this.state.pl, msg: api.message(e) } }); }
  }
  async openStock() {
    const api = this.api(); if (!api) return;
    const f = this.state.f, ln = this.state.ln;
    if (!f.bookId) { this.fail('Please Select Book'); return; }
    if (!f.orderLineId || !ln.itemId) { this.fail('Please Select Order No'); this.focusId('s-on'); return; }
    if (!f.millId) { this.fail('Please Select Supplier'); this.focusId('s-sp'); return; }
    this.setState({ pl: { mode: 'stock', rows: [], q: '', cur: 0, msg: 'Loading…' } });
    this.focusId('pl-q');
    try {
      const r = await api.get('/dispatch-schedule/stock', { itemId: ln.itemId, supplierId: f.millId, exclude: this.state.doc ? this.state.doc.id : undefined });
      if (this.state.pl && this.state.pl.mode === 'stock') this.setState({ pl: { ...this.state.pl, rows: r.rows, msg: r.rows.length ? '' : 'No pending purchase stock of this item for the supplier\'s party group' } });
    } catch (e) { if (this.state.pl) this.setState({ pl: { ...this.state.pl, msg: api.message(e) } }); }
  }
  plRows() {
    const pl = this.state.pl; if (!pl) return [];
    const q = String(pl.q || '').trim().toLowerCase(); if (!q) return pl.rows;
    if (this._plq && this._plq.q === q && this._plq.src === pl.rows) return this._plq.out;
    const words = q.split(/\s+/);
    const out = pl.rows.filter((r) => { const t = Object.values(r).filter((v) => v !== null && typeof v !== 'object').join(' ').toLowerCase(); return words.every((w) => t.includes(w)); });
    this._plq = { q, src: pl.rows, out }; return out;
  }
  plKey(e) {
    const pl = this.state.pl; if (!pl) return;
    const n = this.plRows().length;
    const mv = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key];
    if (mv) { e.preventDefault(); const cur = Math.max(0, Math.min(n - 1, (pl.cur || 0) + mv)); this.setState({ pl: { ...pl, cur } }); setTimeout(() => { const el = document.querySelector('.lt tbody tr.cur'); if (el) el.scrollIntoView({ block: 'nearest' }); }, 0); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const r = this.plRows()[pl.cur || 0]; if (r) this.pick(r); return; }
  }
  pick(r) {
    const pl = this.state.pl; if (!pl) return;
    if (pl.mode === 'orders') this.pickOrder(r); else this.pickStock(r);
  }
  /** an order line picked: the old FillSalesOrderData */
  pickOrder(r) {
    const L = this.L(); const it = L.itemAt.get(r.itemId) || {};
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    const f = this.state.f;
    this.setState({
      pl: null,
      f: { ...f, orderNo: r.orderNo, orderDate: this.dmy(r.date), orderLineId: r.lineId, orderVoucherId: r.voucherId, partyId: s(r.partyId), deliveryPartyId: s(r.deliveryPartyId || r.partyId),
        brokerId: s(r.brokerId), salesPersonId: s(r.salesPersonId), millId: s(r.millId), creditDays: s(r.creditDays), deliveryAddress: s(r.deliveryAddress) || f.deliveryAddress },
      ln: { ...this.blankLine(), itemId: r.itemId, itemCode: s(it.code), itemName: s(r.itemName), brand: s(r.brand), ordLot: s(r.lotNo), lotNo: s(r.lotNo), hsn: s(r.hsn), unit: s(r.unit),
        grade: s(r.grade), ordQty: s(r.ordQty), salQty: s(r.dispQty), pending: Number(r.pending) || 0, rate: s(r.rate), qty: s(r.pending), gstRate: s(r.gstRate), rb: r.rateBreakup || null },
      note: '', err: false
    });
    this.focusId('s-no');
  }
  /** a purchase line picked: the old FillPurchaseQty */
  pickStock(r) {
    if (r.lock === 'YES') { this.setState({ pl: { ...this.state.pl, msg: '' } }); this.fail('Stock Is Lock You Can Not Select It. Please Contact To Admin'); return; }
    const ln = this.state.ln; const L = this.L();
    if (ln.ordLot && r.lot && String(ln.ordLot).trim().toUpperCase() !== String(r.lot).trim().toUpperCase()) {
      if (!window.confirm('Purchase Bill Lot No And Order Lot No Is Diff. Do You Want To Continue?\n\nOrder Lot no : ' + ln.ordLot + '\nPurchase Lot no : ' + r.lot)) return;
    }
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    // the rate of this grade on the order (Grade Wise Rate), else the order rate
    let rate = ln.rate;
    const g = r.grade ? L.gradeBy.get(String(r.grade).trim().toLowerCase()) : null;
    if (g && Array.isArray(ln.rb)) { const x = ln.rb.find((b) => String(b.SalSS_Grade) === String(g.code)); if (x && Number(x.SalSS_Rate) > 0) rate = String(Number(x.SalSS_Rate)); }
    const take = Math.min(Number(r.pendingQty) || 0, ln.pending > 0 ? ln.pending : Number(r.pendingQty) || 0);
    const cops = Number(r.cops) && Number(r.purQty) ? Math.round(Number(r.cops) * (Number(r.pendingQty) / Number(r.purQty))) : '';
    const f = this.state.f;
    const veh = r.vehicleNo ? String(r.vehicleNo) : f.vehicleNo;
    this.setState({
      pl: null,
      f: { ...f, transporterId: r.transporterId ? String(r.transporterId) : f.transporterId, vehicleNo: veh },
      ln: { ...ln, purchaseRef: s(r.purchaseId), purchaseInvNo: s(r.invNo), challanNo: s(r.challanNo), challanDate: this.dmy(r.challanDate), lotNo: s(r.lot) || ln.lotNo, brand: s(r.brand) || ln.brand,
        grade: s(r.grade) || ln.grade, pcs: Number(r.pendingBox) ? String(Math.round(Number(r.pendingBox))) : '', qty: String(Math.round(take * 1000) / 1000), lrNo: s(r.lrNo), boxType: s(r.boxType) || ln.boxType,
        cops: cops === '' ? '' : String(cops), stockLineId: r.lineId, rate, godownId: r.godownId || null },
      note: '', err: false
    });
    // old FocusedAfterChallanFormClose: the grid's Cartton column
    this.focusId('s-pcs');
  }

  /* ---------------------------------------------------------------- keys */
  globalKey(e) {
    if (this.srKey(e)) return;
    if (this.state.pl) { if (e.key === 'Escape') { e.preventDefault(); this.setState({ pl: null }); } return; }
    // old FrmDispatchSchedule_KeyDown: F2 / Ctrl+S save, Ctrl+L the party's ledger
    if (oldEntryKeys(e, { save: () => this.save(), ledgerOf: () => this.state.f.partyId, go: (h) => this.go(h), sfx: this.sfx() })) return;
    if (e.key === 'Escape') {
      if (document.querySelector('.lkp, .dfp')) return; // an open dropdown / calendar closes first
      e.preventDefault();
      // old: Esc on a schedule with no order clears it, and the second Esc closes the form (EscCount); otherwise it
      // cancels what was typed
      if (!this.state.f.orderNo && !this.state.doc) { this.escN = (this.escN || 0) + 1; if (this.escN >= 2) { this.escN = 0; this.go(this.backHref()); } else this.cancel(); }
      else { this.escN = 0; this.cancel(); }
    }
  }
  backHref() { const b = this.state.back; return b ? b.href : 'DispatchScheduleList' + this.sfx() + '.dc.html'; }

  /* ---------------------------------------------------------------- credit position of the party's group */
  creditKey() {
    const f = this.state.f; if (!f.partyId || !this.state.lk) return '';
    const p = this.L().at.get(String(f.partyId));
    return p && p.partyGroupId ? 'g' + p.partyGroupId : 'p' + f.partyId;
  }
  async loadCredit() {
    const key = this.creditKey(); const api = this.api();
    if (!api || key === this._ck) return;
    this._ck = key;
    if (!key) { this.setState({ cs: null }); return; }
    this.setState({ cs: { key, loading: true } });
    try {
      const d = key[0] === 'g' ? await api.get('/party-groups/' + key.slice(1) + '/summary', { side: 'receivable' }) : await api.get('/accounts/' + key.slice(1) + '/summary');
      if (this._ck === key) this.setState({ cs: { key, d } });
    } catch (e) { if (this._ck === key) this.setState({ cs: { key, err: api.message(e) } }); }
  }

  /* ---------------------------------------------------------------- save */
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  fail(msg) { this.setState({ note: msg, err: true }); return null; }
  body() {
    const f = this.state.f, ln = this.state.ln;
    const n = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(/,/g, '')));
    const id = (v) => (v ? Number(v) : null);
    // the checks of the old Save (BtnSave_Click), in its order and with its messages
    const api = this.api(); const fy = api && api.fy ? api.fy : null; const L = this.L();
    const bk = (((this.state.lk || {}).books) || []).find((b) => String(b.id) === String(f.bookId));
    if (!f.bookId) return this.fail('Please select Book');
    const date = this.iso(f.date);
    if (!date) return this.fail('Please Enter Proper Date');
    if (fy && fy.startDate && fy.endDate && (date < fy.startDate.slice(0, 10) || date > fy.endDate.slice(0, 10))) {
      const d = (x) => x.slice(0, 10).split('-').reverse().join('-');
      this.setState({ f: { ...f, date: this.today() } }); this.focusId('s-dt');
      return this.fail('Please Enter Date Between ' + d(fy.startDate) + ' TO ' + d(fy.endDate));
    }
    if (!f.partyId) return this.fail('Please Select Party');
    const party = L.at.get(String(f.partyId));
    // old CheckingSelectedPartyCreditLimit, when the book says so (PtyGroupLimitChecking): the party group's outstanding over its limit
    const cs = this.state.cs;
    if (bk && (bk.settings || []).includes('PtyGroupLimitChecking') && cs && cs.d && cs.key[0] === 'g') {
      const lim = Number(cs.d.creditLimit) || 0; const os = Number(cs.d.outstanding ?? cs.d.balance) || 0;
      if (lim > 0 && os > lim) return this.fail('Party Group Limit is Over.\n Please Check Party Group Credit Limit.\nParty Group Limit : ' + lim + '\nParty Group OS :' + Math.round(os * 100) / 100 + '\nDiff : ' + Math.round((os - lim) * 100) / 100);
    }
    if (party && party.status === 'BLOCKED') return this.fail('This Party is Block.\nPlease Un-Block this party for transaction.');
    if (!ln.itemId) return this.fail('Please Select Order No');
    if (!f.millId) { this.focusId('s-sp'); return this.fail('Please Select Supplier'); }
    if (f.orderDate && this.iso(f.orderDate) > date) return this.fail('Please Select Order That Is Less Then Schedule Date');
    if (!(n(ln.qty) > 0)) return this.fail('Please Enter Qty');
    if (!(n(ln.rate) > 0)) return this.fail('Rate Is Zero Please Enter Proper Rate.');
    // a schedule takes purchase stock (the book is not carton-wise): Enter on Purchase Id
    if (!ln.stockLineId && !ln.purchaseRef) return this.fail('Stock Entry Not Selected. \n  Please Select Purchase.');
    const auto = this.state.doc ? this.state.doc.number : this.state.nextNo;
    return {
      bookId: id(f.bookId), number: f.number && f.number !== auto ? f.number.trim() : undefined, date: this.iso(f.date),
      partyId: id(f.partyId), deliveryPartyId: id(f.deliveryPartyId), brokerId: id(f.brokerId), salesPersonId: id(f.salesPersonId), millId: id(f.millId),
      creditDays: n(f.creditDays), transporterId: id(f.transporterId), vehicleNo: f.vehicleNo || null, expDeliveryDate: this.iso(f.delDate),
      refNo: f.orderNo || null, refDate: this.iso(f.orderDate), deliveryAddress: f.deliveryAddress || null, remark: f.remark || null, lrNo: ln.lrNo || null,
      extra: { actChallanNo: f.actChallanNo || '', actChallanDate: this.iso(f.actChallanDate) || '' },
      lines: [{ itemId: ln.itemId, brand: ln.brand || null, lotNo: ln.lotNo || null, hsn: ln.hsn || null, grade: ln.grade || null, unit: ln.unit || undefined,
        pcs: n(ln.pcs) || 0, cops: n(ln.cops) || 0, qty: n(ln.qty), rate: n(ln.rate), gstRate: n(ln.gstRate) ?? undefined, remark1: ln.remark1 || null,
        challanNo: ln.challanNo || null, challanDate: this.iso(ln.challanDate), purchaseRef: ln.purchaseRef || null, purchaseInvNo: ln.purchaseInvNo || null, lrNo: ln.lrNo || null,
        godownId: ln.godownId || undefined, sourceLineId: f.orderLineId || undefined, stockLineId: ln.stockLineId || undefined,
        extra: { boxType: ln.boxType || '', ordQty: ln.ordQty ? String(ln.ordQty) : '' } }]
    };
  }
  async save() {
    const api = this.api(); if (!api || this.state.busy) return;
    const body = this.body(); if (!body) return;
    const doc = this.state.doc;
    this.setState({ busy: true, note: 'Saving…', err: false });
    try {
      const d = doc ? await api.put('/vouchers/dispatch-schedules/' + doc.id, body) : await api.post('/vouchers/dispatch-schedules', body);
      api.invalidate();
      // the sale bill is made in Sale Bill (party → pending challans), unless the book makes it with the schedule
      const bill = d.autoBill ? ' · Sale bill ' + d.autoBill.number : d.status === 'PENDING_APPROVAL' ? ' · waiting for approval' : '';
      const msg = (doc ? '✓ Schedule updated: ' : '✓ Scheduler Save Successfully With Schedule No. :- ') + d.number + bill;
      // as the old form (Clear → GenerateBillId → Order No): the next schedule starts at once, in the same book — after
      // a change too
      if (doc) { this.setState({ busy: false }); this.fresh(msg, d.bookId); return; }
      const f = this.state.f;
      this.setState({ busy: false, note: msg, err: false, f: { ...this.blank(), bookId: f.bookId }, ln: this.blankLine(), noOpen: false });
      this.peekNumber(f.bookId);
      this.focusId('s-on');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async remove() {
    const api = this.api(); const doc = this.state.doc;
    if (!doc) { this.cancel(); return; }
    if (!api) return;
    if (!window.confirm('Are You Sure Want To Delete Sale Entry ?')) return;
    this.setState({ busy: true });
    try { await api.del('/vouchers/dispatch-schedules/' + doc.id); api.invalidate(); this.setState({ busy: false }); this.fresh('✓ Scheduler Deleted Successfully With Schedule No. :- ' + doc.number, doc.bookId); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  /** an open schedule is left for a new one in the same book (old Clear + GenerateBillId), with a note */
  fresh(note, bookId) {
    try { if (note) window.localStorage.setItem('yf-flash', note); if (bookId) window.localStorage.setItem('yf-ds-book', String(bookId)); } catch (e) {}
    this.go('DispatchScheduleEntry' + this.sfx() + '.dc.html');
  }
  cancel() {
    // old Cancel: Clear → a new schedule, Order No (an open one is left too)
    if (this.state.doc) { this.fresh('', this.state.doc.bookId); return; }
    this.setState({ noOpen: false });
    const f = this.state.f;
    this.setState({ f: { ...this.blank(), bookId: f.bookId }, ln: this.blankLine(), note: 'Cleared', err: false });
    this.focusId('s-on');
  }

  renderVals() { const v = this.renderVals0(); const st = this.state || {}; v.bootCls = this.api() && !st.lk && !st.err ? 'booting' : ''; return v; }
  renderVals0() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const sfx = this.sfx();
    const live = !!this.api() && !!st.lk; const lk = st.lk || {};
    const L0 = this.lkx(live, lk); const L = { ...L0, delParties: this.delParties(L0) };
    const f = st.f, ln = st.ln;
    const inr = (x, d) => { const v = Number(x) || 0; const s = Math.abs(v).toFixed(d); let [i, fr] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + (fr ? '.' + fr : ''); };
    const num = (x) => Number(String(x ?? '').replace(/,/g, '')) || 0;
    const doc = st.doc; const isRec = this.isView() && !!doc;
    const STL = { PENDING_APPROVAL: 'Waiting for approval', OPEN: 'Pending', PARTIAL: 'Partly billed', COMPLETED: 'Billed', CANCELLED: 'Cancelled', LOCKED: 'Locked', REJECTED: 'Rejected' };
    const TAGC = { Pending: 'tag t-blue', 'Partly billed': 'tag t-orange', 'Waiting for approval': 'tag t-orange', Billed: 'tag t-green', Cancelled: 'tag t-red', Rejected: 'tag t-red', Locked: 'tag t-gray' };
    const stL = doc ? STL[doc.status] || doc.status : 'New';
    const party = L.at.get(String(f.partyId)); const dparty = L.at.get(String(f.deliveryPartyId));
    const addrOf = (a) => (a ? [a.name, [a.address1, a.area, a.city].filter(Boolean).join(', '), a.gstin ? 'GST ' + a.gstin : '', a.mobile ? 'Mo. ' + a.mobile : ''].filter(Boolean).join(' · ') : '—');
    const addrOpts = [...new Set([f.deliveryAddress, dparty && [dparty.address1, dparty.area, dparty.city].filter(Boolean).join(', '), dparty && dparty.oAddress, party && [party.address1, party.area, party.city].filter(Boolean).join(', ')].filter(Boolean))];

    // item line (one row, as the old schedule)
    const qty = num(ln.qty), rate = num(ln.rate);
    const has = !!ln.itemId;
    const lon = {}; ['rate', 'pcs', 'qty', 'remark1', 'boxType', 'cops'].forEach((k) => { lon[k] = (e) => this.setL({ [k]: e.target.value }); });
    const lnv = { ...ln, ordQty: ln.ordQty === '' ? '' : inr(ln.ordQty, 3), salQty: ln.salQty === '' ? '' : inr(ln.salQty, 3), qtyT: has ? inr(qty, 3) : '',
      penSch: has && ln.pending ? inr(ln.pending - qty, 3) : '', amt: has ? inr(qty * rate, 2) : '' };

    // the pick list popup
    let pl = { open: false };
    if (st.pl) {
      const ord = st.pl.mode === 'orders'; const cols = ord ? ORDER_COLS : STOCK_COLS;
      const rows = this.plRows(); const cur = Math.min(st.pl.cur || 0, Math.max(0, rows.length - 1));
      const show = rows.slice(0, 400);
      const fmt = (r) => ({ ...r, dt: this.dmy(r.date), chDt: this.dmy(r.challanDate), rateT: inr(r.rate, 2), ordQtyT: inr(r.ordQty, 3), dispQtyT: inr(r.dispQty, 3), pendingT: inr(r.pending, 3),
        purQtyT: inr(r.purQty, 3), pendingQtyT: inr(r.pendingQty, 3), brkPctT: r.brkPct ? inr(r.brkPct, 2) : '', brkKgT: r.brkKg ? inr(r.brkKg, 2) : '', avgRate: r.avgRate ? inr(r.avgRate, 2) : '' });
      const tot = {}; cols.forEach((c) => { if (c.t) tot[c.k] = rows.reduce((a, r) => a + (Number(r[c.t]) || 0), 0); });
      pl = { open: true, title: ord ? 'Pending Sales Order List' : 'Purchase Stock Pending List', sub: ord ? (rows.length + ' pending order lines') : [ln.itemName, rows.length + ' purchases'].filter(Boolean).join(' · '),
        q: st.pl.q, onQ: (e) => this.setState({ pl: { ...this.state.pl, q: e.target.value, cur: 0 } }), key: (e) => this.plKey(e),
        cols: cols.map((c) => ({ l: c.l, a: c.a || '' })),
        rows: show.map((r0, i) => { const r = fmt(r0); return { cls: (i === cur ? 'cur' : '') + (r0.lock === 'YES' ? ' lockd' : ''), pick: () => this.pick(r0), hover: () => { if ((this.state.pl.cur || 0) !== i) this.setState({ pl: { ...this.state.pl, cur: i } }); }, cells: cols.map((c) => ({ v: r[c.k] === null || r[c.k] === undefined ? '' : String(r[c.k]), a: c.a || '' })) }; }),
        foot: cols.map((c, i) => ({ v: i === 0 ? 'Total' : c.t ? inr(tot[c.k], c.d ?? 3) : '', a: c.a || '' })),
        has: rows.length > 0, none: rows.length === 0, msg: st.pl.msg || 'Nothing matches', noPick: rows.length === 0,
        ok: () => { const r = rows[cur]; if (r) this.pick(r); }, close: () => this.setState({ pl: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ pl: null }); } };
    }

    // credit position
    const cs = st.cs; let cr = { show: false };
    if (cs && f.partyId) {
      const d = cs.d || {}; const fmt0 = (x) => '₹ ' + inr(Math.round(Number(x) || 0), 0); const isG = cs.key[0] === 'g';
      const out = Number(d.outstanding ?? d.balance) || 0; const lim = Number(isG ? d.creditLimit : d.account && d.account.creditLimit) || 0;
      const pct = lim ? Math.round(Math.max(0, out) / lim * 100) : 0; const od = Number(d.overdue) || 0;
      cr = { show: true, whoL: isG ? 'Party group' : 'Party', who: isG ? (d.group ? d.group.name : '…') : party ? party.name : '', sub: isG && d.parties ? '· ' + d.parties + ' parties' : '', whoT: 'Outstanding Group Wise',
        out: cs.loading ? '…' : cs.err ? '—' : fmt0(out), lim: cs.loading ? '…' : lim ? fmt0(lim) : 'No limit', pct: cs.loading || !lim ? '' : pct + '% used',
        bar: 'width: ' + Math.min(100, pct) + '%' + (pct >= 80 ? '; background: #EF4444' : ''), limC: lim && pct >= 100 ? 'kp over' : 'kp',
        due: cs.loading ? '…' : cs.err ? cs.err : od > 0 ? fmt0(od) + ' · ' + d.maxOverdueDays + ' d late' : 'None', dueC: cs.loading || cs.err ? 'kp' : od > 0 ? 'kp due' : 'kp ok' };
    }

    const set = {}; Object.keys(this.blank()).forEach((k) => { set[k] = (e) => this.setF({ [k]: e && e.target ? e.target.value : e }); });
    const pickTo = {}; ['brokerId', 'salesPersonId', 'millId', 'transporterId', 'deliveryPartyId'].forEach((k) => { pickTo[k] = (r) => this.setF({ [k]: r ? String(r.id) : '' }); });
    const veh = f.vehicleNo ? L.vehBy.get(String(f.vehicleNo).trim().toUpperCase()) : null;
    const bill = st.bill || (doc && doc.extra && doc.extra.saleBillNo ? { number: doc.extra.saleBillNo } : null);
    return {
      theme, regHref: 'DispatchScheduleList' + sfx + '.dc.html', backHref: this.backHref(), ...this.srVals(),
      recTitle: isRec ? doc.number : 'New schedule', recTag: stL, recTagC: isRec ? TAGC[stL] || 'tag' : 'tag', isRec, billNo: bill ? bill.number : '',
      f, set, pickTo, lkx: L, ln: lnv, lon, cr, pl, addrOpts, addr: { p: addrOf(party), d: addrOf(dparty) },
      numberShown: f.number || st.nextNo || '', setNumber: (e) => this.setF({ number: e.target.value }),
      // old TxtBillNo: read-only; F3 opens it for typing; Enter opens the purchase list of the order (Sch. No → stock)
      noRO: !st.noOpen, noEnter: st.noOpen ? '' : 'keep',
      noKey: (e) => {
        if (e.key === 'F3') { e.preventDefault(); this.setState({ noOpen: true }); return; }
        if (e.key === 'Enter' && !st.noOpen && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); this.openStock(); }
      },
      enterMap: ENTER_MAP,
      setBook: (e) => { const v = e.target.value; this.setF({ bookId: v }); if (!this.state.doc) this.peekNumber(v); },
      opt: { books: live ? (lk.books || []).filter((b) => b.voucherType === 'DISPATCH_SCHEDULE').map((b) => ({ v: String(b.id), l: b.name })) : [{ v: '', l: 'DISPATCH SCHEDULE' }] },
      toggleAll: (e) => this.setF({ listAll: !!e.target.checked }),
      // old LookUpEditParty_KeyDown: on a new schedule the Delivery Party becomes the party
      pickParty: (r) => { if (!r) { this.setF({ partyId: '' }); return; } const p = { partyId: String(r.id) }; if (!this.state.doc || !this.state.f.deliveryPartyId) p.deliveryPartyId = String(r.id); this.setF(p); },
      vehId: veh ? veh.id : null, pickVehicle: (r) => this.setF({ vehicleNo: r ? r.number : '' }),
      orderKey: (e) => { if (e.key === 'Enter' || e.key === 'F4') { e.preventDefault(); e.stopPropagation(); this.openOrders(); } },
      stockKey: (e) => { if (e.key === 'Enter' || e.key === 'F4') { e.preventDefault(); e.stopPropagation(); this.openStock(); } },
      openOrders: () => this.openOrders(), openStock: () => this.openStock(), noop: () => {},
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy, saveLabel: st.busy ? 'Saving…' : 'Save',
      save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(),
      print: () => { if (doc) try { window.open('/print/dispatch-schedules/' + doc.id, '_blank'); } catch (e) {} }
    };
  }
}

/* ----- view ----- */
class ScheduleEntryView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap}>
        <div className="sbw">
          <Sidebar active="ds" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.regHref}>
                Dispatch schedule register
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                {v.recTitle}
              </span>
              <span className={v.recTagC}>
                {v.recTag}
              </span>
              {v.billNo ? (
                <>
                  <span className="tag t-green" title="Sale bill made with this schedule">
                    {"Sale bill "}{v.billNo}
                  </span>
                </>
              ) : null}
            </div>
            <div className="rnav" role="group" aria-label="Records of this book">
              <button className="nb" type="button" onClick={v.nav?.first} disabled={v.nav?.off} title="First of this book (Ctrl+Home)" aria-label="First" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 5v14M18 6l-7 6 7 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.prev} disabled={v.nav?.off} title="Previous (Ctrl+PgUp)" aria-label="Previous" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
              {' '}
              <span className="np" title="Position in the book (by date)">
                {v.nav?.pos}
              </span>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.next} disabled={v.nav?.off} title="Next (Ctrl+PgDn)" aria-label="Next" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.last} disabled={v.nav?.off} title="Last of this book (Ctrl+End)" aria-label="Last" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 5v14M6 6l7 6-7 6" />
                </svg>
              </button>
            </div>
            <DcLink className="btn gh" href={v.regHref} data-enter="skip" title="The register (Alt+H)">
              Show Records
            </DcLink>
          </header>
          <div className="body">
            <section className="ohd" aria-label="Schedule details">
              {v.cr?.show ? (
                <>
                  <div className="crd" role="status" aria-live="polite">
                    <span className="who" title={v.cr?.whoT}>
                      {v.cr?.whoL}{" "}
                      <b>
                        {v.cr?.who}
                      </b>
                      {" "}{v.cr?.sub}
                    </span>
                    <span className="kp">
                      <span>
                        Outstanding
                      </span>
                      <b>
                        {v.cr?.out}
                      </b>
                    </span>
                    <span className={v.cr?.limC}>
                      <span>
                        Credit limit
                      </span>
                      <b>
                        {v.cr?.lim}
                      </b>
                      <span className="mt" aria-hidden="true">
                        <i style={sx(v.cr?.bar)} />
                      </span>
                      <span>
                        {v.cr?.pct}
                      </span>
                    </span>
                    <span className={v.cr?.dueC}>
                      <span>
                        Due payment
                      </span>
                      <b>
                        {v.cr?.due}
                      </b>
                    </span>
                  </div>
                </>
              ) : null}
              <div className="orow s1">
                <div className="oc">
                  <label htmlFor="s-bk">
                    Book Name
                  </label>
                  <select id="s-bk" className="fi" value={v.f?.bookId} onChange={v.setBook}>
                    {(v.opt?.books || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div className="oc">
                  <label htmlFor="s-on">
                    Order No
                  </label>
                  <div className="fw pick">
                    <input id="s-on" className="fi" type="text" value={v.f?.orderNo} onChange={v.noop} placeholder="Enter → pending orders" onKeyDown={v.orderKey} onDoubleClick={v.openOrders} data-enter="keep" autoComplete="off" />
                    <button className="pb" type="button" tabIndex="-1" onClick={v.openOrders} title="Pending Sales Order List (Enter)" aria-label="Pending Sales Order List">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M4 6h16M4 12h16M4 18h10" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-od">
                    Order Date
                  </label>
                  <input id="s-od" className="fi dt" type="text" value={v.f?.orderDate} readOnly tabIndex="-1" />
                </div>
              </div>
              <div className="orow s2">
                <div className="oc">
                  <label htmlFor="s-no">
                    Sch. No
                  </label>
                  <input id="s-no" className="fi" type="text" value={v.numberShown} onChange={v.setNumber} readOnly={v.noRO} data-stop="1" onKeyDown={v.noKey} data-enter={v.noEnter} title="Enter → purchase list · F3 → type the number" />
                </div>
                <div className="oc">
                  <label htmlFor="s-dt">
                    Sch. Date
                  </label>
                  <div className="fw dtw">
                    <DateField fid="s-dt" cls="fi" value={v.f?.date} onChange={v.set?.date} aria="Sch. Date" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-dp">
                    Delivery Party
                  </label>
                  <div className="fw">
                    <Lookup fid="s-dp" cls="fi" rows={v.lkx?.delParties} cols={v.lkx?.partyCols} value={v.f?.deliveryPartyId} onPick={v.pickTo?.deliveryPartyId} ph="Delivery party" noun="party" />
                  </div>
                </div>
                <div className="oc chk">
                  <label>
                    <input type="checkbox" checked={v.f?.listAll} onChange={v.toggleAll} data-enter="skip" />
                    {" List All"}
                  </label>
                </div>
              </div>
              <div className="orow s3">
                <div className="oc">
                  <label htmlFor="s-pt">
                    Party Name
                    <i>
                      *
                    </i>
                  </label>
                  <div className="fw">
                    <Lookup fid="s-pt" cls="fi" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.pickParty} ph="Party" noun="party" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-ag">
                    Agent
                  </label>
                  <div className="fw">
                    <Lookup fid="s-ag" cls="fi" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.pickTo?.brokerId} ph="Agent" noun="agent" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-sm">
                    Sales Person
                  </label>
                  <div className="fw">
                    <Lookup fid="s-sm" cls="fi" rows={v.lkx?.salesPersons} cols={v.lkx?.personCols} value={v.f?.salesPersonId} onPick={v.pickTo?.salesPersonId} ph="Sales person" noun="sales person" />
                  </div>
                </div>
              </div>
              <div className="orow s4">
                <div className="oc">
                  <label htmlFor="s-sp">
                    Supplier Name
                  </label>
                  <div className="fw">
                    <Lookup fid="s-sp" cls="fi" rows={v.lkx?.suppliers} cols={v.lkx?.millCols} value={v.f?.millId} onPick={v.pickTo?.millId} ph="Supplier" noun="supplier" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-dd">
                    Del Date
                  </label>
                  <div className="fw dtw">
                    <DateField fid="s-dd" cls="fi" value={v.f?.delDate} onChange={v.set?.delDate} aria="Del Date" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-cd">
                    Credit Days
                  </label>
                  <input id="s-cd" className="fi r" type="text" inputMode="numeric" value={v.f?.creditDays} onChange={v.set?.creditDays} />
                </div>
              </div>
              <div className="orow s5">
                <div className="oc">
                  <label htmlFor="s-tr">
                    Transporter
                  </label>
                  <div className="fw">
                    <Lookup fid="s-tr" cls="fi" rows={v.lkx?.transporters} cols={v.lkx?.transCols} value={v.f?.transporterId} onPick={v.pickTo?.transporterId} ph="Transporter" noun="transporter" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-vh">
                    Vehical No
                  </label>
                  <div className="fw">
                    <Lookup fid="s-vh" cls="fi" rows={v.lkx?.vehicles} cols={v.lkx?.vehCols} lk="number" value={v.vehId} text={v.f?.vehicleNo} onPick={v.pickVehicle} ph="Vehical No" noun="vehicle" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="s-ac">
                    Challan No
                  </label>
                  <input id="s-ac" className="fi" type="text" value={v.f?.actChallanNo} onChange={v.set?.actChallanNo} />
                </div>
                <div className="oc">
                  <label htmlFor="s-acd">
                    Challan Dt
                  </label>
                  <div className="fw dtw">
                    <DateField fid="s-acd" cls="fi" value={v.f?.actChallanDate} onChange={v.set?.actChallanDate} aria="Challan Dt" />
                  </div>
                </div>
              </div>
            </section>
            <section className="items" aria-label="Item details">
              <div className="cap">
                <b>
                  Item Details
                </b>
              </div>
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th>
                        Item Id
                      </th>
                      <th>
                        Item Name
                      </th>
                      <th>
                        Brand
                      </th>
                      <th>
                        Lot No
                      </th>
                      <th>
                        HSN Code
                      </th>
                      <th>
                        Purchase Id
                      </th>
                      <th>
                        Pur Inv No
                      </th>
                      <th>
                        Challan No
                      </th>
                      <th>
                        Challan Date
                      </th>
                      <th>
                        Unit
                      </th>
                      <th>
                        Grade
                      </th>
                      <th className="r">
                        Ord. Qty.
                      </th>
                      <th className="r">
                        Sal. Qty.
                      </th>
                      <th className="r">
                        Rate
                      </th>
                      <th className="r">
                        Cartton
                      </th>
                      <th className="r">
                        Sch. Qty.
                      </th>
                      <th className="r">
                        Pending Sch. Qty
                      </th>
                      <th>
                        Lr No
                      </th>
                      <th>
                        Remark
                      </th>
                      <th>
                        Box/Pallet
                      </th>
                      <th className="r">
                        Cops
                      </th>
                      <th className="r">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="c">
                        {v.ln?.itemCode}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c strong">
                        {v.ln?.itemName}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.brand}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.lotNo}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.hsn}
                      </td>
                      <td>
                        <span className="gr" style={{"width":"168px"}}>
                          <input id="s-pid" className="cin" type="text" aria-label="Purchase Id" value={v.ln?.purchaseRef} onChange={v.noop} placeholder="Enter → stock" onKeyDown={v.stockKey} onDoubleClick={v.openStock} data-enter="keep" autoComplete="off" />
                          <button className="gb" type="button" tabIndex="-1" onClick={v.openStock} title="Purchase Stock Pending List (Enter)" aria-label="Purchase Stock Pending List">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                              <path d="M4 6h16M4 12h16M4 18h10" />
                            </svg>
                          </button>
                        </span>
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.purchaseInvNo}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.challanNo}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.challanDate}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.unit}
                      </td>
                      <td id="s-c-grade" tabIndex="0" data-stop="1" className="c">
                        {v.ln?.grade}
                      </td>
                      <td tabIndex="0" data-stop="1" className="r c">
                        {v.ln?.ordQty}
                      </td>
                      <td tabIndex="0" data-stop="1" className="r c">
                        {v.ln?.salQty}
                      </td>
                      <td>
                        <input id="s-rate" className="cin r" type="text" inputMode="decimal" aria-label="Rate" value={v.ln?.rate} onChange={v.lon?.rate} style={{"width":"80px"}} />
                      </td>
                      <td>
                        <input id="s-pcs" className="cin r" type="text" inputMode="numeric" aria-label="Cartton" value={v.ln?.pcs} onChange={v.lon?.pcs} style={{"width":"64px"}} />
                      </td>
                      <td>
                        <input id="s-qty" className="cin r" type="text" inputMode="decimal" aria-label="Sch. Qty." value={v.ln?.qty} onChange={v.lon?.qty} style={{"width":"90px"}} />
                      </td>
                      <td id="s-c-pen" tabIndex="0" data-stop="1" className="r c">
                        {v.ln?.penSch}
                      </td>
                      <td tabIndex="0" data-stop="1" className="c">
                        {v.ln?.lrNo}
                      </td>
                      <td>
                        <input className="cin" type="text" aria-label="Remark" value={v.ln?.remark1} onChange={v.lon?.remark1} style={{"width":"120px"}} />
                      </td>
                      <td>
                        <select className="cin" aria-label="Box/Pallet" value={v.ln?.boxType} onChange={v.lon?.boxType} style={{"width":"96px"}}>
                          <option value="" />
                          <option value="CARTTON">
                            CARTTON
                          </option>
                          <option value="PALLET">
                            PALLET
                          </option>
                        </select>
                      </td>
                      <td>
                        <input className="cin r" type="text" inputMode="numeric" aria-label="Cops" value={v.ln?.cops} onChange={v.lon?.cops} style={{"width":"60px"}} />
                      </td>
                      <td tabIndex="0" data-stop="1" className="r strong">
                        {v.ln?.amt}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      <td>
                        Total
                      </td>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td className="r">
                        {v.ln?.ordQty}
                      </td>
                      <td className="r">
                        {v.ln?.salQty}
                      </td>
                      <td />
                      <td className="r">
                        {v.ln?.pcs}
                      </td>
                      <td className="r">
                        {v.ln?.qtyT}
                      </td>
                      <td className="r">
                        {v.ln?.penSch}
                      </td>
                      <td />
                      <td />
                      <td />
                      <td className="r">
                        {v.ln?.cops}
                      </td>
                      <td className="r">
                        {v.ln?.amt}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
            <section className="sft" aria-label="Delivery and remarks">
              <div className="oc">
                <label htmlFor="s-da">
                  Delivery Address
                </label>
                <input id="s-da" className="fi" type="text" list="s-dal" value={v.f?.deliveryAddress} onChange={v.set?.deliveryAddress} />
                <datalist id="s-dal">
                  {(v.addrOpts || []).map((a, $index) => (
                    <Fragment key={$index}>
                      <option value={a} />
                    </Fragment>
                  ))}
                </datalist>
              </div>
              <div className="oc">
                <label htmlFor="s-rm">
                  Remarks
                </label>
                <input id="s-rm" className="fi" type="text" value={v.f?.remark} onChange={v.set?.remark} />
              </div>
            </section>
          </div>
          <div className="act">
            <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
              {v.note}
            </span>
            <div style={{"flex":"1"}} />
            {v.isRec ? (
              <>
                <button className="btn" type="button" onClick={v.print} data-enter="skip">
                  Print
                </button>
              </>
            ) : null}
            {' '}
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
              {v.saveLabel}{" "}
              <kbd>
                F2
              </kbd>
            </button>
            {' '}
            <button className="btn no" type="button" onClick={v.remove} disabled={v.busy} data-enter="skip">
              Delete
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.cancel} data-enter="skip">
              Cancel
            </button>
            {' '}
            <DcLink className="btn gh" href={v.backHref} data-enter="skip">
              {"Close "}
              <kbd>
                Esc
              </kbd>
            </DcLink>
          </div>
          <div className="addr">
            <span>
              {"Party: "}
              <b>
                {v.addr?.p}
              </b>
            </span>
            <span>
              {"Delivery Party: "}
              <b>
                {v.addr?.d}
              </b>
            </span>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="so" />
        </div>
        {v.pl?.open ? (
          <>
            <div className="ov" onMouseDown={v.pl?.backdrop}>
              <div className="dlg lw" role="dialog" aria-modal="true" aria-label={v.pl?.title}>
                <div className="dh">
                  <b>
                    {v.pl?.title}
                  </b>
                  <span>
                    {v.pl?.sub}
                  </span>
                  <input id="pl-q" className="fi sq" type="search" placeholder="Search party, order, item, brand, lot…" value={v.pl?.q} onChange={v.pl?.onQ} onKeyDown={v.pl?.key} autoComplete="off" />
                </div>
                <div className="db">
                  {v.pl?.has ? (
                    <>
                      <div className="tw lt">
                        <table>
                          <thead>
                            <tr>
                              {(v.pl?.cols || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  <th className={c?.a}>
                                    {c?.l}
                                  </th>
                                </Fragment>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(v.pl?.rows || []).map((r, $index) => (
                              <Fragment key={$index}>
                                <tr className={r?.cls} onClick={r?.pick} onMouseEnter={r?.hover}>
                                  {(r?.cells || []).map((x, $index) => (
                                    <Fragment key={$index}>
                                      <td className={x?.a}>
                                        {x?.v}
                                      </td>
                                    </Fragment>
                                  ))}
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              {(v.pl?.foot || []).map((x, $index) => (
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
                  {v.pl?.none ? (
                    <>
                      <div className="pempty">
                        {v.pl?.msg}
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="df">
                  <span className="muted">
                    ↑ ↓ to move · Enter to pick · Esc to close
                  </span>
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.pl?.close}>
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                  <button className="btn pr" type="button" onClick={v.pl?.ok} disabled={v.pl?.noPick}>
                    {"Select "}
                    <kbd>
                      Enter
                    </kbd>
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

export default function ScheduleEntry(props) {
  const theme = useTheme();
  return <ScheduleEntryView {...props} theme={theme} />;
}
