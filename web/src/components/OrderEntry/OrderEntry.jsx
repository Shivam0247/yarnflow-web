/* eslint-disable */
// OrderEntry — converted 1:1 from the YarnFlow design (OrderEntry.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';
import { oldEntryKeys } from '@/dc/oldKeys';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Share from '@/components/Share/Share';
import Sidebar from '@/components/Sidebar/Sidebar';
import UploadDocument from '@/components/UploadDocument/UploadDocument';

import CSS from './OrderEntry.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Sales order and purchase order entry — the old software's FrmOrderGst (one form for both), field for field:
 *  header  : Cost Center · Book Name · Ord Base (Direct / Indent Base) · Ord Mode (Local / Outstation / Export, from the party's state)
 *            S.Ord.No. (P.Ord.No.) · Date · Broker · Brokerage (kgs) · Rs (%)
 *            Party Name · Party Group · Ref Ord No
 *            Delivery Party · Credit Days · due date · Priority (A / B / C)
 *            Supplier · Sales Person · Exp. Delivery Days · Exp. Delivery Date · Process Type
 *  grid    : the trading-mode columns of the old layouts (sales order: designer default; purchase order: the
 *            saved BOK040 layout). CGST / SGST, or IGST when the party is in another state.
 *            Enter on Qty. opens the Grade Wise Rate window; Ctrl+Shift+C lists the pending orders of the item.
 *  footer  : Discount Structure · Tax Summary · Qty. · Sq.Ft/Mt/Pieces · Gross. Amt · Dis Amt · Excise · Gr. Total ·
 *            Transportation · Order Type · Amt.(Add To Net Vat) · Net Vat Amt · Add/Less · Amount.(+)(-) · Net Amount ·
 *            Remark · Terms / Save / Delete / Cancel / Close · party and delivery addresses.
 *  records : Show record (Alt+H) opens the register; |< < > >| through the book's orders (Ctrl+Home / Ctrl+PgUp /
 *            Ctrl+PgDn / Ctrl+End); Ctrl+F / F3 to open one by number.
 */
const KINDS = {
  sale: { slug: 'sales-orders', vt: 'SALES_ORDER', view: 'yf-view-so', viewPage: 'SalesOrderView', entryPage: 'SalesOrderEntry', listPage: 'SalesOrderList', reg: 'Sales order register', regNew: 'Sales Orders', noL: 'S.Ord.No.', dtL: 'S.Ord.Date.', side: ['so', 'soe'], ai: 'soe', partyErr: 'Please Select Party', ftype: 'SalOrder' },
  purchase: { slug: 'purchase-orders', vt: 'PURCHASE_ORDER', view: 'yf-view-po', viewPage: 'PurchaseOrderView', entryPage: 'PurchaseOrderEntry', listPage: 'PurchaseOrderList', reg: 'Purchase order register', regNew: 'Purchase Orders', noL: 'P.Ord.No.', dtL: 'P.Ord.Date.', side: ['po', 'poe'], ai: 'poe', partyErr: 'Please Select Party', ftype: 'PurOrder' }
};
// the old Order Type list (QuotationMst.Sal_OrderType is the position); the last two exist in older orders only
const ORDER_TYPES = ['Yarn', 'Beam', 'Spool', 'Pcs', 'Taka', 'Bag', 'Saree', 'Job'];
const DISC0 = [['', '', ''], ['', '', ''], ['', '', '']];
/** where Enter goes, as the old FrmOrderGst (book focus settings at their default 'None', the saved layout's visible
 *  items): Cost Center → Book → Bill No → Date → Party → Delivery Party → Supplier → Sales Person → Ref Ord No → Credit
 *  Days → Exp. Delivery Days → Exp. Delivery Date → the grid's Item Name; Broker → Brokerage → Rs (%) → Ref Ord No; after
 *  the grid Transportation → Order Type → Remark → Save; Amt.(Add To Net Vat) → Add/Less → Amount.(+)(-) → Net Amount →
 *  Remark. */
