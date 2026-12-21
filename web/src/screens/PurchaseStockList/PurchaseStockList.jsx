/* eslint-disable */
// PurchaseStockList — converted 1:1 from the YarnFlow design (PurchaseStockList.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateRange from '@/components/DateRange/DateRange';
import Sidebar from '@/components/Sidebar/Sidebar';



/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { f: { mode: 'open', from: '', to: '', company: '', q: '' }, data: null, on: {}, focus: null, dd: {}, note: '', err: false, busy: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  componentDidMount() {
    this.init();
    // the old toolbar keys of this list: Open-F2, Hold-F6, Stock Clear-F11, ReOpen-F12
    this._key = (e) => { const k = { F2: () => this.setLock(false), F6: () => this.setLock(true), F11: () => this.setClear(true), F12: () => this.setClear(false) }[e.key]; if (k) { e.preventDefault(); k(); } };
    try { window.addEventListener('keydown', this._key); } catch (e) {}
  }
  componentWillUnmount() { try { window.removeEventListener('keydown', this._key); } catch (e) {} }
  async init() {
    const api = this.api(); if (!api) return;
    // the old list is of the company open (ComCode = this company)
    try { const fl = await api.get('/outstanding-print/filters'); this.setState({ fl, ready: true, f: { ...this.state.f, company: String(api.session.companyId || '') } }, () => this.load()); }
    catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async load() {
    const api = this.api(); if (!api) return; const f = this.state.f;
    this.setState({ busy: true, note: 'Loading…', err: false });
    try { const data = await api.get('/reports/purchase-stock', { mode: f.mode, from: this.iso(f.from) || undefined, to: this.iso(f.to) || undefined, companies: f.company || undefined, q: f.q || undefined, all: '1' }); this.setState({ data, on: {}, busy: false, note: '' }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async loadDd(id) {
    const api = this.api(); if (!api || !id || this.state.dd[id]) return;
    try { const r = await api.get('/reports/purchase-stock/' + id + '/deliveries'); this.setState({ dd: { ...this.state.dd, [id]: r } }); } catch (e) { this.setState({ dd: { ...this.state.dd, [id]: { title: api.message(e), rows: [] } } }); }
  }
  ticked() { const ids = Object.keys(this.state.on).filter((k) => this.state.on[k]).map(Number); return ids.length ? ids : this.state.focus ? [this.state.focus] : []; }
  label(ids) { const src = (this.state.data || { rows: [] }).rows; return [...new Set(src.filter((r) => ids.indexOf(r.id) >= 0).map((r) => String(r.number).replace(/\/\d{2}-\d{2}$/, '')))].join(', '); }
  async setClear(clear) {
    const api = this.api(); if (!api) return; const ids = this.ticked();
    if (!ids.length) { this.setState({ note: 'Select a purchase first', err: true }); return; }
    if (!window.confirm(clear ? 'Are You Sure Want To Clear Stock Purchase No : ' + this.label(ids) + ' ?' : 'Are You Sure Want To ReOpen Stock Purchase No : ' + this.label(ids) + ' ?')) return;
    this.setState({ busy: true });
    try { await api.put('/reports/purchase-stock/clear', { lineIds: ids, clear }); await this.load(); this.setState({ note: clear ? 'Stock Clear Successfully........' : 'ReOpen Successfully', err: false }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async setLock(lock) {
    const api = this.api(); if (!api) return; const ids = this.ticked();
    if (!ids.length) { this.setState({ note: 'Select a purchase first', err: true }); return; }
    if (!window.confirm((lock ? 'Are You Sure Want To Hold No : ' : 'Are You Sure Want To Open No : ') + this.label(ids))) return;
    this.setState({ busy: true });
    try { await api.put('/reports/purchase-stock/lock', { lineIds: ids, lock }); await this.load(); this.setState({ note: lock ? 'Hold Successfully' : 'Open Successfully', err: false }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const f = st.f; const live = !!this.api() && !!st.ready;
    const n3 = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    const n2 = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const n0 = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    const set = {}; ['from', 'to', 'company', 'q'].forEach((k) => { set[k] = (e) => { const v = e.target.value; this.setState({ f: { ...this.state.f, [k]: v } }, () => { if (k === 'company') this.load(); }); }; });
    set.range = ({ from, to }) => this.setState({ f: { ...this.state.f, from, to } }, () => this.load());
    // the old Status: Pending, Clear, All, Hold (locked purchases)
    const modes = [['open', 'Pending'], ['clear', 'Clear'], ['all', 'All'], ['lock', 'Hold']].map(([v, l]) => ({ l, c: f.mode === v ? 'on' : '', go: () => this.setState({ f: { ...this.state.f, mode: v }, focus: null }, () => this.load()) }));
    const src = live && st.data ? st.data.rows : [];
    // the old Purchase Stock List columns (saved layout PendingOrder/PurchaseStockList), captions and order as there
    const C = [['number', 'Purchase Id', (v) => String(v || '').replace(/\/\d{2}-\d{2}$/, '')], ['date', 'Purchase Date', (v) => this.dmy(v)], ['invNo', 'Pur Inv No'], ['challanNo', 'Challan No'], ['challanDate', 'Challan Date', (v) => this.dmy(v)],
      ['party', 'Party Name'], ['itemName', 'Item Name'], ['brand', 'Brand'], ['lot', 'Lot No'], ['grade', 'Grade'], ['cops', 'Cops', n0, 1], ['w', 'Pur. Qty', n3, 1, 1], ['dispatchQty', 'Dis. Qty', n3, 1, 1], ['pendingQty', 'Pending Qty', n3, 1, 1],
      ['pendingBox', 'Pending Box', n0, 1, 1], ['rate', 'Pur Rate', n2, 1], ['avgRate', 'Avg Rate', (v) => (v === null || v === undefined || v === '' ? '' : n2(v)), 1], ['godown', 'Godown'], ['transporter', 'Transpoter'], ['deliveryParty', 'Delivery Party'],
      ['supplier', 'Supplier Name'], ['lrNo', 'Pur Lr No'], ['companyName', 'Company Name'], ['vehicle', 'Vehical No'], ['dispatchCops', 'Dis.Cops', n0, 1], ['pendingCops', 'Pending Cops', n0, 1], ['lockL', 'Is Lock'],
      ['usd', 'Per Unit Rate(Usd)', n2, 1], ['exch', 'Exchange Rate', n2, 1], ['usdAmt', 'Amount(Usd)', n2, 1], ['taxable', 'Amount(Inr)', n2, 1, 1], ['purType', 'Pur Type']];
    const val = (r, k) => (k === 'pendingCops' ? (Number(r.cops) || 0) - (Number(r.dispatchCops) || 0) : k === 'lockL' ? (r.lock ? 'True' : 'False') : k === 'usd' || k === 'exch' || k === 'usdAmt' ? 0 : r[k]);
    const rows = src.map((r) => { const on = !!st.on[r.id]; return { on, rc: r.id === st.focus ? 'on' : '', tog: () => this.setState({ on: { ...this.state.on, [r.id]: !on } }),
      focus: (e) => { if (e && e.target && e.target.closest && e.target.closest('input')) return; this.setState({ focus: r.id }); this.loadDd(r.id); },
      cells: C.map(([k, , fm, rt]) => { const v = val(r, k); return { v: v === null || v === undefined || v === '' ? '' : fm ? fm(v) : v, c: rt ? 'r' : '' }; }) }; });
    const foot = C.map(([k, , fm, rt, sum], i) => ({ c: rt ? 'r' : '', v: i === 0 ? n0(src.length) : sum ? fm(src.reduce((a, r) => a + (Number(val(r, k)) || 0), 0)) : '' }));
    const DDC = [['scheduleNo', 'Schedule No'], ['scheduleDate', 'Schedule Date'], ['saleBillNo', 'Sale Bill No'], ['partyName', 'Party Name'], ['deliveryParty', 'Delivery Party'], ['purchaseNo', 'Purchase No'], ['purChNo', 'Pur Ch No'],
      ['boxes', 'Total Cartton', 0], ['qty', 'Total Qty', 3], ['bookName', 'Book Name'], ['transporter', 'Transpoter'], ['companyName', 'Company Name'], ['lot', 'Lot No'], ['grade', 'Grade'], ['lrNo', 'Lr No'], ['actChallanNo', 'Act Challan No'], ['actChallanDt', 'Act Challan Dt']];
    const ddr = st.focus ? st.dd[st.focus] : null; const ddRows = ddr ? ddr.rows : [];
    const fmt = (v, d) => (d === 0 ? n0(v) : n3(v));
    const dd = { title: ddr ? ddr.title : 'Delivery Details', heads: DDC.map(([, l, d]) => ({ l, c: d !== undefined ? 'r' : '' })),
      rows: ddRows.map((x) => ({ cells: DDC.map(([k, , d]) => ({ v: d !== undefined ? fmt(x[k], d) : x[k], c: d !== undefined ? 'r' : '' })) })),
      foot: DDC.map(([k, , d], i) => ({ v: i === 0 ? String(ddRows.length) : d !== undefined ? fmt(ddRows.reduce((a, x) => a + (Number(x[k]) || 0), 0), d) : '', c: d !== undefined ? 'r' : '' })),
      none: ddRows.length === 0, noneL: !st.focus ? 'Click a purchase above to see what was dispatched from it' : ddr ? 'Nothing dispatched from this purchase yet' : 'Loading…' };
    const ticked = src.filter((r) => st.on[r.id]);
    const excel = async () => {
      const X = await import('@e965/xlsx');
      const aoa = [C.map((c) => c[1])].concat(src.map((r) => C.map(([k]) => { const v = val(r, k); return v === null || v === undefined ? '' : v; })));
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), 'Purchase Stock List'); X.writeFile(wb, 'PurchaseStockList.xlsx');
    };
    return {
      theme, f, set, modes, companies: ((st.fl || {}).companies || []).map((c) => ({ v: String(c.id), l: (c.code ? c.code + ' — ' : '') + c.name })),
      heads: C.map(([, l, , rt]) => ({ l, c: rt ? 'r' : '' })), rows, foot, dd, empty: rows.length === 0, emptyL: st.busy ? 'Loading…' : 'Nothing in this list',
      allOn: rows.length > 0 && ticked.length === rows.length, togAll: () => { const on = {}; if (ticked.length !== rows.length) src.forEach((r) => { on[r.id] = true; }); this.setState({ on }); },
      clear: () => this.setClear(true), reopen: () => this.setClear(false), lock: () => this.setLock(true), unlock: () => this.setLock(false), excel, refresh: () => this.load(), busy: !!st.busy, note: st.note, noteCls: st.err ? 'tag t-red' : 'muted'
    };
  }
}

/* ----- view ----- */
class PurchaseStockListView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <style>
        {"tr.on>td{background:rgba(59,130,246,.22)!important} *{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased} .dark{--bg:#141414;--sb:#1B1B1B;--s1:#1E1E1E;--s2:#262626;--s3:#2E2E2E;--bd:#262626;--bd2:#383838;--t1:#EDEDED;--t2:#B5B5B5;--t3:#8F8F8F;--ib:#F5F5F5;--it:#171717;--pop:#1E1E1E;color-scheme:dark} .light{--bg:#F4F3F0;--sb:#ECEBE7;--s1:#EEEDE9;--s2:#E7E6E1;--s3:#DEDCD6;--bd:#E1DFD9;--bd2:#D2CFC8;--t1:#1C1B19;--t2:#4A4844;--t3:#625F59;--ib:#1C1B19;--it:#FFFFFF;--pop:#FAF9F7;color-scheme:light} .app{display:flex;height:100vh;overflow:hidden;background:var(--bg);color:var(--t1)} a{color:inherit;text-decoration:none} button,input,select,textarea{font:inherit;color:inherit} .sbw{flex:0 0 236px;height:100%;overflow-y:auto;background:var(--sb);border-right:1px solid var(--bd)} .main{flex:1 1 auto;min-width:0;height:100%;display:flex;flex-direction:column;overflow:hidden} .main>*{flex:none} .hdr{display:flex;align-items:center;gap:8px;min-height:56px;padding:10px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap} .bc{display:flex;align-items:center;gap:8px;font-size:17px;flex:1 1 auto;min-width:0;white-space:nowrap} .bc .m{color:var(--t3)} .bc a.m{cursor:pointer;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} .btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:0;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2);color:var(--t1)} .btn:hover{background:var(--s3)} .btn.pr{background:var(--ib);color:var(--it)} .btn.sm{height:30px;padding:0 10px;font-size:13px} .btn.gh{background:transparent}.btn.gh:hover{background:var(--s2)} .btn.no{background:rgba(239,68,68,.14);color:#F87171} .btn.ok{background:#16A34A;color:#fff} .inp{height:32px;border-radius:8px;border:1px solid transparent;background:var(--s2);padding:0 10px;font-size:14px;color:var(--t1);min-width:0} .inp::placeholder{color:var(--t3)} .muted{color:var(--t3)}.t2{color:var(--t2)} .tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:11.5px;font-weight:500;white-space:nowrap;background:var(--s2);color:var(--t2)} .t-green{background:rgba(34,197,94,.14);color:#4ADE80}.t-orange{background:rgba(249,115,22,.15);color:#FB923C}.t-red{background:rgba(239,68,68,.15);color:#F87171}.t-blue{background:rgba(59,130,246,.16);color:#60A5FA}.t-gray{background:var(--s2);color:var(--t2)}.t-purple{background:rgba(168,85,247,.16);color:#C084FC} .light .t-green{color:#15803D}.light .t-orange{color:#C2410C}.light .t-red{color:#B91C1C}.light .t-blue{color:#1D4ED8}.light .t-purple{color:#7E22CE} .tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--bd);overflow-x:auto;scrollbar-width:none} .tab{display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--t3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;white-space:nowrap} .tab:hover{color:var(--t1)} .tab.on{color:var(--t1);border-bottom-color:var(--t1)} .tab .n{font-size:12px;background:var(--s2);border-radius:6px;padding:0 6px;color:var(--t2);font-variant-numeric:tabular-nums} .dot{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.dot::before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--c,#8F8F8F)} .fbar{display:flex;align-items:center;gap:8px;padding:8px 20px;flex-wrap:wrap} .bulk{display:flex;align-items:center;gap:8px;padding:6px 20px;background:rgba(59,130,246,.10);border-top:1px solid rgba(59,130,246,.25);border-bottom:1px solid rgba(59,130,246,.25);flex-wrap:wrap;font-size:13.5px} .okbar{display:flex;align-items:center;gap:10px;margin:0 20px 8px;padding:8px 12px;border-radius:8px;background:rgba(34,197,94,.12);color:#4ADE80;font-size:13.5px} .light .okbar{color:#15803D} .okbar button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer} .reg{flex:1 1 auto!important;min-height:0;overflow:auto;margin:0 20px 12px;border:1px solid var(--bd);border-radius:10px} table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .reg>table.cft{min-height:100%} thead th{background:var(--s1);color:var(--t3);font-weight:400;text-align:left;padding:0 9px;white-space:nowrap;border-bottom:1px solid var(--bd)} td{padding:0 9px;border-bottom:1px solid var(--bd);white-space:nowrap} .r{text-align:right;font-variant-numeric:tabular-nums} .cbx{width:15px;height:15px;margin:0;accent-color:#3B82F6;vertical-align:middle;cursor:pointer} .reg tbody tr:nth-child(even)>td{background:rgba(255,255,255,.04)} .light .reg tbody tr:nth-child(even)>td{background:#EEEDE9} .reg tbody tr:hover>td{background:var(--s2)} .reg tbody tr.sel>td{background:rgba(59,130,246,.22)!important} .light .reg tbody tr.sel>td{background:#DBEAFE!important} .reg tbody tr.sel>td:first-child{box-shadow:inset 3px 0 0 #3B82F6} .cft tbody tr:not(.fillr):not(.more){cursor:pointer;user-select:none} .cft tbody tr.fillr>td{height:auto!important;padding:0!important;border:0!important;background:transparent!important} .cft tbody tr.more>td{height:40px!important;text-align:center;color:var(--t3);font-size:13px;background:transparent!important} .cft tfoot td{position:sticky;bottom:0;z-index:4;background:var(--s2);font-weight:600;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .cft td.lnk{color:var(--t1);font-weight:500;text-decoration:underline;text-decoration-color:var(--bd2);text-underline-offset:3px} .spin{display:inline-block;width:12px;height:12px;border:2px solid var(--bd2);border-top-color:#3B82F6;border-radius:50%;animation:sp .8s linear infinite;margin-right:8px;vertical-align:-2px} @keyframes sp{to{transform:rotate(360deg)}} .aiw{flex:none;height:100vh} @media (max-width:760px){.aiw{display:none}.sbw{display:none}} /* gen17: one table size across the app */ table{font-size:13.5px;line-height:18px} thead th{font-size:13px;padding-top:7px;padding-bottom:7px;height:34px} tbody tr>td{height:36px!important;padding-top:3px;padding-bottom:3px} tbody td .sub{font-size:11.5px;line-height:14px} tfoot td{height:38px} table .tag{height:20px;font-size:11.5px;padding:0 7px} table .btn.sm{height:26px;padding:0 9px;font-size:12.5px} table .cin,table .inp{height:28px;font-size:13.5px} .ent{flex:1 1 auto!important;min-height:0;display:flex;flex-direction:column;overflow:auto} .ent>*{flex:none} .sec{padding:10px 20px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:8px} .sh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sh h2{margin:0;font-size:15px;font-weight:600;white-space:nowrap} .props{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--bd);border-radius:12px;overflow:hidden} .pg{display:flex;flex-direction:column;padding:4px 0 6px;min-width:0} .pg+.pg{border-left:1px solid var(--bd)} .pgt{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--t3);padding:5px 14px 1px} .pr{display:grid;grid-template-columns:112px minmax(0,1fr) auto;align-items:center;gap:6px;padding:0 10px 0 14px;min-height:28px} .pr:hover{background:var(--s1)} .pr label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .pv{height:26px;border:1px solid transparent;border-radius:7px;background:transparent;padding:0 8px;font-size:13.5px;color:var(--t1);width:100%;min-width:0} .pv:hover{background:var(--s2)}.pv:focus{outline:0;border-color:#3B82F6;background:var(--bg)} .pv[readonly]{color:var(--t2)}.pv[readonly]:hover{background:transparent} .pv::placeholder{color:var(--t3)} select.pv{cursor:pointer} .pr .unit{font-size:12px;color:var(--t3);white-space:nowrap} .sec.items{flex:1 1 auto!important;min-height:250px} .tw{flex:1 1 auto;min-height:0;overflow:auto;border:1px solid var(--bd);border-radius:10px} .it thead th{position:sticky;top:0;z-index:2} .it tbody td{height:36px} .it tfoot td{position:sticky;bottom:0;background:var(--s2);font-weight:600;height:38px;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .it td.n{color:var(--t3);width:34px} .it td.nm{font-weight:500} .cin{height:28px;border:1px solid var(--bd2);border-radius:6px;background:transparent;padding:0 7px;font-size:13.5px;color:var(--t1);width:100%;min-width:64px} .cin:focus{outline:0;border-color:#3B82F6} .cin::placeholder{color:var(--t3)} .cols3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px} .box{border:1px solid var(--bd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0} .box h3{margin:0 0 3px;font-size:13px;font-weight:600} .kv{display:flex;justify-content:space-between;gap:12px;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums} .kv span:first-child{color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .kv span:last-child{white-space:nowrap} .kv.big{border-top:1px dashed var(--bd2);padding-top:6px;margin-top:3px}.kv.big span:first-child{color:var(--t1);font-weight:600}.kv.big span:last-child{font-size:18px;font-weight:600} .flg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px} .fl{display:flex;flex-direction:column;gap:1px;min-width:0} .fl label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .fl .inp{height:28px;font-size:13px;width:100%;padding:0 8px} .fl label{font-size:11.5px} .actbar{display:flex;align-items:center;gap:6px;padding:10px 20px;border-top:1px solid var(--bd);flex-wrap:wrap} .actbar .btn{height:32px} .actbar select.inp{width:110px;height:32px} @media (max-width:1180px){.props,.cols3{grid-template-columns:repeat(2,minmax(0,1fr))}.pg:nth-child(3){grid-column:1 / -1;border-left:0;border-top:1px solid var(--bd)}} /* gen19: breadcrumb parent is a clear link back */ .bc a.m{cursor:pointer;text-decoration:none;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px;transition:background .12s,color .12s} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} /* gen27: collapsible sidebar */ .sbw{transition:flex-basis .18s ease,width .18s ease} .sbw:has(.sbc){flex:0 0 64px!important;width:64px!important;max-width:64px!important;min-width:64px!important} .t-red-x{color:#F87171} .light .t-red-x{color:#B91C1C} .seg2{display:inline-flex;background:var(--s2);border-radius:8px;padding:2px;gap:2px} .seg2 button{border:0;background:transparent;border-radius:6px;padding:5px 12px;font-size:13px;cursor:pointer;color:var(--t2)} .seg2 button.on{background:var(--bg);color:var(--t1);box-shadow:0 0 0 1px var(--bd2)}"}
      </style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="tstk" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Stock Ledger
              </span>
              <span className="m">
                /
              </span>
              <span>
                Purchase Stock List
              </span>
            </div>
            <span className={v.noteCls} style={{"fontSize":"13px"}} role="status">
              {v.note}
            </span>
            {' '}
            <button className="btn" type="button" onClick={v.unlock} disabled={v.busy}>
              Open-F2
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.lock} disabled={v.busy}>
              Hold-F6
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.clear} disabled={v.busy}>
              Stock Clear-F11
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.reopen} disabled={v.busy}>
              ReOpen-F12
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.excel}>
              Export To Excel
            </button>
            {' '}
            <button className="btn pr" type="button" onClick={v.refresh}>
              Refresh
            </button>
          </header>
          <div className="ent">
            <section className="sec" style={{"flex":"1 1 auto","minHeight":"0","display":"flex","flexDirection":"column"}}>
              <div style={{"display":"flex","gap":"10px","flexWrap":"wrap","alignItems":"end"}}>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Status
                  </label>
                  <div className="seg2">
                    {(v.modes || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <button type="button" className={o?.c} onClick={o?.go}>
                          {o?.l}
                        </button>
                      </Fragment>
                    ))}
                  </div>
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Date range
                  </label>
                  <DateRange from={v.f?.from} to={v.f?.to} onRange={v.set?.range} />
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","width":"230px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Company
                  </label>
                  <select className="inp" aria-label="Company" value={v.f?.company} onChange={v.set?.company}>
                    <option value="">
                      All companies
                    </option>
                    {(v.companies || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","width":"260px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Search
                  </label>
                  <input className="inp" type="text" aria-label="Search" value={v.f?.q} onChange={v.set?.q} placeholder="Item, party, lot, challan, Pur no." />
                </div>
              </div>
              <div className="tw" style={{"flex":"1 1 auto","minHeight":"200px"}}>
                <table className="it" style={{"whiteSpace":"nowrap"}}>
                  <thead>
                    <tr>
                      <th>
                        <input type="checkbox" aria-label="Select all" checked={v.allOn} onChange={v.togAll} />
                      </th>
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
                    {(v.rows || []).map((x, $index) => (
                      <Fragment key={$index}>
                        <tr className={x?.rc} onClick={x?.focus}>
                          <td>
                            <input type="checkbox" aria-label="Select" checked={x?.on} onChange={x?.tog} />
                          </td>
                          {(x?.cells || []).map((c, $index) => (
                            <Fragment key={$index}>
                              <td className={c?.c}>
                                {c?.v}
                              </td>
                            </Fragment>
                          ))}
                        </tr>
                      </Fragment>
                    ))}
                    {v.empty ? (
                      <>
                        <tr>
                          <td colSpan="40" className="muted" style={{"textAlign":"center","padding":"18px"}}>
                            {v.emptyL}
                          </td>
                        </tr>
                      </>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      {(v.foot || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <td className={c?.c}>
                            {c?.v}
                          </td>
                        </Fragment>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div style={{"marginTop":"10px","fontWeight":"600","fontSize":"13.5px","flex":"none"}}>
                {v.dd?.title}
              </div>
              <div className="tw" style={{"flex":"none","maxHeight":"200px"}}>
                <table className="it" style={{"whiteSpace":"nowrap"}}>
                  <thead>
                    <tr>
                      {(v.dd?.heads || []).map((h, $index) => (
                        <Fragment key={$index}>
                          <th className={h?.c}>
                            {h?.l}
                          </th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(v.dd?.rows || []).map((d, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          {(d?.cells || []).map((c, $index) => (
                            <Fragment key={$index}>
                              <td className={c?.c}>
                                {c?.v}
                              </td>
                            </Fragment>
                          ))}
                        </tr>
                      </Fragment>
                    ))}
                    {v.dd?.none ? (
                      <>
                        <tr>
                          <td colSpan="30" className="muted" style={{"textAlign":"center"}}>
                            {v.dd?.noneL}
                          </td>
                        </tr>
                      </>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr>
                      {(v.dd?.foot || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <td className={c?.c}>
                            {c?.v}
                          </td>
                        </Fragment>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="stock" />
        </div>
      </div>
      </>
    );
  }
}

export default function PurchaseStockList(props) {
  const theme = useTheme();
  return <PurchaseStockListView {...props} theme={theme} />;
}