const GRID_ITEM = '=.items tbody tr:first-child [id$="-item"]';
const ENTER_MAP = JSON.stringify({
  'o-cc': 'o-bk', 'o-bk': 'o-no', 'o-ob': 'o-dt', 'o-om': 'o-pr', 'o-dt': 'o-pt', 'o-pt': 'o-dp|o-sp|o-sm', 'o-dp': 'o-sp|o-sm', 'o-sp': 'o-sm', 'o-sm': 'o-ref',
  'o-br': 'o-bkg', 'o-bkg': 'o-bpc', 'o-bpc': 'o-ref', 'o-pg': 'o-ref', 'o-ref': 'o-cd', 'o-cd': 'o-edd|o-edt', 'o-edd': 'o-edt', 'o-edt': GRID_ITEM, 'o-ps': GRID_ITEM,
  'o-tr': 'o-ot|o-va|o-al2', 'o-ot': 'o-rm', 'o-va': 'o-al2', 'o-al2': 'o-al', 'o-al': 'o-net', 'o-net': 'o-rm', 'o-rm': '@save'
});
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { f: this.blank(), lines: [this.blankLine()], disc: DISC0.map((d) => d.slice()), terms: {}, note: '', err: false, busy: false, cur: -1, gp: null, pd: null, tm: null };
  }
  K() { return KINDS[this.props.kind === 'purchase' ? 'purchase' : 'sale']; }
  /* old FrmOrderGst → Update Broker / Sale Person / Crdays To All Transaction (password, then Transaction From – To) */
  uaVals(isRec, doc) {
    const u = this.state.ua; const f = this.state.f || {}; const api = typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null;
    const T = { broker: ['Update Broker', 'Broker'], salesPerson: ['Update Salesperson', 'Sales person'], creditDays: ['Update Credit Days', 'Credit days'] };
    const lk = this.state.lk || {};
    const nm = (l, id) => { const x = (l || []).find((y) => String(y.id) === String(id)); return x ? x.name : ''; };
    const val = (k) => k === 'broker' ? f.brokerId : k === 'salesPerson' ? f.salesPersonId : f.creditDays;
    const shown = (k) => k === 'broker' ? nm(lk.brokers, f.brokerId) : k === 'salesPerson' ? nm(lk.salesPersons, f.salesPersonId) : String(f.creditDays || '');
    return { can: isRec && this.props.kind !== 'purchase' && !!api, open: !!u, title: u ? T[u.k][0] : '', btn: u ? T[u.k][0] : '', from: u ? u.from : '', to: u ? u.to : '', pw: u ? u.pw : '', err: u ? u.err : '',
      what: u ? T[u.k][1] + ' "' + shown(u.k) + '" goes to order ' + (doc ? doc.number : '') + ' and every challan and bill made from it in these dates.' : '',
      pick: (e) => { const k = e.target.value; if (!k) return; e.target.value = '';
        const v = val(k); const miss = { broker: 'Please Select Broker', salesPerson: 'Please Select Sales Perosn', creditDays: 'Please Enter CrDays' }[k];
        if (!v || (k === 'creditDays' && !(Number(v) > 0))) { this.setState({ note: miss, err: true }); return; }
        const t = this.today(); this.setState({ ua: { k, from: t, to: t, pw: '', err: '' } }); },
      setFrom: (e) => this.setState({ ua: { ...this.state.ua, from: e.target.value } }), setTo: (e) => this.setState({ ua: { ...this.state.ua, to: e.target.value } }), setPw: (e) => this.setState({ ua: { ...this.state.ua, pw: e.target.value } }),
      close: () => this.setState({ ua: null }),
      ok: async () => { const uu = this.state.ua; const iso = (d) => { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; };
        if (!iso(uu.from) || !iso(uu.to)) { this.setState({ ua: { ...uu, err: 'Enter the dates as dd-mm-yyyy' } }); return; }
        let ok = false; try { ok = window.confirm('Are You Sure Want To Update In All Transaction ?'); } catch (er) {} if (!ok) return;
        try { const r = await api.post('/vouchers/sales-orders/' + doc.id + '/update-all', { field: uu.k, value: Number(val(uu.k)), from: iso(uu.from), to: iso(uu.to), password: uu.pw });
          this.setState({ ua: null, note: r.message + ' (' + r.documents + ' challans / bills)', err: false }); }
        catch (er) { this.setState({ ua: { ...uu, err: api.message(er) } }); } } };
  }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  /** a new order as the old form clears it (CleareText): brokerage 0 and 0, no broker, Exp. Delivery Days 0 and the
   *  Exp. Delivery Date today, Order Type the first (Yarn), Ord Base Direct, Priority A. A sales order starts with
   *  Brokerage (kgs) 0.50. */
  blank() { const t = this.today(); return { costCenterId: '', bookId: '', number: '', date: t, brokerId: '', brokerageRate: this.props.kind === 'purchase' ? '0' : '0.50', brokeragePct: '0', partyId: '', partyGroup: '', deliveryPartyId: '', refNo: '', creditDays: '', priority: 'A', millId: '', salesPersonId: '', expDelDays: '0', expDeliveryDate: t, processType: '', orderMode: 'Direct', ordModeSet: '', transporterId: '', orderType: 'Yarn', vatAddLess: '', addLess2: '', addLess: '', remark: '', agentId: '', godownId: '', refName: '', rateInclTax: '' }; }
  blankLine() { return { itemId: null, itemName: '', brandId: null, brand: '', lotNo: '', unit: 'Kg', grade: '', pcs: '', qty: '', rate: '', discPct: '', freightPct: '', gstRate: '5', remark1: '', remark2: '', hsn: '', rb: null }; }
  isView() { return this.props.mode === 'view'; }

  componentDidMount() {
    try { const b = JSON.parse(window.localStorage.getItem('yf-back') || 'null'); if (b && b.href) this.setState({ back: b }); } catch (e) {}
    try { const fl = window.localStorage.getItem('yf-flash'); if (fl) { window.localStorage.removeItem('yf-flash'); this.setState({ note: fl }); } } catch (e) {}
    this.onKeys = (e) => this.globalKey(e);
    try { window.addEventListener('keydown', this.onKeys); } catch (e) {}
    this.init();
    if (!this.isView()) return;
    const rd = () => { try { const raw = window.localStorage.getItem(this.K().view); if (raw && raw !== this._raw) { this._raw = raw; this.openRec(JSON.parse(raw)); } } catch (e) {} };
    this._rd = rd; rd(); this._iv = setInterval(rd, 700);
    try { window.addEventListener('storage', rd); window.addEventListener('focus', rd); } catch (e) {}
  }
  componentDidUpdate() { this.loadCredit(); }
  /** credit key: the order's party group (whole group, as the old software), else the party alone */
  creditKey() {
    const f = this.state.f; if (!f.partyId || !this.state.lk) return '';
    const L = this.L();
    const pg = f.partyGroup ? L.groupBy.get(String(f.partyGroup).trim().toLowerCase()) : null;
    const p = L.at.get(String(f.partyId));
    const gid = pg ? pg.id : p && p.partyGroupId ? p.partyGroupId : null;
    return gid ? 'g' + gid : 'p' + f.partyId;
  }
  /** F7 / F8 / F9 of the old order form: what the party group still has on order, its outstanding, the broker's outstanding
   *  (from the year's start to today, sale side for a sales order and purchase side for a purchase order) */
  groupKey(k) {
    const f = this.state.f;
    const ck = this.creditKey(); const gid = ck && ck[0] === 'g' ? ck.slice(1) : '';
    const pgName = gid && this.state.lk ? ((this.state.lk.partyGroups || []).find((g) => String(g.id) === gid) || {}).name || f.partyGroup || '' : f.partyGroup || '';
    if (k === 'F9' ? !f.brokerId : !gid) { this.setState({ note: k === 'F9' ? 'Please Select Broker' : 'Please Select Party Group', err: true }); return; }
    if (k === 'F7') { try { window.localStorage.setItem('yf-reg', JSON.stringify({ key: this.props.kind === 'purchase' ? 'poreg' : 'soreg', q: pgName, show: true })); } catch (x) {} this.go('Registers' + this.sfx() + '.dc.html'); return; }
    const fy = (this.api() && this.api().fy) || {}; const t = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const q = { from: fy.startDate || t, to: t, choice: 'pending', by: 'group', types: this.props.kind === 'purchase' ? 'PUR,PURRTN,GENPUR' : 'SAL,SALRTN,GENSAL' };
    if (k === 'F8') q.partyGroups = gid; else q.brokers = String(f.brokerId);
    try { window.open('/print/outstanding?' + new URLSearchParams(q).toString(), '_blank'); } catch (x) {}
  }
  async loadCredit() {
    const key = this.creditKey(); const api = this.api();
    if (!api || key === this._ck) return;
    this._ck = key;
    if (!key) { this.setState({ cs: null }); return; }
    const side = this.props.kind === 'purchase' ? 'payable' : 'receivable';
    this.setState({ cs: { key, loading: true } });
    try {
      const d = key[0] === 'g' ? await api.get('/party-groups/' + key.slice(1) + '/summary', { side }) : await api.get('/accounts/' + key.slice(1) + '/summary');
      if (this._ck === key) this.setState({ cs: { key, d } });
    } catch (e) { if (this._ck === key) this.setState({ cs: { key, err: api.message(e) } }); }
  }
  componentWillUnmount() { clearInterval(this._iv); try { window.removeEventListener('keydown', this.onKeys); window.removeEventListener('storage', this._rd); window.removeEventListener('focus', this._rd); } catch (e) {} }

  async init() {
    const api = this.api(); if (!api) return;
    const K = this.K();
    try {
      const [lk, stock] = await Promise.all([api.lookups(), this.props.kind === 'purchase' ? api.get('/reports/stock').catch(() => ({ rows: [] })) : Promise.resolve({ rows: [] })]);
      const stk = {}; (stock.rows || []).forEach((r) => { stk[r.itemId] = (stk[r.itemId] || 0) + Number(r.qty || 0); });
      const book = lk.books.find((b) => b.voucherType === K.vt && b.isDefault) || lk.books.find((b) => b.voucherType === K.vt);
      const f = this.state.f;
      const bk = f.bookId ? lk.books.find((b) => String(b.id) === String(f.bookId)) : book;
      const cc = this.ccOf(lk, bk);
      this.setState({ lk, stk, f: { ...f, bookId: f.bookId || (book ? String(book.id) : ''), costCenterId: f.costCenterId || (cc ? String(cc.id) : ''), rateInclTax: this.state.doc ? f.rateInclTax : bk && bk.rateInclTax ? '1' : '' } });
      if (!this.isView()) this.peekNumber(book ? book.id : null);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** the cost center of a book (old Bok_CostCenter), else the default one, else the first */
  ccOf(lk, bk) {
    const list = (lk && lk.costCenters) || [];
    const code = bk && bk.costCenterCode ? String(bk.costCenterCode) : '';
    return (code && list.find((c) => String(c.legacyCode || '') === code)) || list.find((c) => c.isDefault) || list[0] || null;
  }
  /** an order saved without a cost center shows its book's */
  ccFor(bookId) { const lk = this.state.lk; if (!lk) return ''; const cc = this.ccOf(lk, (lk.books || []).find((b) => String(b.id) === String(bookId))); return cc ? String(cc.id) : ''; }
  book() { const lk = this.state.lk; const id = this.state.f.bookId; return lk && id ? (lk.books || []).find((b) => String(b.id) === String(id)) || null : null; }
  /** old validation rule <n> (ValidationMst) is on for this form */
  rule(n) { const lk = this.state.lk; const r = lk && lk.rules ? lk.rules[this.K().ftype] : null; return !!(r && r.includes(n)); }
  async peekNumber(bookId) {
    const api = this.api(); if (!api) return;
    try { const nx = await api.get('/vouchers/' + this.K().slug + '/next-number', bookId ? { bookId } : undefined); this.setState({ nextNo: nx.number }); } catch (e) {}
  }

  async openRec(rec) {
    const api = this.api();
    if (!api || !rec || !rec.id) return;
    try { const d = await api.get('/vouchers/' + this.K().slug + '/' + rec.id); this.fill(d); this.navList().then(() => this.setState({ navT: Date.now() })).catch(() => {}); } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }

  fill(d) {
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    const dmy = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '');
    const x = d.extra || {};
    const pct = d.brokerageType === 'PERCENT';
    const num = (v) => Number(v) || 0;
    // Amount (+)(-) is what is left of the add/less total once Add/Less and the net-VAT addition are taken out
    const al2 = num(x.addLess2), va = num(x.vatAddLess);
    let terms = {}; try { terms = d.terms ? JSON.parse(d.terms) : {}; } catch (e) { terms = { other: d.terms }; }
    const dl = Array.isArray(d.discounts) ? d.discounts : [];
    const disc = [0, 1, 2].map((i) => (dl[i] ? [s(dl[i].label), s(x['discPct' + (i + 1)]), s(dl[i].amount)] : ['', '', '']));
    // the old Priority (A / B / C) is kept as it was typed; orders made before this screen had none, the old default is A
    const pri = /^[ABC]$/.test(s(x.priority)) ? s(x.priority) : 'A';
    this.setState({
      doc: d, terms, disc, cur: -1,
      f: { costCenterId: s(d.costCenterId) || this.ccFor(d.bookId), bookId: s(d.bookId), number: s(d.number), date: dmy(d.date), brokerId: s(d.brokerId),
        brokerageRate: pct ? '0' : s(num(d.brokerageRate)), brokeragePct: pct ? s(d.brokerageRate) : s(x.brokeragePct) || '0',
        partyId: s(d.partyId), partyGroup: s(x.partyGroup || d.partyGroupName), deliveryPartyId: s(d.deliveryPartyId), refNo: s(d.refNo), creditDays: s(d.creditDays), priority: pri,
        millId: s(d.millId), salesPersonId: s(d.salesPersonId), expDelDays: s(num(x.expDelDays)), expDeliveryDate: dmy(d.expDeliveryDate), processType: s(d.processType),
        orderMode: d.orderMode === 'Indent Base' || d.orderMode === 'Indent' ? 'Indent Base' : 'Direct', ordModeSet: '', transporterId: s(d.transporterId), orderType: d.orderType || 'Yarn',
        vatAddLess: va ? s(va) : '', addLess2: al2 ? s(al2) : '', addLess: num(d.addLess) - al2 - va ? s(Math.round((num(d.addLess) - al2 - va) * 100) / 100) : '', remark: s(d.remark),
        agentId: s(d.agentId), godownId: s(d.godownId), refName: s(d.refName), rateInclTax: x.rateInclTax === '1' ? '1' : '' },
      lines: d.lines.map((l) => {
        const lx = l.extra || {};
        return { id: l.id, itemId: l.itemId, itemName: l.itemName || l.description || '', brandId: null, brand: s(l.brand), lotNo: s(l.lotNo), unit: l.unit === 'KG' ? 'Kg' : s(l.unit), grade: s(l.grade),
          pcs: num(l.pcs) ? s(l.pcs) : '', qty: s(l.qty), rate: s(l.rate), discPct: num(l.discPct) ? s(l.discPct) : '', freightPct: num(l.freightPct) ? s(l.freightPct) : '', gstRate: s(l.gstRate),
          remark1: s(l.remark1), remark2: s(l.remark2), hsn: s(l.hsn), rb: Array.isArray(lx.rateBreakup) ? lx.rateBreakup : null, sourceLineId: l.sourceLineId || null,
          doneQty: num(l.doneQty), pendingQty: l.pendingQty, lineStatus: l.lineStatus, saved: true };
      }).concat([this.blankLine()])
    });
  }

  /* ---------------------------------------------------------------- lists for the dropdowns (built once per lookups) */
  lkx(live, lk) {
    const k = this._lkx;
    const bookId = this.state && this.state.f ? String(this.state.f.bookId || '') : '';
    if (k && k.lk === lk && k.live === live && k.kind === this.props.kind && k.bookId === bookId) return k.v;
    const api = this.api();
    const pur = this.props.kind === 'purchase';
    const bk = live && bookId ? (lk.books || []).find((b) => String(b.id) === bookId) : null;
    // the old party lists (CreateParty / LoadGrid): Party Name — parties (P_Type Party) of the book's account groups;
    // Delivery Party — the same and the delivery parties (DelParty); Supplier — parties of group 6 and the groups under it
    const ag = bk && bk.accountGroups && bk.accountGroups.length ? new Set(bk.accountGroups) : null;
    const pt = (a) => String(a.partyType || (['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind) ? '' : 'Party')).toLowerCase();
    const acc = live ? lk.ledgers || [] : [];
    const g6 = new Set((live ? lk.accountGroups || [] : []).filter((g) => g.id === 6 || g.parentId === 6).map((g) => g.id));
    const ig = bk && bk.itemGroups && bk.itemGroups.length ? new Set(bk.itemGroups) : null;
    const igName = new Map((live ? lk.itemGroups || [] : []).map((g) => [g.id, g.name]));
    const brName = new Map((live ? lk.brands || [] : []).map((b) => [b.id, b.name]));
    const v = {
      partyCols: api ? api.partyCols('order') : [{ k: 'name', l: 'Party Name', w: 260 }],
      millCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      personCols: [{ k: 'name', l: 'Name', w: 240 }, { k: 'code', l: 'Code', w: 96 }, { k: 'phone', l: 'Phone', w: 130 }, { k: 'city', l: 'City', w: 120 }],
      groupCols: [{ k: 'name', l: 'Party Group', w: 280 }, { k: 'code', l: 'Code', w: 100 }],
      // the old Transportation list: transport parties by name (PartyMst P_Type TranParty)
      transCols: [{ k: 'name', l: 'Name', w: 300 }],
      // the old item list (GridViewItemDetail): Code · Item Name · Group · Unit Name · Purchase Rate · Sale rate · Company Name · Thikness · Hsn Code · Size · Brand · Patten
      itemCols: [{ k: 'oldId', l: 'Code', w: 93 }, { k: 'name', l: 'Item Name', w: 300 }, { k: 'groupName', l: 'Group', w: 110 }, { k: 'unitName', l: 'Unit Name', w: 70 }, { k: 'pRate', l: 'Purchase Rate', w: 96, a: 'r' }, { k: 'sRate', l: 'Sale rate', w: 80, a: 'r' }, { k: 'company', l: 'Company Name', w: 100 }, { k: 'thickness', l: 'Thikness', w: 70 }, { k: 'hsn', l: 'Hsn Code', w: 94 }, { k: 'size', l: 'Size', w: 70 }, { k: 'brandName', l: 'Brand', w: 110 }, { k: 'patten', l: 'Patten', w: 80 }],
      brandCols: [{ k: 'name', l: 'Brand', w: 240 }],
      lotCols: [{ k: 'number', l: 'Lot No', w: 160 }, { k: 'brandName', l: 'Brand', w: 180 }],
      gradeCols: [{ k: 'name', l: 'Grade', w: 220 }, { k: 'code', l: 'Code', w: 80 }],
      parties: acc.filter((a) => pt(a) === 'party' && (!ag || ag.has(a.groupId))),
      delParties: acc.filter((a) => (pt(a) === 'party' || pt(a) === 'delparty') && (!ag || ag.has(a.groupId))),
      suppliers: acc.filter((a) => pt(a) === 'party' && g6.has(a.groupId)),
      groups: live ? lk.partyGroups || [] : [],
      brokers: live ? lk.brokers || [] : [],
      // old: BrokerMst Brk_Type SALEPERSON, not blocked
      salesPersons: live ? (lk.salesPersons || []).filter((p) => p.role === 'SALES_PERSON' && !p.isBlocked) : [],
      transporters: live ? lk.transporters || [] : [],
      // old FillItemList: the book's item groups (all items when the book names none)
      items: live ? (lk.items || []).filter((i) => !i.isGeneral && (!ig || ig.has(i.groupId))).map((i) => ({ ...i, groupName: igName.get(i.groupId) || '', unitName: i.unit === 'KG' ? 'KGS' : i.unit || '', brandName: i.brandId ? brName.get(i.brandId) || '' : '', company: '', thickness: '', size: '', patten: '' })) : [],
      brands: live ? lk.brands || [] : [],
      // the old Lot No list is Order By LOT_NMBR on the old server (case-insensitive): sorted here the same way, so the first
      // lot of an item and brand is the same whatever the database's own sort order
      lots: live ? (lk.lots || []).slice().sort((a, b) => { const x = String(a.number).toUpperCase(), y = String(b.number).toUpperCase(); return x < y ? -1 : x > y ? 1 : 0; }) : [],
      grades: live ? (lk.grades || []).map((g) => ({ id: g.code, code: g.code, name: g.name })) : []
    };
    v.at = new Map((live ? lk.ledgers || [] : []).map((c) => [String(c.id), c]));
    v.itemAt = new Map(v.items.map((i) => [i.id, i]));
    v.brandAt = new Map(v.brands.map((b) => [b.id, b]));
    v.brandBy = new Map(v.brands.map((b) => [String(b.name).trim().toLowerCase(), b]));
    v.lotBy = new Map(v.lots.map((l) => [String(l.number).trim().toLowerCase(), l]));
    // Lot No list of one brand (the brand chosen on the line), built once per brand
    v.lotsOf = new Map();
    for (const l of v.lots) { if (l.brandId == null) continue; const a = v.lotsOf.get(l.brandId); if (a) a.push(l); else v.lotsOf.set(l.brandId, [l]); }
    v.gradeAt = new Map(v.grades.map((g) => [String(g.code), g]));
    v.gradeBy = new Map(v.grades.map((g) => [String(g.name).trim().toLowerCase(), g]));
    v.groupBy = new Map(v.groups.map((g) => [String(g.name).trim().toLowerCase(), g]));
    this._lkx = { lk, live, kind: this.props.kind, bookId, v };
    return v;
  }
  L() { return this.lkx(!!this.api() && !!this.state.lk, this.state.lk || {}); }

  /* ---------------------------------------------------------------- header */
  setF(patch) { this.setState({ f: { ...this.state.f, ...patch }, note: this.state.err ? '' : this.state.note, err: false }); }
  /** old SetPartyEditValues + LookUpEditParty_EditValueChanged: the party's credit days, broker, party group and sales
   *  person come from the party master (GetPartyDetails: P_CrDay, P_BrCode, P_MtryCode, SalePerCode — empty when the party
   *  has none), the delivery party becomes the party (on a purchase order the supplier too), Ord Mode follows its state */
  pickParty(p) {
    if (!p) { this.setF({ partyId: '', ordModeSet: '' }); return; }
    const sv = (x) => (x === null || x === undefined ? '' : String(x));
    const patch = { partyId: String(p.id), creditDays: sv(p.creditDays), brokerId: sv(p.brokerId), partyGroup: p.partyGroupName || '', salesPersonId: sv(p.salesPersonId), deliveryPartyId: String(p.id), ordModeSet: '' };
    if (this.props.kind === 'purchase') patch.millId = String(p.id);
    this.setF(patch);
  }
  dmyAdd(dmy, days) {
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy || ''); if (!m) return '';
    const t = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1] + days)); const z = (x) => String(x).padStart(2, '0');
    return z(t.getUTCDate()) + '-' + z(t.getUTCMonth() + 1) + '-' + t.getUTCFullYear();
  }
  dmyDiff(a, b) {
    const p = (d) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d || ''); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null; };
    const x = p(a), y = p(b); return x == null || y == null ? null : Math.round((y - x) / 86400000);
  }
  /** dd-mm-yyyy from what was typed: 5 → 05-<this month>-<year>, 5-11 → 05-11-<year>, 051126 → 05-11-2026 */
  normDate(v) {
    const t = String(v || '').trim(); if (!t) return '';
    const now = new Date(); const z = (n) => String(n).padStart(2, '0');
    let d, m, y;
    const a = t.split(/[^0-9]+/).filter(Boolean);
    if (a.length === 1 && /^\d{6}$|^\d{8}$/.test(a[0])) { d = +a[0].slice(0, 2); m = +a[0].slice(2, 4); y = +a[0].slice(4); }
    else { d = +a[0]; m = a[1] ? +a[1] : now.getMonth() + 1; y = a[2] ? +a[2] : now.getFullYear(); }
    if (y < 100) y += 2000;
    if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y > 1900)) return t;
    return z(d) + '-' + z(m) + '-' + y;
  }

  /* ---------------------------------------------------------------- item lines */
  setLine(i, patch) {
    const lines = this.state.lines.slice();
    lines[i] = { ...lines[i], ...patch };
    const last = lines[lines.length - 1];
    if (last.itemName || last.qty) lines.push(this.blankLine());
    this.setState({ lines, cur: i });
  }
  pickItem(i, r) {
    if (!r) { this.setLine(i, { itemId: null, itemName: '' }); return; }
    const l = this.state.lines[i]; const L = this.L();
    const patch = { itemId: r.id, itemName: r.name, gstRate: String(r.gstRate ?? l.gstRate), hsn: r.hsn || '', unit: r.unit === 'KG' ? 'Kg' : r.unit || l.unit };
    // old SetEditValueForItemDetail: the rate starts at the item's sale rate (purchase order: purchase rate) and then the
    // party's last order rate of the item. With a Supplier chosen the brand becomes the supplier's brand (Select
    // IsNull(P_Brand, 0) From PartyMst — none when the supplier has none); without one the line's brand stays. Then
    // FetchLotListByItemBrandWise (validation rule 64): with the item and a brand, the Lot No becomes the first lot of that
    // item and brand; with no such lot (or no brand) the Lot No is left as it was.
    patch.rate = String(Number(this.props.kind === 'purchase' ? r.pRate : r.sRate) || 0);
    const f = this.state.f;
    const sup = f.millId ? L.at.get(String(f.millId)) : null;
    let brand = l.brand ? L.brandBy.get(String(l.brand).trim().toLowerCase()) || null : null;
    if (sup) { brand = sup.brandId ? L.brandAt.get(sup.brandId) || null : null; patch.brand = brand ? brand.name : ''; }
    const first = brand ? this.lotsFor(r.id, brand.id, true)[0] : null;
    if (first) patch.lotNo = first.number;
    this.setLine(i, patch);
    const sb = sup ? brand : null;
    if (sb) this.brandDays(sb);
    this.lastRate(i, r.id);
  }
  /** the party's last order rate of the item, up to the order date (old PartyWiseLastItemRate) */
  async lastRate(i, itemId) {
    const api = this.api(); const f = this.state.f;
    if (!api || !f.partyId || !itemId) return;
    const iso = (d) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(d || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : undefined; };
    try {
      const r = await api.get('/vouchers/' + this.K().slug + '/last-rate', { partyId: f.partyId, itemId, date: iso(f.date), exceptId: this.state.doc ? this.state.doc.id : undefined });
      const l = this.state.lines[i];
      if (r && r.rate != null && l && l.itemId === itemId) this.setLine(i, { rate: String(r.rate) });
    } catch (e) {}
  }
  /** the Lot No list of a line (old LotMst: not blocked, not merged, active); with validation rule 64 and both the item
   *  and the brand known, only the lots of that item and brand (FetchLotListByItemBrandWise) */
  lotsFor(itemId, brandId, strict) {
    const L = this.L();
    if (itemId != null && brandId != null && this.rule(64)) return L.lots.filter((x) => x.itemId === itemId && x.brandId === brandId);
    return strict ? [] : L.lots;
  }
  /** old validation rules 223 (sales order) / 220 (purchase order): the order's credit days come from the brand
   *  (DescriptionMst Brand Desc_TotWstPerc) when it has some */
  brandDays(b) {
    if (!b || !(Number(b.creditDays) > 0) || !this.rule(this.props.kind === 'purchase' ? 220 : 223)) return;
    this.setF({ creditDays: String(Number(b.creditDays)) });
  }
  /** a new brand on a line: the Lot No list becomes that item and brand's lots and the first one is taken; with none the
   *  Lot No is left as it was (old RepositoryItemLookUpEditBrand_EditValueChanged → FetchLotListByItemBrandWise) */
  pickBrand(i, r) {
    const l = this.state.lines[i];
    const patch = { brand: r ? r.name : '' };
    if (r && l.itemId != null) {
      const list = this.lotsFor(l.itemId, r.id, true);
      if (list[0]) patch.lotNo = list[0].number;
    }
    this.setLine(i, patch);
    if (r) this.brandDays(r);
  }
  removeLine(i) {
    const lines = this.state.lines;
    if (i < 0 || i >= lines.length) return;
    const l = lines[i]; if (!l.itemName && !l.qty) return;
    if (!window.confirm('Are You Sure Want To Delete Selected Item?')) return;
    const nl = lines.filter((_, j) => j !== i);
    if (!nl.length || nl[nl.length - 1].itemName || nl[nl.length - 1].qty) nl.push(this.blankLine());
    this.setState({ lines: nl, cur: -1 });
  }
  rowOf(e) { const tr = e.target && e.target.closest ? e.target.closest('tr[data-row]') : null; return tr ? Number(tr.getAttribute('data-row')) : -1; }
  gridKey(e) {
    const i = this.rowOf(e); if (i < 0) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'C' || k === 'c')) { e.preventDefault(); this.openPending(i); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'Delete') { e.preventDefault(); this.removeLine(i); return; }
    if (k === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.getAttribute && e.target.getAttribute('data-col') === 'qty') {
      const l = this.state.lines[i];
      if (l && l.itemId) { e.preventDefault(); this.openGrade(i); }
    }
  }
  globalKey(e) {
    if (this.state.ud) return; // the Upload Document window handles its own keys
    // old FrmOrderGst bar: S&how Record (Alt+H), |< < > >| (Ctrl+Home / Ctrl+PgUp / Ctrl+PgDn / Ctrl+End), Serach Bill (Ctrl+F)
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyH' || e.key === 'h' || e.key === 'H')) { e.preventDefault(); this.go(this.K().listPage + this.sfx() + '.dc.html'); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const to = { Home: 'first', PageUp: 'prev', PageDown: 'next', End: 'last' }[e.key];
      if (to) { e.preventDefault(); this.navGo(to); return; }
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); this.setState({ noEdit: true }); this.focusId('o-no', true); return; }
    }
    if (e.key === 'F2') {
      if (this.state.gp) { e.preventDefault(); this.saveGrade(); return; }
      if (this.state.tm) { e.preventDefault(); this.okTerms(); return; }
    }
    // old bar buttons: F7 Groupwise Pending Order, F8 Groupwise OS (the party group's outstanding), F9 Brokerwise OS
    if (!this.state.gp && !this.state.pd && !this.state.tm && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && (e.key === 'F7' || e.key === 'F8' || e.key === 'F9')) { e.preventDefault(); this.groupKey(e.key); return; }
    // old FrmOrderGst FrmMain_KeyDown: F2 / Ctrl+S / Alt+S save, Alt+D delete, Alt+C cancel, Ctrl+L party ledger, Ctrl+P preview
    // (not while one of its windows is open: grade rates, pending orders, terms)
    if (!this.state.gp && !this.state.pd && !this.state.tm && oldEntryKeys(e, { save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(),
      print: () => window.print(), ledgerOf: () => this.state.f.partyId, go: (h) => this.go(h), sfx: this.sfx() })) return;
    if (e.key === 'Escape') {
      if (this.state.gp) { e.preventDefault(); this.closeGrade(); return; }
      if (this.state.pd) { e.preventDefault(); this.setState({ pd: null }); return; }
      if (this.state.tm) { e.preventDefault(); this.setState({ tm: null }); return; }
      // old FrmMain_KeyDown: the second Esc closes the form (EscCount)
      if (document.querySelector('.lkp, .dfp')) return;
      e.preventDefault();
      this.escN = (this.escN || 0) + 1;
      if (this.escN >= 2) { this.escN = 0; this.go(this.K().listPage + this.sfx() + '.dc.html'); }
    }
  }
  /** old DateEditBillDt_Leave: a date outside the year is refused ("Please Enter Date Between …") and goes back to today;
   *  Exp. Delivery Date moves with it (Exp. Delivery Days) */
  setDate(v) {
    const api = this.api(); const fy = api && api.fy ? api.fy : null;
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(v || ''));
    if (m && fy && fy.startDate && fy.endDate) {
      const iso = m[3] + '-' + m[2] + '-' + m[1];
      if (iso < fy.startDate || iso > fy.endDate) {
        const d = (x) => x.slice(0, 10).split('-').reverse().join('-');
        this.setState({ note: 'Please Enter Date Between ' + d(fy.startDate) + ' TO ' + d(fy.endDate), err: true });
        v = this.today();
        this.focusId('o-dt');
      }
    }
    const p = { date: v }; const n = String(this.state.f.expDelDays || '').trim();
    if (/^\d+$/.test(n) && /^\d{2}-\d{2}-\d{4}$/.test(v)) p.expDeliveryDate = this.dmyAdd(v, Number(n));
    this.setState({ f: { ...this.state.f, ...p } });
  }
  /** old TxtBillNo_KeyDown: F3 lets an order number be typed, Enter opens that order */
  noKey(e) {
    if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); this.setState({ noEdit: true }); this.focusId('o-no', true); return; }
    if (e.key !== 'Enter' || !this.state.noEdit) return;
    e.preventDefault(); e.stopPropagation();
    this.openByNumber();
  }
  /** open a saved order of this screen (the view page shows it) */
  openId(id, no) {
    const K = this.K();
    try { window.localStorage.setItem(K.view, JSON.stringify({ t: Date.now(), id, no })); } catch (e) {}
    if (this.isView()) { this._raw = null; this._rd && this._rd(); } else this.go(K.viewPage + this.sfx() + '.dc.html');
  }

  /* -------------------------------- |< < > >| through the orders of the book chosen on the screen (old bar) */
  /** |< < > >|: the book's orders of the year, oldest first */
  async navList() {
    const api = this.api(); const K = this.K(); const bookId = String(this.state.f.bookId || '');
    if (!api) return [];
    if (this._nav && this._nav.bookId === bookId && Date.now() - this._nav.t < 60000) return this._nav.list;
    const r = await api.get('/vouchers/' + K.slug, { view: 'nav', bookId: bookId || undefined, pageSize: 100000 });
    const list = (r.data || []).map((x) => ({ id: x.id, number: x.number, date: String(x.date).slice(0, 10) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.number).localeCompare(String(b.number), 'en', { numeric: true }) || a.id - b.id));
    this._nav = { bookId, t: Date.now(), list };
    return list;
  }
  async navGo(to) {
    const api = this.api(); if (!api) return;
    try {
      const list = await this.navList(); if (!list.length) return;
      const cur = this.state.doc ? list.findIndex((x) => x.id === this.state.doc.id) : -1;
      let i = to === 'first' ? 0 : to === 'last' ? list.length - 1 : to === 'prev' ? (cur < 0 ? list.length - 1 : cur - 1) : cur < 0 ? -1 : cur + 1;
      if (i < 0 || i >= list.length) { this.setState({ note: to === 'next' ? 'This is the last order of the book' : 'This is the first order of the book', err: false }); return; }
      this.openId(list[i].id, list[i].number);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async openByNumber() {
    const api = this.api(); const K = this.K(); const f = this.state.f; const doc = this.state.doc;
    const typed = String(f.number || '').trim(); const auto = doc ? doc.number : this.state.nextNo;
    this.setState({ noEdit: false });
    if (!api || !typed || typed === auto) { this.setF({ number: '' }); this.focusId('o-dt'); return; }
    try {
      const r = await api.get('/vouchers/' + K.slug + '/by-number', { number: typed });
      if (r && r.doc) {
        try { window.localStorage.setItem(K.view, JSON.stringify({ t: Date.now(), id: r.doc.id, no: r.doc.number })); } catch (e) {}
        if (this.isView()) { this._raw = null; this._rd && this._rd(); } else this.go(K.viewPage + this.sfx() + '.dc.html');
        return;
      }
      this.setState({ f: { ...this.state.f, number: '' }, note: typed + ' not found', err: true });
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
    this.focusId('o-dt');
  }
  focusId(id, select) { setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); if (select && el.select) try { el.select(); } catch (e) {} } }, 0); }

  /* ---------------------------------------------------------------- Grade Wise Rate (old FrmGradeWiseRate) */
  gradeRow(r) { return { grade: r ? String(r.grade || '') : '', rate: r ? String(r.rate || '') : '', rd: r ? String(r.rd || '') : '', rdp: r ? String(r.rdp || '') : '', qd: r ? String(r.qd || '') : '', cd: r ? String(r.cd || '') : '', usd: r ? String(r.usd || '') : '' }; }
  openGrade(i) {
    const l = this.state.lines[i]; if (!l) return;
    const L = this.L(); const z = (v) => (v == null || Number(v) === 0 ? '' : String(v));
    let rows = (l.rb || []).map((x) => this.gradeRow({ grade: x.SalSS_Grade, rate: z(x.SalSS_Rate), rd: z(x.SalSS_RD), rdp: z(x.SalSS_QDDisPer), qd: z(x.SalSS_QD), cd: z(x.SalSS_CD), usd: z(x.SalSS_UsdRate) }));
    if (!rows.length && (l.grade || l.rate)) { const g = L.gradeBy.get(String(l.grade).trim().toLowerCase()); rows = [this.gradeRow({ grade: g ? g.code : '', rate: l.rate })]; }
    rows.push(this.gradeRow(null));
    this.setState({ gp: { i, rows, err: '' } });
    this.focusId('gp-g-0');
  }
  setGrade(j, patch) {
    const gp = this.state.gp; const rows = gp.rows.slice();
    rows[j] = { ...rows[j], ...patch };
    const last = rows[rows.length - 1]; if (last.grade || last.rate) rows.push(this.gradeRow(null));
    this.setState({ gp: { ...gp, rows, err: '' } });
  }
  closeGrade() { const i = this.state.gp ? this.state.gp.i : -1; this.setState({ gp: null }); if (i >= 0) this.focusId('ol-' + i + '-qty', true); }
  saveGrade() {
    const gp = this.state.gp; if (!gp) return;
    const L = this.L(); const n = (v) => Number(String(v || '').replace(/,/g, '')) || 0;
    const rows = gp.rows.filter((r) => r.grade || r.rate || r.rd || r.rdp || r.qd || r.cd || r.usd);
    if (rows.some((r) => !(n(r.rate) > 0))) { this.setState({ gp: { ...gp, err: 'Please Enter Rate' } }); return; }
    const seen = new Set();
    for (const r of rows) { if (!r.grade) continue; if (seen.has(r.grade)) { this.setState({ gp: { ...gp, err: 'Duplicate Grade Found' } }); return; } seen.add(r.grade); }
    const i = gp.i;
    const rb = rows.map((r) => ({ SalSS_Grade: r.grade || null, SalSS_Rate: String(n(r.rate)), SalSS_RD: String(n(r.rd)), SalSS_QDDisPer: String(n(r.rdp)), SalSS_QD: String(n(r.qd)), SalSS_CD: String(n(r.cd)), SalSS_UsdRate: r.usd ? String(n(r.usd)) : null, SalSS_Qty: '0' }));
    const patch = { rb: rb.length ? rb : null };
    if (rows.length) { const g = L.gradeAt.get(String(rows[0].grade)); if (g) patch.grade = g.name; patch.rate = String(n(rows[0].rate)); }
    this.setLine(i, patch);
    this.setState({ gp: null });
    this.focusId('ol-' + i + '-rate', true);
  }

  /* ---------------------------------------------------------------- Ctrl+Shift+C: pending orders of the item */
  async openPending(i) {
    const l = this.state.lines[i]; const K = this.K();
    const label = this.props.kind === 'purchase' ? 'Pending Purchase Order List' : 'Pending Sales Order List';
    if (!l || !l.itemId) { this.setState({ pd: { label, title: '', rows: [], msg: 'Select an item on the line first' } }); this.focusId('pd-close'); return; }
    this.setState({ pd: { label, title: l.itemName, rows: [], msg: 'Loading…' } });
    this.focusId('pd-close');
    const api = this.api(); if (!api) return;
    try {
      const rows = await api.get('/vouchers/' + K.slug + '/pending-lines', { for: this.props.kind === 'purchase' ? 'purchase-bills' : 'sale-bills' });
      const mine = (rows || []).filter((r) => r.itemId === l.itemId && (!this.state.doc || r.voucherId !== this.state.doc.id));
      if (!this.state.pd) return;
      this.setState({ pd: { label, title: l.itemName, rows: mine, msg: mine.length ? '' : 'No pending order for this item' } });
    } catch (e) { if (this.state.pd) this.setState({ pd: { label, title: l.itemName, rows: [], msg: api.message(e) } }); }
  }

  /* ---------------------------------------------------------------- Terms (old FrmOrderTerms) */
  openTerms() { this.setState({ tm: { v: { ...this.state.terms } } }); this.focusId('tm-dly'); }
  okTerms() { const tm = this.state.tm; if (!tm) return; this.setState({ terms: { ...tm.v }, tm: null }); }

  /* ---------------------------------------------------------------- save */
  body() {
    const st = this.state, f = st.f;
    const iso = (d) => { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; };
    const n = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(/,/g, '')));
    const id = (v) => (v ? Number(v) : null);
    if (!f.bookId) return this.fail('Please select Book');
    if (!f.partyId) return this.fail(this.K().partyErr);
    if (!iso(f.date)) return this.fail('Date must be dd-mm-yyyy');
    // old validation rule 190: Is Party GST No Compulsory?
    if (this.rule(190)) { const pa = this.L().at.get(String(f.partyId)); if (pa && !String(pa.gstin || '').trim()) return this.fail('Please Enter Party Gst No'); }
    if (f.expDeliveryDate && !iso(f.expDeliveryDate)) return this.fail('Exp. Delivery Date must be dd-mm-yyyy');
    const lines = st.lines.filter((l) => l.itemName || l.qty);
    const bad = st.lines.findIndex((l) => (l.itemName || l.qty) && !l.itemId);
    if (bad >= 0) return this.fail('Pick the item from the list on line ' + (bad + 1));
    if (!lines.length) return this.fail('Add at least one item');
    const zq = lines.findIndex((l) => !(n(l.qty) > 0)); if (zq >= 0) return this.fail('Qty Is Zero Please Enter Qty. (line ' + (zq + 1) + ')');
    // old validation rules 55 / 270 (Sale / Purchase Order Rate Is Compulsary) and 99 (Lot No Complsory Req In Sale Order)
    if (this.rule(this.props.kind === 'purchase' ? 270 : 55)) { const zr = lines.findIndex((l) => !(n(l.rate) > 0)); if (zr >= 0) return this.fail('Rate Is Zero Please Enter Proper Rate. (line ' + (zr + 1) + ')'); }
    if (this.rule(99) && this.props.kind !== 'purchase') { const nl = lines.findIndex((l) => !String(l.lotNo || '').trim()); if (nl >= 0) return this.fail('Please Add Lot No. (line ' + (nl + 1) + ')'); }
    if (!(this._net > 0)) return this.fail('Order Net Amount is Zero or Nagative... Please Check Order.');
    const kg = n(f.brokerageRate) || 0, pc = n(f.brokeragePct) || 0;
    const al = n(f.addLess) || 0, al2 = n(f.addLess2) || 0, va = n(f.vatAddLess) || 0;
    const t = st.terms || {}; const tj = Object.fromEntries(Object.entries(t).filter(([, v]) => String(v || '').trim()));
    const auto = this.state.doc ? this.state.doc.number : this.state.nextNo;
    const disc = st.disc.map((d, i) => ({ i, label: String(d[0] || '').trim() || 'Discount ' + (i + 1), pct: n(d[1]) || 0, amount: n(d[2]) || 0 }));
    const extra = { expDelDays: String(f.expDelDays || '').trim(), priority: f.priority, partyGroup: f.partyGroup || '', brokeragePct: kg && pc ? String(pc) : '',
      addLess2: al2 ? String(al2) : '', vatAddLess: va ? String(va) : '', rateInclTax: this.inclTax() ? '1' : '' };
    disc.forEach((d) => { extra['discPct' + (d.i + 1)] = d.amount && d.pct ? String(d.pct) : ''; });
    return {
      bookId: id(f.bookId), costCenterId: id(f.costCenterId), number: f.number && f.number !== auto ? f.number.trim() : undefined, date: iso(f.date),
      partyId: id(f.partyId), deliveryPartyId: id(f.deliveryPartyId), brokerId: id(f.brokerId),
      brokerageRate: kg || pc || 0, brokerageType: !kg && pc ? 'PERCENT' : 'PER_KG',
      refNo: f.refNo || null, refName: f.refName || null, creditDays: n(f.creditDays), millId: id(f.millId), salesPersonId: id(f.salesPersonId), agentId: id(f.agentId),
      expDeliveryDate: iso(f.expDeliveryDate), processType: f.processType || null, orderMode: f.orderMode || 'Direct', orderType: f.orderType || 'Yarn',
      transporterId: id(f.transporterId), godownId: this.props.kind === 'purchase' ? id(f.godownId) || id(this.defGodown()) : undefined,
      addLess: Math.round((al + al2 + va) * 100) / 100, remark: f.remark || null, terms: Object.keys(tj).length ? JSON.stringify(tj) : null, extra,
      discounts: disc.filter((d) => d.amount).map((d) => ({ label: d.label, amount: d.amount })),
      lines: lines.map((l) => ({ itemId: l.itemId, brand: l.brand || null, lotNo: l.lotNo || null, grade: l.grade || null, unit: /^kg$/i.test(l.unit) ? 'KG' : l.unit, pcs: n(l.pcs) || 0, qty: n(l.qty) || 0, rate: n(l.rate) || 0,
        discPct: n(l.discPct) || 0, freightPct: n(l.freightPct) || 0, gstRate: n(l.gstRate) ?? 5, remark1: l.remark1 || null, remark2: l.remark2 || null, sourceLineId: l.sourceLineId || undefined,
        extra: { rateBreakup: l.rb && l.rb.length ? l.rb : [] } }))
    };
  }
  /** rates include GST: the order's own setting once saved; a new order follows its book (old Bok_SaleRateExReq)
   *  or the item group of any of its items (old IG_IsIncludeTax), as the old order form */
  inclTax() {
    if (this.state.f.rateInclTax === '1') return true;
    if (this.state.doc) return false;
    const lk = this.state.lk; const g = lk && lk.inclTaxGroups ? new Set(lk.inclTaxGroups) : null;
    if (!g || !g.size) return false;
    const L = this.L();
    return this.state.lines.some((l) => { const it = l.itemId != null ? L.itemAt.get(l.itemId) : null; return !!(it && it.groupId != null && g.has(it.groupId)); });
  }
  defGodown() { const lk = this.state.lk; const g = lk && lk.godowns ? lk.godowns.find((x) => x.isDefault) || lk.godowns[0] : null; return g ? String(g.id) : ''; }
  fail(msg) { this.setState({ note: msg, err: true }); return null; }

  async save() {
    const api = this.api(); const K = this.K();
    const isRec = !!this.state.doc;
    if (!api) { this.setState({ note: 'Saved (design preview)', err: false }); return; }
    const body = this.body(); if (!body) return;
    this.setState({ busy: true, note: 'Saving…', err: false });
    try {
      const doc = isRec ? await api.put('/vouchers/' + K.slug + '/' + this.state.doc.id, body) : await api.post('/vouchers/' + K.slug, body);
      api.invalidate();
      const msg = (isRec ? '✓ Updated ' : '✓ Saved ') + doc.number + (doc.status === 'PENDING_APPROVAL' ? ' — waiting for approval' : '');
      // as the old form: "Save Successfully With No. :-", then CleareText → a new number → Bill No (after a change too)
      this.setState({ busy: false });
      this.fresh('✓ Save Successfully With No. :- ' + doc.number + (doc.status === 'PENDING_APPROVAL' ? ' — waiting for approval' : ''), 'o-no');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async remove() {
    const api = this.api(); const doc = this.state.doc; const K = this.K();
    if (!doc) { this.cancel(); return; }
    if (!api) return;
    if (!window.confirm('Delete ' + doc.number + '?')) return;
    this.setState({ busy: true });
    try { await api.del('/vouchers/' + K.slug + '/' + doc.id); api.invalidate(); this.setState({ busy: false }); this.fresh('No. :-' + doc.number + ' Is Deleted Successfully', 'o-no'); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  /** old GridControl1_ProcessGridKey: Enter on Amount of the last row asks for a new row (its Item Name); else
   *  Transportation (SetFocuseAfterGridControl) */
  amtKey(e, i) {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const ls = this.state.lines; const blank = (l) => !l.itemName && !l.qty;
    let last = ls.length - 1; while (last > 0 && blank(ls[last])) last--;
    if (i !== last) return;
    e.preventDefault(); e.stopPropagation();
    if (window.confirm('Do You Want To Add New Row?')) {
      if (!blank(ls[ls.length - 1])) this.setState({ lines: ls.concat([this.blankLine()]) }, () => this.focusId('ol-' + (i + 1) + '-item'));
      else this.focusId('ol-' + (i + 1) + '-item');
    } else this.focusId(document.getElementById('o-tr') ? 'o-tr' : 'o-rm');
  }
  /** a new order in the same book (old CleareText + GenerateBillId), with a note */
  fresh(note, focus) {
    const K = this.K(); const f = this.state.f; const doc = this.state.doc;
    if (this.isView()) {
      try { if (note) window.localStorage.setItem('yf-flash', note); } catch (e) {}
      this.go(K.entryPage + this.sfx() + '.dc.html');
      return;
    }
    const bookId = doc ? String(doc.bookId) : f.bookId;
    this.setState({ doc: null, f: { ...this.blank(), bookId, costCenterId: f.costCenterId, rateInclTax: f.rateInclTax }, lines: [this.blankLine()], disc: DISC0.map((d) => d.slice()), terms: {}, note: note || '', err: false, cur: -1 });
    this.peekNumber(bookId);
    this.focusId(focus || 'o-no');
  }
  /** Cancel: a new order is cleared; an opened order goes back to what was saved */
  cancel() {
    // old BtnCancle: CleareText → a new number, today → Cost Center (Book when there is none)
    if (this.state.doc) { this.fresh('', document.getElementById('o-cc') ? 'o-cc' : 'o-bk'); return; }
    const f = this.state.f;
    this.setState({ f: { ...this.blank(), bookId: f.bookId, costCenterId: f.costCenterId, rateInclTax: f.rateInclTax }, lines: [this.blankLine()], disc: DISC0.map((d) => d.slice()), terms: {}, note: 'Cleared', err: false, cur: -1 });
    this.focusId(document.getElementById('o-cc') ? 'o-cc' : 'o-bk');
  }

  renderVals() {
    const v = this.renderVals0();
    const st = this.state || {};
    v.bootCls = this.api() && !st.lk && !st.err ? 'booting' : '';
    return v;
  }
  renderVals0() {
    const st = this.state; const K = this.K();
    const theme = this.props.theme ?? 'dark'; const sfx = this.sfx();
    const pur = this.props.kind === 'purchase';
    const live = !!this.api() && !!st.lk; const lk = st.lk || {};
    const L = this.lkx(live, lk);
    const f = st.f;
    const inr = (x, d) => { const v = Number(x) || 0; const s = Math.abs(v).toFixed(d); let [i, fr] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + (fr ? '.' + fr : ''); };
    const num = (x) => Number(String(x ?? '').replace(/,/g, '')) || 0;
    const r2 = (x) => Math.round(x * 100) / 100;

    const doc = st.doc;
    const isRec = this.isView() && !!doc;
    const STL = { PENDING_APPROVAL: 'Waiting for approval', OPEN: 'Pending', PARTIAL: 'Partly done', COMPLETED: 'Clear', CANCELLED: 'Cancelled', LOCKED: 'Locked', REJECTED: 'Rejected' };
    const TAGC = { Pending: 'tag t-blue', 'Partly done': 'tag t-orange', 'Waiting for approval': 'tag t-orange', Clear: 'tag t-green', Cancelled: 'tag t-red', Rejected: 'tag t-red', Locked: 'tag t-gray' };
    const stL = doc ? STL[doc.status] || doc.status : 'New';
    const recNo = doc ? doc.number : st.nextNo || '';

    // party, state → Ord Mode and CGST/SGST or IGST
    const party = L.at.get(String(f.partyId));
    const dparty = L.at.get(String(f.deliveryPartyId));
    const pState = party ? party.stateCode : null;
    const pSt = Number(pState) || 0, coSt = Number(lk.companyStateCode) || 0;
    // old HideGstCoulumn / UpdateTaxForSelectedItem: CGST + SGST when the party's GST state is the company's, IGST otherwise
    const inter = !(party && pSt && pSt === coSt);
    // old GetOrderMode: no GST state → Export, the company's state → Local, another state → Outstation (it can be changed; it is not saved)
    const ordMode = f.ordModeSet || (party ? (!pSt ? 'Export' : pSt === coSt ? 'Local' : 'Outstation') : '');
    // old Bok_VatFlg: a book without it shows no tax summary, net VAT or excise, and the tax columns only once the party is chosen
    const bk = this.book();
    const vat = !bk || bk.taxFlag !== false;
    // before the party: a sales order book shows the designer's columns (all, or none without the VAT flag); the purchase
    // order book its saved layout (BOK040: CGST and SGST)
    const showI = party ? inter : pur ? false : vat;
    const showC = party ? !inter : pur ? vat : vat;
    const addrOf = (a) => (a ? [a.name, [a.address1, a.area, a.city].filter(Boolean).join(', '), a.gstin ? 'GST ' + a.gstin : '', a.mobile ? 'Mo. ' + a.mobile : ''].filter(Boolean).join(' · ') : '—');

    // lines and totals (the old grid: Dis(Rs.) on rate × qty, freight on the amount after discount, tax on that)
    const stk = st.stk || {};
    const inc = this.inclTax();
    let tPcs = 0, tQty = 0, tGross = 0, tDis = 0, tFr = 0, tTaxable = 0, tA = 0, tB = 0, tG = 0, tPq = 0, tPpcs = 0;
    const byRate = new Map();
    const lines = st.lines.map((l, i) => {
      const blank = !l.itemName && !l.qty;
      const qty = num(l.qty), rate = num(l.rate), g = num(l.gstRate);
      const gross = qty * rate; const dis = gross * num(l.discPct) / 100; const fr = Math.round(qty * num(l.freightPct) * 100) / 100; // old Frieght(%): Rs a unit (FrieghtPer × qty)
      // a rate that includes GST: the tax is taken out of the amount (old: amount × GST% ÷ (100 + GST%))
      const taxable = inc ? (gross - dis + fr) * 100 / (100 + g) : gross - dis + fr;
      const gst = inc ? gross - dis + fr - taxable : taxable * g / 100;
      const ga = inter ? gst : gst / 2, gb = inter ? 0 : gst / 2;
      const pq = l.saved ? (l.pendingQty ?? qty) : qty;
      const ppcs = qty ? Math.round(pq / qty * num(l.pcs)) : 0;
      if (!blank) {
        tPcs += num(l.pcs); tQty += qty; tGross += gross; tDis += dis; tFr += fr; tTaxable += taxable; tA += ga; tB += gb; tG += gst; tPq += pq; tPpcs += ppcs;
        if (g) byRate.set(g, (byRate.get(g) || 0) + gst);
      }
      const on = {};
      ['unit', 'grade', 'pcs', 'qty', 'rate', 'discPct', 'freightPct', 'gstRate', 'remark1', 'remark2'].forEach((k) => { on[k] = (e) => this.setLine(i, { [k]: e.target.value }); });
      on.halfGst = (e) => { const x = String(e.target.value).trim(); this.setLine(i, { gstRate: x === '' ? '' : String(r2(num(x) * 2)) }); };
      const brand = l.brand ? L.brandBy.get(String(l.brand).trim().toLowerCase()) : null;
      // the Lot No list of this line (the item and brand's lots, rule 64); the lot shown is looked up in that list first,
      // since the same lot number can belong to another item or brand (it would then not be in the list and show as not found)
      const lotRows = this.lotsFor(l.itemId, brand ? brand.id : null);
      const lotKey = l.lotNo ? String(l.lotNo).trim().toLowerCase() : '';
      const lot = lotKey ? lotRows.find((x) => String(x.number).trim().toLowerCase() === lotKey) || L.lotBy.get(lotKey) || null : null;
      const st0 = !l.saved ? (blank ? '' : 'New') : l.lineStatus === 'CLOSED' ? 'Closed' : pq <= 0.0005 ? 'Clear' : (l.doneQty || 0) > 0 ? 'Partly done' : 'Pending';
      const have = l.itemId != null ? stk[l.itemId] : null;
      return { ...l, i, n: i + 1, on, rc: st.cur === i ? 'cur' : '',
        idItem: 'ol-' + i + '-item', idQty: 'ol-' + i + '-qty', idRate: 'ol-' + i + '-rate', idAmt: 'ol-' + i + '-amt', amtKey: (e) => this.amtKey(e, i),
        brandId: brand ? brand.id : null, lotId: lot ? lot.id : null,
        lots: lotRows,
        pickItem: (r) => this.pickItem(i, r), pickBrand: (r) => this.pickBrand(i, r),
        // old Sals_LotNo change: only the Lot No (the item from the lot only with the book's ItemSelectFromLot, off)
        pickLot: (r) => this.setLine(i, { lotNo: r ? r.number : '' }),
        openGrade: () => { if (l.itemId) this.openGrade(i); }, gbc: l.rb && l.rb.length ? 'gb on' : 'gb',
        halfGst: blank || l.gstRate === '' ? '' : String(r2(num(l.gstRate) / 2)), gstRate: blank ? '' : l.gstRate,
        disA: blank ? '' : inr(dis, 2), frA: blank ? '' : inr(fr, 2), gA: blank ? '' : inr(ga, 2), gB: blank ? '' : inr(gb, 2), gAll: blank ? '' : inr(gst, 2),
        igP: blank || !inter || l.gstRate === '' ? '' : l.gstRate, igA: blank || !inter ? '' : inr(gst, 2),
        cgP: blank || inter || l.gstRate === '' ? '' : String(r2(num(l.gstRate) / 2)), cgA: blank || inter ? '' : inr(ga, 2), sgA: blank || inter ? '' : inr(gb, 2),
        hsn: l.hsn || '', avg: blank || !qty ? '' : inr(taxable / qty, 2), avgG: blank || !qty ? '' : inr((taxable + gst) / qty, 2),
        ppcs: blank ? '' : inr(ppcs, 0), pq: blank ? '' : inr(pq, 3), amt: blank ? '' : inr(inc ? taxable + gst : taxable, 2),
        stock: have == null ? '' : inr(have, 3), st: st0, stc: st0 === 'Clear' || st0 === 'Closed' ? 'st-ok' : st0 === 'Partly done' ? 'st-pt' : 'muted' };
    });
    const tt = { pcs: inr(tPcs, 0), qty: inr(tQty, 3), dis: inr(tDis, 2), fr: inr(tFr, 2), ga: inr(tA, 2), gb: inr(tB, 2), gst: inr(tG, 2),
      ig: inter ? inr(tG, 2) : '', cg: inter ? '' : inr(tA, 2), sg: inter ? '' : inr(tB, 2), amt: inr(inc ? tTaxable + tG : tTaxable, 2), pq: inr(tPq, 3), ppcs: inr(tPpcs, 0) };

    // discount structure: Per (%) of the gross amount, or the amount itself
    const dsc = st.disc.map((d, i) => ({ l: d[0], p: d[1], v: d[2],
      onL: (e) => { const disc = this.state.disc.map((x) => x.slice()); disc[i][0] = e.target.value; this.setState({ disc }); },
      onP: (e) => { const disc = this.state.disc.map((x) => x.slice()); const p = e.target.value; disc[i][1] = p; disc[i][2] = String(p).trim() === '' ? '' : String(r2(tGross * num(p) / 100)); this.setState({ disc }); },
      onV: (e) => { const disc = this.state.disc.map((x) => x.slice()); disc[i][2] = e.target.value; disc[i][1] = ''; this.setState({ disc }); } }));
    const hdrDisc = st.disc.reduce((a, d) => a + num(d[2]), 0);
    const taxable = Math.max(0, tTaxable - hdrDisc); const scale = tTaxable > 0 ? taxable / tTaxable : 0;
    const gst = tG * scale;
    const taxRows = [...byRate.entries()].sort((a, b) => a[0] - b[0]).flatMap(([g, v]) => inter ? [{ l: 'IGST ' + g + '%', v: inr(v * scale, 2) }] : [{ l: 'CGST ' + r2(g / 2) + '%', v: inr(v * scale / 2, 2) }, { l: 'SGST ' + r2(g / 2) + '%', v: inr(v * scale / 2, 2) }]);
    const va = vat ? num(f.vatAddLess) : 0, al = num(f.addLess), al2 = num(f.addLess2);
    const netVat = gst + va;
    const grand = taxable + gst;
    const net = Math.round(taxable + netVat + al + al2);
    this._net = net;
    const am = { qty: inr(tQty, 3), pcs: inr(tPcs, 0), gross: inr(tGross, 2), disc: inr(tDis + hdrDisc, 2), excise: inr(0, 2), grand: inr(grand, 2), netVat: inr(netVat, 2), net: inr(net, 2) };

    // dropdown options
    const opts = (list, l = (x) => x.name) => (list || []).map((x) => ({ v: String(x.id), l: l(x) }));
    const ot = ORDER_TYPES.slice(); if (f.orderType && !ot.includes(f.orderType)) ot.push(f.orderType);
    const opt = {
      costCenters: live ? opts(lk.costCenters) : [{ v: '', l: 'TRADING DIVISION' }],
      books: live ? opts(lk.books.filter((b) => b.voucherType === K.vt)) : [{ v: '', l: pur ? 'PURCHASE ORDER' : 'SALES ORDER' }],
      ordBase: [{ v: 'Direct', l: 'Direct' }, { v: 'Indent Base', l: 'Indent Base' }],
      orderTypes: ot.map((x) => ({ v: x, l: x.toUpperCase() })),
      process: f.processType ? [{ v: f.processType, l: f.processType }] : []
    };
    const set = {}; Object.keys(this.blank()).forEach((k) => { set[k] = (e) => this.setF({ [k]: e.target.value }); });
    set.bookId = (e) => { const v = e.target.value; const b = (lk.books || []).find((x) => String(x.id) === String(v)); const p = { bookId: v }; if (!this.state.doc) p.rateInclTax = b && b.rateInclTax ? '1' : ''; { const cc = this.ccOf(lk, b); if (cc) p.costCenterId = String(cc.id); } this.setF(p); if (!this.state.doc) this.peekNumber(v); };
    const pickTo = {}; ['brokerId', 'millId', 'salesPersonId', 'transporterId', 'deliveryPartyId'].forEach((k) => { pickTo[k] = (r) => this.setF({ [k]: r ? String(r.id) : '' }); });
    const pg = L.groupBy.get(String(f.partyGroup || '').trim().toLowerCase());

    // popups
    let gp = { open: false };
    if (st.gp) {
      const l0 = st.lines[st.gp.i] || {};
      gp = { open: true, err: st.gp.err, title: [l0.itemName, l0.qty ? 'Qty. ' + l0.qty : ''].filter(Boolean).join(' · '),
        rows: st.gp.rows.map((r, j) => { const on = {}; ['rate', 'rd', 'rdp', 'qd', 'cd', 'usd'].forEach((k) => { on[k] = (e) => this.setGrade(j, { [k]: e.target.value }); }); return { ...r, n: j + 1, idGrade: 'gp-g-' + j, on, pick: (x) => this.setGrade(j, { grade: x ? String(x.id) : '' }) }; }),
        save: () => this.saveGrade(), close: () => this.closeGrade(), backdrop: (e) => { if (e.target === e.currentTarget) this.closeGrade(); } };
    }
    let pd = { open: false };
    if (st.pd) {
      let tq = 0, tp = 0;
      const rows = st.pd.rows.map((r) => { tq += Number(r.qty) || 0; tp += Number(r.pendingQty) || 0; return { no: r.number, dt: String(r.date || '').slice(0, 10).split('-').reverse().join('-'), party: r.partyName || '', item: r.itemName || '', brand: r.brand || '', lot: r.lotNo || '', grade: r.grade || '', rate: inr(r.rate, 2), qty: inr(r.qty, 3), pq: inr(r.pendingQty, 3) }; });
      pd = { open: true, label: st.pd.label, title: st.pd.title, rows, has: rows.length > 0, none: rows.length === 0, msg: st.pd.msg, tq: inr(tq, 3), tp: inr(tp, 3),
        close: () => this.setState({ pd: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ pd: null }); } };
    }
    let tm = { open: false };
    if (st.tm) {
      const on = {}; ['dly', 'pay', 'dispatch', 'condition', 'other', 'special'].forEach((k) => { on[k] = (e) => this.setState({ tm: { v: { ...this.state.tm.v, [k]: e.target.value } } }); });
      tm = { open: true, v: { dly: '', pay: '', dispatch: '', condition: '', other: '', special: '', ...st.tm.v }, on, ok: () => this.okTerms(), close: () => this.setState({ tm: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ tm: null }); } };
    }

    // credit position of the party's group (or the party alone when it has no group)
    const cs = st.cs; let cr = { show: false };
    if (cs && f.partyId) {
      const d = cs.d || {}; const fmt0 = (x) => '₹ ' + inr(Math.round(Number(x) || 0), 0);
      const isG = cs.key[0] === 'g';
      const out = Number(d.outstanding ?? d.balance) || 0;
      const lim = Number(isG ? d.creditLimit : d.account && d.account.creditLimit) || 0;
      const pct = lim ? Math.round(Math.max(0, out) / lim * 100) : 0;
      const od = Number(d.overdue) || 0;
      cr = { show: true, whoL: isG ? 'Party group' : 'Party', who: isG ? (d.group ? d.group.name : f.partyGroup || '…') : party ? party.name : '', sub: isG && d.parties ? '· ' + d.parties + ' parties' : '', whoT: isG ? 'Outstanding, credit limit and due payment of every party in this group' : '',
        out: cs.loading ? '…' : cs.err ? '—' : fmt0(out), lim: cs.loading ? '…' : lim ? fmt0(lim) : 'No limit', pct: cs.loading || !lim ? '' : pct + '% used',
        bar: 'width: ' + Math.min(100, pct) + '%' + (pct >= 80 ? '; background: #EF4444' : ''), limC: lim && pct >= 100 ? 'kp over' : 'kp',
        due: cs.loading ? '…' : cs.err ? cs.err : od > 0 ? fmt0(od) + ' · ' + d.maxOverdueDays + ' d late' : 'None', dueC: cs.loading || cs.err ? 'kp' : od > 0 ? 'kp due' : 'kp ok' };
    }

    const BK = st.back;
    return {
      cr,
      theme, enterMap: ENTER_MAP, isSale: !pur, isPur: pur, inter, intra: !inter, incTax: inc, showI, showC, vat, ftCls: vat ? 'ft' : 'ft nv', tbCls: vat ? 'trow tb' : 'trow tb nv',
      // old: the cost center is read-only on a sales order (GetBookList), the number read-only until F3 (TxtBillNo_KeyDown)
      ccRO: !pur, noRO: !st.noEdit, noTitle: 'F3 to type an order number, Enter to open it',
      nav: (() => {
        const nv = this._nav && this._nav.bookId === String(f.bookId || '') ? this._nav.list : null;
        const at = nv && this.state.doc ? nv.findIndex((x) => x.id === this.state.doc.id) : -1;
        return { first: () => this.navGo('first'), prev: () => this.navGo('prev'), next: () => this.navGo('next'), last: () => this.navGo('last'), off: !this.api(),
          pos: at >= 0 ? (at + 1).toLocaleString('en-IN') + ' / ' + nv.length.toLocaleString('en-IN') : this.state.doc ? '' : 'New', title: 'Position of this order in the book (by date)' };
      })(),
      noKey: (e) => this.noKey(e), setOrdMode: (e) => this.setF({ ordModeSet: e.target.value }), sideKey: isRec ? K.side[0] : K.side[1], aiPage: K.ai,
      // old toolbar Upload Document (FrmFileUpload, Doc_FType SalOrder): the files kept against this saved order
      ud: doc && this.state.ud === doc.id ? { id: doc.id, title: (this.props.kind === 'purchase' ? 'Purchase Order ' : 'Sales Order ') + doc.number, close: () => this.setState({ ud: false }) } : null,
      openUd: () => { if (doc) this.setState({ ud: doc.id }); }, canUd: !!doc,
      regHref: K.listPage + sfx + '.dc.html', regLabel: isRec ? K.reg : K.regNew, backHref: BK ? BK.href : K.listPage + sfx + '.dc.html',
      ua: this.uaVals(isRec, doc),
      recTitle: isRec ? recNo : 'New order', recTag: stL, recTagC: isRec ? TAGC[stL] || 'tag' : 'tag', recNo, isRec,
      shareId: isRec && doc && doc.id ? String(doc.id) : '',
      noL: K.noL, dtL: K.dtL, numberShown: f.number || recNo, setNumber: (e) => this.setF({ number: e.target.value }),
      f, set, opt, pickTo, ordMode, dueDate: this.dmyAdd(f.date, num(f.creditDays)) || '—',
      setExpDays: (e) => { const d = e.target.value; const p = { expDelDays: d }; if (String(d).trim() !== '' && /^\d+$/.test(String(d).trim())) p.expDeliveryDate = this.dmyAdd(this.state.f.date, num(d)); this.setF(p); },
      setExpDate: (v) => { const p = { expDeliveryDate: v }; const d = this.dmyDiff(this.state.f.date, v); if (d != null) p.expDelDays = String(d); this.setF(p); },
      setDate: (v) => this.setDate(v),
      lkx: L, pickParty: (r) => this.pickParty(r), pgId: pg ? pg.id : null, pickGroup: (r) => this.setF({ partyGroup: r ? r.name : '' }),
      newPartyHref: 'AccountMaster' + sfx + '.dc.html',
      lines, tt, dsc, taxRows, noTax: taxRows.length === 0, am,
      gridKey: (e) => this.gridKey(e),
      addr: { p: addrOf(party), d: addrOf(dparty) },
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy,
      saveLabel: st.busy ? 'Saving…' : 'Save', save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(), print: () => window.print(),
      openTerms: () => this.openTerms(), gp, pd, tm
    };
  }
}

/* ----- view ----- */
class OrderEntryView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap} data-own-keys="F7 F8 F9">
        <div className="sbw">
          <Sidebar active={v.sideKey} />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.regHref}>
                {v.regLabel}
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
            </div>
            <div className="rnav" role="group" aria-label="Orders of this book">
              <button className="nb" type="button" onClick={v.nav?.first} disabled={v.nav?.off} title="First order of this book (Ctrl+Home)" aria-label="First" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 5v14M18 6l-7 6 7 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.prev} disabled={v.nav?.off} title="Previous order (Ctrl+PgUp)" aria-label="Previous" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
              {' '}
              <span className="np" title={v.nav?.title}>
                {v.nav?.pos}
              </span>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.next} disabled={v.nav?.off} title="Next order (Ctrl+PgDn)" aria-label="Next" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.last} disabled={v.nav?.off} title="Last order of this book (Ctrl+End)" aria-label="Last" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 5v14M6 6l7 6-7 6" />
                </svg>
              </button>
            </div>
            <DcLink className="btn gh" href={v.regHref} data-enter="skip" title="The register (Alt+H)">
              Show record
            </DcLink>
          </header>
          <div className="body">
            <section className="ohd" aria-label="Order details">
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
              <div className="orow r1">
                <div className="oc">
                  <label htmlFor="o-cc">
                    Cost Center
                  </label>
                  <select id="o-cc" className="fi" value={v.f?.costCenterId} onChange={v.set?.costCenterId} disabled={v.ccRO}>
                    {(v.opt?.costCenters || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div className="oc">
                  <label htmlFor="o-bk">
                    Book Name
                  </label>
                  <select id="o-bk" className="fi" value={v.f?.bookId} onChange={v.set?.bookId}>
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
                  <label htmlFor="o-ob">
                    Ord Base
                  </label>
                  <select id="o-ob" className="fi" value={v.f?.orderMode} onChange={v.set?.orderMode}>
                    {(v.opt?.ordBase || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div className="oc">
                  <label htmlFor="o-om">
                    Ord Mode
                  </label>
                  <select id="o-om" className="fi" value={v.ordMode} onChange={v.setOrdMode}>
                    <option value="" />
                    <option value="Local">
                      Local
                    </option>
                    <option value="Outstation">
                      Outstation
                    </option>
                    <option value="Export">
                      Export
                    </option>
                  </select>
                </div>
              </div>
              <div className="orow r2">
                <div className="oc">
                  <label htmlFor="o-no">
                    {v.noL}
                  </label>
                  <input id="o-no" className="fi" type="text" value={v.numberShown} onChange={v.setNumber} onKeyDown={v.noKey} readOnly={v.noRO} title={v.noTitle} data-enter="keep" autoComplete="off" />
                </div>
                <div className="oc">
                  <label htmlFor="o-dt">
                    {v.dtL}
                  </label>
                  <div className="fw dtw">
                    <DateField fid="o-dt" cls="fi" value={v.f?.date} onChange={v.setDate} aria={v.dtL} />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-br">
                    Broker
                  </label>
                  <div className="fw">
                    <Lookup fid="o-br" cls="fi" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.pickTo?.brokerId} ph="Broker" noun="broker" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-bkg">
                    Brokerage (kgs)
                  </label>
                  <input id="o-bkg" className="fi r" type="text" inputMode="decimal" value={v.f?.brokerageRate} onChange={v.set?.brokerageRate} />
                </div>
                <div className="oc">
                  <label htmlFor="o-bpc">
                    Rs (%)
                  </label>
                  <input id="o-bpc" className="fi r" type="text" inputMode="decimal" value={v.f?.brokeragePct} onChange={v.set?.brokeragePct} />
                </div>
              </div>
              <div className="orow r3">
                <div className="oc">
                  <label htmlFor="o-pt">
                    Party Name
                    <i>
                      *
                    </i>
                  </label>
                  <div className="fw">
                    <Lookup fid="o-pt" cls="fi" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.pickParty} ph="Type party name, code, group, GST, city…" noun="party" addHref={v.newPartyHref} />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-pg">
                    Party Group
                  </label>
                  <div className="fw">
                    <Lookup fid="o-pg" cls="fi" rows={v.lkx?.groups} cols={v.lkx?.groupCols} value={v.pgId} text={v.f?.partyGroup} onPick={v.pickGroup} ph="Party group" noun="party group" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-ref">
                    Ref Ord No
                  </label>
                  <input id="o-ref" className="fi" type="text" value={v.f?.refNo} onChange={v.set?.refNo} />
                </div>
              </div>
              <div className="orow r4">
                <div className="oc">
                  <label htmlFor="o-dp">
                    Delivery Party
                  </label>
                  <div className="fw">
                    <Lookup fid="o-dp" cls="fi" rows={v.lkx?.delParties} cols={v.lkx?.partyCols} value={v.f?.deliveryPartyId} onPick={v.pickTo?.deliveryPartyId} ph="Delivery party" noun="party" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-cd">
                    Credit Days
                  </label>
                  <input id="o-cd" className="fi r" type="text" inputMode="numeric" value={v.f?.creditDays} onChange={v.set?.creditDays} />
                </div>
                <div className="oc">
                  <span className="due">
                    {"Due Date : "}
                    <b>
                      {v.dueDate}
                    </b>
                  </span>
                </div>
                <div className="oc">
                  <label htmlFor="o-pr">
                    Priority
                  </label>
                  <select id="o-pr" className="fi" value={v.f?.priority} onChange={v.set?.priority}>
                    <option value="A">
                      A
                    </option>
                    <option value="B">
                      B
                    </option>
                    <option value="C">
                      C
                    </option>
                  </select>
                </div>
              </div>
              <div className="orow r5">
                <div className="oc">
                  <label htmlFor="o-sp">
                    Supplier
                  </label>
                  <div className="fw">
                    <Lookup fid="o-sp" cls="fi" rows={v.lkx?.suppliers} cols={v.lkx?.millCols} value={v.f?.millId} onPick={v.pickTo?.millId} ph="Supplier" noun="supplier" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-sm">
                    Sales Person
                  </label>
                  <div className="fw">
                    <Lookup fid="o-sm" cls="fi" rows={v.lkx?.salesPersons} cols={v.lkx?.personCols} value={v.f?.salesPersonId} onPick={v.pickTo?.salesPersonId} ph="Sales person" noun="sales person" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-edd">
                    Exp. Delivery Days
                  </label>
                  <input id="o-edd" className="fi r" type="text" inputMode="numeric" value={v.f?.expDelDays} onChange={v.setExpDays} />
                </div>
                <div className="oc">
                  <label htmlFor="o-edt">
                    Exp. Delivery Date
                  </label>
                  <div className="fw dtw">
                    <DateField fid="o-edt" cls="fi" value={v.f?.expDeliveryDate} onChange={v.setExpDate} aria="Exp. Delivery Date" />
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-ps">
                    Process Type
                  </label>
                  <select id="o-ps" className="fi" value={v.f?.processType} onChange={v.set?.processType}>
                    <option value="" />
                    {(v.opt?.process || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
              </div>
            </section>
            <section className="items" aria-label="Item selection">
              <div className="cap">
                <b>
                  Item Selection
                </b>
              </div>
              <div className="tw" onKeyDown={v.gridKey}>
                {v.isSale ? (
                  <>
                    <table>
                      <thead>
                        <tr>
                          <th className="r">
                            #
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
                            Unit
                          </th>
                          <th>
                            Grd Rmk
                          </th>
                          <th className="r">
                            Pieces
                          </th>
                          <th className="r">
                            Qty.
                          </th>
                          <th className="r">
                            Rate
                          </th>
                          <th className="r">
                            Dis(%)
                          </th>
                          <th className="r">
                            Dis(Rs.)
                          </th>
                          <th className="r">
                            Freight (%)
                          </th>
                          <th className="r">
                            Freight(Rs)
                          </th>
                          {v.showI ? (
                            <>
                              <th className="r">
                                IGST(%)
                              </th>
                              <th className="r">
                                IGST.(Rs)
                              </th>
                            </>
                          ) : null}
                          {v.showC ? (
                            <>
                              <th className="r">
                                CGST(%)
                              </th>
                              <th className="r">
                                CGST(Rs)
                              </th>
                              <th className="r">
                                SGST(%)
                              </th>
                              <th className="r">
                                SGST(Rs)
                              </th>
                            </>
                          ) : null}
                          <th>
                            Remark 1
                          </th>
                          <th>
                            Remark 2
                          </th>
                          <th>
                            HSN Code
                          </th>
                          <th className="r">
                            Avg Rate With Gst
                          </th>
                          <th className="r">
                            Avg Rate
                          </th>
                          <th className="r">
                            Pending Pcs
                          </th>
                          <th className="r">
                            Amount
                          </th>
                          <th className="r">
                            Pending Qty
                          </th>
                          <th>
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.lines || []).map((l, $index) => (
                          <Fragment key={$index}>
                            <tr className={l?.rc} data-row={l?.i}>
                              <td className="n">
                                {l?.n}
                              </td>
                              <td>
                                <span style={{"display":"block","width":"200px"}}>
                                  <Lookup fid={l?.idItem} cls="cin" rows={v.lkx?.items} cols={v.lkx?.itemCols} value={l?.itemId} text={l?.itemName} onPick={l?.pickItem} ph="Item" aria="Item Name" noun="item" exit="table" />
                                </span>
                              </td>
                              <td>
                                <span style={{"display":"block","width":"130px"}}>
                                  <Lookup cls="cin" rows={v.lkx?.brands} cols={v.lkx?.brandCols} value={l?.brandId} text={l?.brand} onPick={l?.pickBrand} ph="Brand" aria="Brand" noun="brand" />
                                </span>
                              </td>
                              <td>
                                <span style={{"display":"block","width":"110px"}}>
                                  <Lookup cls="cin" rows={l?.lots} cols={v.lkx?.lotCols} lk="number" value={l?.lotId} text={l?.lotNo} onPick={l?.pickLot} ph="Lot No" aria="Lot No" noun="lot" />
                                </span>
                              </td>
                              <td>
                                <input className="cin" type="text" aria-label="Unit" value={l?.unit} onChange={l?.on?.unit} style={{"width":"50px"}} />
                              </td>
                              <td>
                                <span className="gr" style={{"width":"96px"}}>
                                  <input className="cin" type="text" aria-label="Grd Rmk" value={l?.grade} onChange={l?.on?.grade} />
                                  <button className={l?.gbc} type="button" onClick={l?.openGrade} title="Grade-wise rate (Enter on Qty.)" aria-label="Grade-wise rate" tabIndex="-1">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                      <path d="M4 6h16M4 12h16M4 18h10" />
                                    </svg>
                                  </button>
                                </span>
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Pieces" value={l?.pcs} onChange={l?.on?.pcs} style={{"width":"60px"}} />
                              </td>
                              <td>
                                <input id={l?.idQty} className="cin r" type="text" inputMode="decimal" aria-label="Qty." data-col="qty" value={l?.qty} onChange={l?.on?.qty} style={{"width":"86px"}} />
                              </td>
                              <td>
                                <input id={l?.idRate} className="cin r" type="text" inputMode="decimal" aria-label="Rate" value={l?.rate} onChange={l?.on?.rate} style={{"width":"76px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Dis(%)" value={l?.discPct} onChange={l?.on?.discPct} style={{"width":"54px"}} />
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.disA}
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Freight (%)" value={l?.freightPct} onChange={l?.on?.freightPct} style={{"width":"54px"}} />
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.frA}
                              </td>
                              {v.showI ? (
                                <>
                                  <td>
                                    <input className="cin r" type="text" inputMode="decimal" aria-label="IGST(%)" value={l?.igP} onChange={l?.on?.gstRate} style={{"width":"52px"}} />
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.igA}
                                  </td>
                                </>
                              ) : null}
                              {v.showC ? (
                                <>
                                  <td>
                                    <input className="cin r" type="text" inputMode="decimal" aria-label="CGST(%)" value={l?.cgP} onChange={l?.on?.halfGst} style={{"width":"52px"}} />
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.cgA}
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.cgP}
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.sgA}
                                  </td>
                                </>
                              ) : null}
                              <td>
                                <input className="cin" type="text" aria-label="Remark 1" value={l?.remark1} onChange={l?.on?.remark1} style={{"width":"100px"}} />
                              </td>
                              <td>
                                <input className="cin" type="text" aria-label="Remark 2" value={l?.remark2} onChange={l?.on?.remark2} style={{"width":"100px"}} />
                              </td>
                              <td className="c" tabIndex="0" data-stop="1">
                                {l?.hsn}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.avgG}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.avg}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.ppcs}
                              </td>
                              <td id={l?.idAmt} className="r" tabIndex="0" data-stop="1" onKeyDown={l?.amtKey}>
                                {l?.amt}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.pq}
                              </td>
                              <td tabIndex="0" data-stop="1">
                                <span className={l?.stc}>
                                  {l?.st}
                                </span>
                              </td>
                            </tr>
                          </Fragment>
                        ))}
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
                          <td className="r">
                            {v.tt?.pcs}
                          </td>
                          <td className="r">
                            {v.tt?.qty}
                          </td>
                          <td />
                          <td />
                          <td className="r">
                            {v.tt?.dis}
                          </td>
                          <td />
                          <td className="r">
                            {v.tt?.fr}
                          </td>
                          {v.showI ? (
                            <>
                              <td />
                              <td className="r">
                                {v.tt?.ig}
                              </td>
                            </>
                          ) : null}
                          {v.showC ? (
                            <>
                              <td />
                              <td className="r">
                                {v.tt?.cg}
                              </td>
                              <td />
                              <td className="r">
                                {v.tt?.sg}
                              </td>
                            </>
                          ) : null}
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                          <td className="r">
                            {v.tt?.ppcs}
                          </td>
                          <td className="r">
                            {v.tt?.amt}
                          </td>
                          <td className="r">
                            {v.tt?.pq}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </>
                ) : null}
                {' '}
                {v.isPur ? (
                  <>
                    <table>
                      <thead>
                        <tr>
                          <th className="r">
                            #
                          </th>
                          <th>
                            Item Name
                          </th>
                          <th>
                            Brand
                          </th>
                          <th>
                            Unit
                          </th>
                          <th>
                            Lot No
                          </th>
                          <th className="r">
                            Pieces
                          </th>
                          <th>
                            Grd Rmk
                          </th>
                          <th className="r">
                            Qty.
                          </th>
                          <th className="r">
                            Rate
                          </th>
                          <th className="r">
                            Freight (%)
                          </th>
                          <th className="r">
                            Freight(Rs)
                          </th>
                          {v.showC ? (
                            <>
                              <th className="r">
                                CGST(%)
                              </th>
                              <th className="r">
                                CGST(Rs)
                              </th>
                              <th className="r">
                                SGST(%)
                              </th>
                              <th className="r">
                                SGST(Rs)
                              </th>
                            </>
                          ) : null}
                          {v.showI ? (
                            <>
                              <th className="r">
                                IGST(%)
                              </th>
                              <th className="r">
                                IGST.(Rs)
                              </th>
                            </>
                          ) : null}
                          <th>
                            Remark 1
                          </th>
                          <th>
                            Remark 2
                          </th>
                          <th>
                            HSN Code
                          </th>
                          <th className="r">
                            Stock
                          </th>
                          <th className="r">
                            Pending Pcs
                          </th>
                          <th className="r">
                            Pending Qty
                          </th>
                          <th className="r">
                            Amount
                          </th>
                          <th>
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.lines || []).map((l, $index) => (
                          <Fragment key={$index}>
                            <tr className={l?.rc} data-row={l?.i}>
                              <td className="n">
                                {l?.n}
                              </td>
                              <td>
                                <span style={{"display":"block","width":"200px"}}>
                                  <Lookup fid={l?.idItem} cls="cin" rows={v.lkx?.items} cols={v.lkx?.itemCols} value={l?.itemId} text={l?.itemName} onPick={l?.pickItem} ph="Item" aria="Item Name" noun="item" exit="table" />
                                </span>
                              </td>
                              <td>
                                <span style={{"display":"block","width":"130px"}}>
                                  <Lookup cls="cin" rows={v.lkx?.brands} cols={v.lkx?.brandCols} value={l?.brandId} text={l?.brand} onPick={l?.pickBrand} ph="Brand" aria="Brand" noun="brand" />
                                </span>
                              </td>
                              <td>
                                <input className="cin" type="text" aria-label="Unit" value={l?.unit} onChange={l?.on?.unit} style={{"width":"50px"}} />
                              </td>
                              <td>
                                <span style={{"display":"block","width":"110px"}}>
                                  <Lookup cls="cin" rows={l?.lots} cols={v.lkx?.lotCols} lk="number" value={l?.lotId} text={l?.lotNo} onPick={l?.pickLot} ph="Lot No" aria="Lot No" noun="lot" />
                                </span>
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Pieces" value={l?.pcs} onChange={l?.on?.pcs} style={{"width":"60px"}} />
                              </td>
                              <td>
                                <span className="gr" style={{"width":"96px"}}>
                                  <input className="cin" type="text" aria-label="Grd Rmk" value={l?.grade} onChange={l?.on?.grade} />
                                  <button className={l?.gbc} type="button" onClick={l?.openGrade} title="Grade-wise rate (Enter on Qty.)" aria-label="Grade-wise rate" tabIndex="-1">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                      <path d="M4 6h16M4 12h16M4 18h10" />
                                    </svg>
                                  </button>
                                </span>
                              </td>
                              <td>
                                <input id={l?.idQty} className="cin r" type="text" inputMode="decimal" aria-label="Qty." data-col="qty" value={l?.qty} onChange={l?.on?.qty} style={{"width":"86px"}} />
                              </td>
                              <td>
                                <input id={l?.idRate} className="cin r" type="text" inputMode="decimal" aria-label="Rate" value={l?.rate} onChange={l?.on?.rate} style={{"width":"76px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Freight (%)" value={l?.freightPct} onChange={l?.on?.freightPct} style={{"width":"54px"}} />
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.frA}
                              </td>
                              {v.showC ? (
                                <>
                                  <td>
                                    <input className="cin r" type="text" inputMode="decimal" aria-label="CGST(%)" value={l?.cgP} onChange={l?.on?.halfGst} style={{"width":"52px"}} />
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.cgA}
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.cgP}
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.sgA}
                                  </td>
                                </>
                              ) : null}
                              {v.showI ? (
                                <>
                                  <td>
                                    <input className="cin r" type="text" inputMode="decimal" aria-label="IGST(%)" value={l?.igP} onChange={l?.on?.gstRate} style={{"width":"52px"}} />
                                  </td>
                                  <td className="r c" tabIndex="0" data-stop="1">
                                    {l?.igA}
                                  </td>
                                </>
                              ) : null}
                              <td>
                                <input className="cin" type="text" aria-label="Remark 1" value={l?.remark1} onChange={l?.on?.remark1} style={{"width":"100px"}} />
                              </td>
                              <td>
                                <input className="cin" type="text" aria-label="Remark 2" value={l?.remark2} onChange={l?.on?.remark2} style={{"width":"100px"}} />
                              </td>
                              <td className="c" tabIndex="0" data-stop="1">
                                {l?.hsn}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.stock}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.ppcs}
                              </td>
                              <td className="r c" tabIndex="0" data-stop="1">
                                {l?.pq}
                              </td>
                              <td id={l?.idAmt} className="r" tabIndex="0" data-stop="1" onKeyDown={l?.amtKey}>
                                {l?.amt}
                              </td>
                              <td tabIndex="0" data-stop="1">
                                <span className={l?.stc}>
                                  {l?.st}
                                </span>
                              </td>
                            </tr>
                          </Fragment>
                        ))}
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
                          <td className="r">
                            {v.tt?.pcs}
                          </td>
                          <td />
                          <td className="r">
                            {v.tt?.qty}
                          </td>
                          <td />
                          <td />
                          <td className="r">
                            {v.tt?.fr}
                          </td>
                          {v.showC ? (
                            <>
                              <td />
                              <td className="r">
                                {v.tt?.cg}
                              </td>
                              <td />
                              <td className="r">
                                {v.tt?.sg}
                              </td>
                            </>
                          ) : null}
                          {v.showI ? (
                            <>
                              <td />
                              <td className="r">
                                {v.tt?.ig}
                              </td>
                            </>
                          ) : null}
                          <td />
                          <td />
                          <td />
                          <td />
                          <td className="r">
                            {v.tt?.ppcs}
                          </td>
                          <td className="r">
                            {v.tt?.pq}
                          </td>
                          <td className="r">
                            {v.tt?.amt}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </>
                ) : null}
              </div>
            </section>
            <section className={v.ftCls} aria-label="Totals">
              <div className="mini">
                <table>
                  <thead>
                    <tr>
                      <th>
                        Discount type
                      </th>
                      <th className="r">
                        Per (%)
                      </th>
                      <th className="r">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v.dsc || []).map((d, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td>
                            <input className="cin" type="text" aria-label="Discount type" value={d?.l} onChange={d?.onL} style={{"width":"84px"}} />
                          </td>
                          <td>
                            <input className="cin r" type="text" inputMode="decimal" aria-label="Per (%)" value={d?.p} onChange={d?.onP} style={{"width":"44px"}} />
                          </td>
                          <td>
                            <input className="cin r" type="text" inputMode="decimal" aria-label="Amount" value={d?.v} onChange={d?.onV} style={{"width":"62px"}} />
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              {v.vat ? (
                <>
                  <div className="mini">
                    <table>
                      <thead>
                        <tr>
                          <th>
                            Tax Summary
                          </th>
                          <th className="r">
                            Total
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.taxRows || []).map((x, $index) => (
                          <Fragment key={$index}>
                            <tr>
                              <td>
                                {x?.l}
                              </td>
                              <td className="r">
                                {x?.v}
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                        {v.noTax ? (
                          <>
                            <tr>
                              <td className="muted">
                                —
                              </td>
                              <td />
                            </tr>
                          </>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
              <div className="tot">
                <div className="trow ta">
                  <div className="oc">
                    <label>
                      Qty.
                    </label>
                    <span className="tv">
                      {v.am?.qty}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      Sq.Ft/Mt/Pieces
                    </label>
                    <span className="tv">
                      {v.am?.pcs}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      Gross. Amt
                    </label>
                    <span className="tv">
                      {v.am?.gross}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      Dis Amt
                    </label>
                    <span className="tv">
                      {v.am?.disc}
                    </span>
                  </div>
                  {v.vat ? (
                    <>
                      <div className="oc">
                        <label>
                          Excise
                        </label>
                        <span className="tv">
                          {v.am?.excise}
                        </span>
                      </div>
                    </>
                  ) : null}
                  <div className="oc">
                    <label>
                      Gr. Total
                    </label>
                    <span className="tv">
                      {v.am?.grand}
                    </span>
                  </div>
                </div>
                <div className={v.tbCls}>
                  <div className="oc">
                    <label htmlFor="o-tr">
                      Transportation
                    </label>
                    <div className="fw">
                      <Lookup fid="o-tr" cls="fi" rows={v.lkx?.transporters} cols={v.lkx?.transCols} value={v.f?.transporterId} onPick={v.pickTo?.transporterId} ph="Transportation" noun="transporter" />
                    </div>
                  </div>
                  <div className="oc">
                    <label htmlFor="o-ot">
                      Order Type
                    </label>
                    <select id="o-ot" className="fi" value={v.f?.orderType} onChange={v.set?.orderType}>
                      {(v.opt?.orderTypes || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o?.v}>
                            {o?.l}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                  </div>
                  {v.vat ? (
                    <>
                      <div className="oc">
                        <label htmlFor="o-va">
                          Amt.(Add To Net Vat)
                        </label>
                        <input id="o-va" className="fi r" type="text" inputMode="decimal" value={v.f?.vatAddLess} onChange={v.set?.vatAddLess} />
                      </div>
                      <div className="oc">
                        <label>
                          Net Vat Amt
                        </label>
                        <span className="tv">
                          {v.am?.netVat}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="trow tc">
                  <div className="sp" />
                  <div className="oc">
                    <label htmlFor="o-al2">
                      Add/Less
                    </label>
                    <input id="o-al2" className="fi r" type="text" inputMode="decimal" value={v.f?.addLess2} onChange={v.set?.addLess2} />
                  </div>
                  <div className="oc">
                    <label htmlFor="o-al">
                      Amount.(+)(-)
                    </label>
                    <input id="o-al" className="fi r" type="text" inputMode="decimal" value={v.f?.addLess} onChange={v.set?.addLess} />
                  </div>
                  <div className="oc">
                    <label htmlFor="o-net">
                      Net Amount
                    </label>
                    <span id="o-net" className="tv big" tabIndex="0" data-stop="1">
                      {v.am?.net}
                    </span>
                  </div>
                </div>
                <div className="oc">
                  <label htmlFor="o-rm">
                    Remark
                  </label>
                  <input id="o-rm" className="fi" type="text" value={v.f?.remark} onChange={v.set?.remark} />
                </div>
              </div>
            </section>
          </div>
          <div className="act">
            <button className="btn" type="button" onClick={v.openTerms} data-enter="skip">
              Terms
            </button>
            {' '}
            <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
              {v.note}
            </span>
            <div style={{"flex":"1"}} />
            {v.shareId ? (
              <>
                <Share vid={v.shareId} />
              </>
            ) : null}
            {' '}
            {v.isRec ? (
              <>
                <button className="btn" type="button" onClick={v.print} data-enter="skip">
                  Print
                </button>
              </>
            ) : null}
            {' '}
            {v.ua?.can ? (
              <>
                <select className="btn" aria-label="Update to all transaction" value="" onChange={v.ua?.pick} data-enter="skip" style={{"maxWidth":"230px"}}>
                  <option value="">
                    Update To All Transaction…
                  </option>
                  <option value="broker">
                    Update Broker To All Transaction
                  </option>
                  <option value="salesPerson">
                    Update Sale Person To All Transaction
                  </option>
                  <option value="creditDays">
                    Update Crdays To All Transaction
                  </option>
                </select>
              </>
            ) : null}
            {' '}
{v.canUd ? (
              <>
                <button className="btn" type="button" onClick={v.openUd} data-enter="skip">
                  Upload Document
                </button>
                {' '}
              </>
            ) : null}
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
              {v.saveLabel}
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
              Close
            </DcLink>
          </div>
          {v.ua?.open ? (
            <>
              <div style={{"position":"fixed","inset":"0","background":"rgba(0,0,0,.45)","display":"flex","alignItems":"center","justifyContent":"center","zIndex":"60"}}>
                <div role="dialog" aria-label={v.ua?.title} style={{"background":"var(--s1, #1E1E1E)","border":"1px solid var(--bd2, #383838)","borderRadius":"12px","padding":"18px","width":"420px","display":"flex","flexDirection":"column","gap":"10px"}}>
                  <div style={{"fontWeight":"600"}}>
                    {v.ua?.title}
                  </div>
                  <div style={{"fontSize":"13px"}} className="muted">
                    {v.ua?.what}
                  </div>
                  <div style={{"display":"flex","gap":"8px"}}>
                    <label style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px","flex":"1"}}>
                      Transaction From :
                      <input className="fi" type="text" aria-label="Transaction From" value={v.ua?.from} onChange={v.ua?.setFrom} />
                    </label>
                    <label style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px","flex":"1"}}>
                      Transaction To :
                      <input className="fi" type="text" aria-label="Transaction To" value={v.ua?.to} onChange={v.ua?.setTo} />
                    </label>
                  </div>
                  <label style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                    Password
                    <input className="fi" type="password" aria-label="Password" value={v.ua?.pw} onChange={v.ua?.setPw} autoComplete="current-password" />
                  </label>
                  <div style={{"fontSize":"13px","color":"#EF4444"}}>
                    {v.ua?.err}
                  </div>
                  <div style={{"display":"flex","gap":"8px","justifyContent":"flex-end"}}>
                    <button className="btn gh" type="button" onClick={v.ua?.close} data-enter="skip">
                      Cancel
                    </button>
                    <button className="btn pr" type="button" onClick={v.ua?.ok} data-enter="skip">
                      {v.ua?.btn}
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : null}
          <div className="addr">
            <span>
              {"Party: "}
              <b>
                {v.addr?.p}
              </b>
            </span>
            <span>
              {"Delivery: "}
              <b>
                {v.addr?.d}
              </b>
            </span>
          </div>
        </div>
        <div className="aiw">
          <Assistant page={v.aiPage} />
        </div>
        {v.gp?.open ? (
          <>
            <div className="ov" onMouseDown={v.gp?.backdrop}>
              <div className="dlg gw" role="dialog" aria-modal="true" aria-label="Grade Wise Rate" data-entry="1">
                <div className="dh">
                  <b>
                    Grade Wise Rate
                  </b>
                  <span>
                    {v.gp?.title}
                  </span>
                </div>
                <div className="db">
                  <div className="tw">
                    <table>
                      <thead>
                        <tr>
                          <th className="r">
                            #
                          </th>
                          <th>
                            Grade
                          </th>
                          <th className="r">
                            Rate
                          </th>
                          <th className="r">
                            RD
                          </th>
                          <th className="r">
                            RD(%)
                          </th>
                          <th className="r">
                            QD
                          </th>
                          <th className="r">
                            CD
                          </th>
                          <th className="r">
                            Usd Rate
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.gp?.rows || []).map((g, $index) => (
                          <Fragment key={$index}>
                            <tr className="gprow">
                              <td className="n">
                                {g?.n}
                              </td>
                              <td>
                                <span style={{"display":"block","width":"200px"}}>
                                  <Lookup fid={g?.idGrade} cls="cin" rows={v.lkx?.grades} cols={v.lkx?.gradeCols} value={g?.grade} onPick={g?.pick} ph="Grade" aria="Grade" noun="grade" exit="table" />
                                </span>
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Rate" value={g?.rate} onChange={g?.on?.rate} style={{"width":"90px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="RD" value={g?.rd} onChange={g?.on?.rd} style={{"width":"70px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="RD(%)" value={g?.rdp} onChange={g?.on?.rdp} style={{"width":"70px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="QD" value={g?.qd} onChange={g?.on?.qd} style={{"width":"70px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="CD" value={g?.cd} onChange={g?.on?.cd} style={{"width":"70px"}} />
                              </td>
                              <td>
                                <input className="cin r" type="text" inputMode="decimal" aria-label="Usd Rate" value={g?.usd} onChange={g?.on?.usd} style={{"width":"80px"}} />
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="df gprows">
                  <span className="err" role="alert">
                    {v.gp?.err}
                  </span>
                  <button className="btn gh" type="button" onClick={v.gp?.close} data-enter="skip">
                    {"Cancel "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                  <button className="btn pr" type="button" onClick={v.gp?.save} data-save="1">
                    {"Save "}
                    <kbd>
                      F2
                    </kbd>
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {' '}
        {v.pd?.open ? (
          <>
            <div className="ov" onMouseDown={v.pd?.backdrop}>
              <div className="dlg pw" role="dialog" aria-modal="true" aria-label={v.pd?.label}>
                <div className="dh">
                  <b>
                    {v.pd?.label}
                  </b>
                  <span>
                    {v.pd?.title}
                  </span>
                </div>
                <div className="db">
                  {v.pd?.has ? (
                    <>
                      <div className="tw">
                        <table>
                          <thead>
                            <tr>
                              <th>
                                Ord No
                              </th>
                              <th>
                                Date
                              </th>
                              <th>
                                Party Name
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
                                Grd Rmk
                              </th>
                              <th className="r">
                                Rate
                              </th>
                              <th className="r">
                                Qty.
                              </th>
                              <th className="r">
                                Pending Qty
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(v.pd?.rows || []).map((p, $index) => (
                              <Fragment key={$index}>
                                <tr>
                                  <td>
                                    {p?.no}
                                  </td>
                                  <td>
                                    {p?.dt}
                                  </td>
                                  <td>
                                    {p?.party}
                                  </td>
                                  <td>
                                    {p?.item}
                                  </td>
                                  <td>
                                    {p?.brand}
                                  </td>
                                  <td>
                                    {p?.lot}
                                  </td>
                                  <td>
                                    {p?.grade}
                                  </td>
                                  <td className="r">
                                    {p?.rate}
                                  </td>
                                  <td className="r">
                                    {p?.qty}
                                  </td>
                                  <td className="r">
                                    {p?.pq}
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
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
                              <td className="r">
                                {v.pd?.tq}
                              </td>
                              <td className="r">
                                {v.pd?.tp}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </>
                  ) : null}
                  {v.pd?.none ? (
                    <>
                      <div className="pempty">
                        {v.pd?.msg}
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="df">
                  <span style={{"flex":"1"}} />
                  <button id="pd-close" className="btn pr" type="button" onClick={v.pd?.close}>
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
        {v.tm?.open ? (
          <>
            <div className="ov" onMouseDown={v.tm?.backdrop}>
              <div className="dlg tmw" role="dialog" aria-modal="true" aria-label="Terms" data-entry="1">
                <div className="dh">
                  <b>
                    Terms
                  </b>
                  <span>
                    {v.recNo}
                  </span>
                </div>
                <div className="db">
                  <div className="tmg">
                    <label>
                      Delivery Terms
                      <textarea id="tm-dly" className="fi" value={v.tm?.v?.dly} onChange={v.tm?.on?.dly} />
                    </label>
                    {' '}
                    <label>
                      Payment Terms
                      <textarea className="fi" value={v.tm?.v?.pay} onChange={v.tm?.on?.pay} />
                    </label>
                    {' '}
                    <label>
                      Dispatch Instruction
                      <textarea className="fi" value={v.tm?.v?.dispatch} onChange={v.tm?.on?.dispatch} />
                    </label>
                    {' '}
                    <label>
                      {"Terms & condition"}
                      <textarea className="fi" value={v.tm?.v?.condition} onChange={v.tm?.on?.condition} />
                    </label>
                    {' '}
                    <label>
                      Other Details
                      <textarea className="fi" value={v.tm?.v?.other} onChange={v.tm?.on?.other} />
                    </label>
                    {' '}
                    <label>
                      Special Instruction
                      <textarea className="fi" value={v.tm?.v?.special} onChange={v.tm?.on?.special} />
                    </label>
                  </div>
                </div>
                <div className="df">
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.tm?.close} data-enter="skip">
                    {"Cancel "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                  <button className="btn pr" type="button" onClick={v.tm?.ok} data-save="1">
                    {"OK "}
                    <kbd>
                      F2
                    </kbd>
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {v.ud ? <UploadDocument entity="voucher" id={v.ud.id} title={v.ud.title} onClose={v.ud.close} /> : null}
      </div>
      </>
    );
  }
}

export default function OrderEntry(props) {
  const theme = useTheme();
  return <OrderEntryView {...props} theme={theme} />;
}
