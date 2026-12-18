/* eslint-disable */
// AdjustmentModule — converted 1:1 from the YarnFlow design (AdjustmentModule.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';



/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { lk: null, f: { partyId: '', date: this.today(), kind: 'BANK/CASH' }, d: null, sel: null, adj: {}, note: '', err: false, busy: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  async componentDidMount() {
    this._key = (e) => { if (e.key === 'F2') { e.preventDefault(); this.save(); } };
    try { window.addEventListener('keydown', this._key); } catch (e) {}
    const api = this.api(); if (!api) return;
    try { this.setState({ lk: await api.lookups() }); } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  componentWillUnmount() { try { window.removeEventListener('keydown', this._key); } catch (e) {} }
  async show(keepNote) {
    const api = this.api(); const f = this.state.f; if (!api) return;
    if (!f.partyId) { this.setState({ note: 'Please Select Party', err: true }); return; }
    const asOn = this.iso(f.date); if (!asOn) { this.setState({ note: 'Enter the date (dd-mm-yyyy)', err: true }); return; }
    this.setState({ busy: true, note: keepNote || 'Loading…', err: false });
    try { const d = await api.get('/adjustment-module', { partyId: f.partyId, asOn, kind: f.kind }); this.setState({ d, sel: null, adj: {}, busy: false, note: keepNote || '' }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  entry() { const st = this.state; return st.d && st.sel ? st.d.entries.find((e) => e.id === st.sel) : null; }
  used(except) { const a = this.state.adj; return Object.keys(a).filter((k) => String(k) !== String(except)).reduce((s, k) => s + (Number(a[k]) || 0), 0); }
  togBill(b) {
    const st = this.state; const adj = { ...st.adj }; const e = this.entry();
    if (adj[b.id] !== undefined) { delete adj[b.id]; this.setState({ adj }); return; }
    if (!e) { this.setState({ note: 'Select the entry in Bank Details first', err: true }); return; }
    // old: the bill takes what is left of the entry, up to its pending
    const left = Math.round((e.pending - this.used(b.id)) * 100) / 100;
    if (left <= 0) { this.setState({ note: 'Nothing left of the entry to adjust', err: true }); return; }
    adj[b.id] = String(Math.min(left, b.pending)); this.setState({ adj, note: '', err: false });
  }
  async save() {
    const api = this.api(); const st = this.state; if (!api || st.busy) return;
    const e = this.entry(); if (!e) { this.setState({ note: 'you can select only one bank entry', err: true }); return; }
    const bills = Object.keys(st.adj).map((k) => ({ billId: Number(k), amount: Number(st.adj[k]) || 0 })).filter((x) => x.amount > 0);
    if (!bills.length) { this.setState({ note: 'Please Select Bill', err: true }); return; }
    this.setState({ busy: true });
    try { const r = await api.post('/adjustment-module', { partyId: Number(st.f.partyId), asOn: this.iso(st.f.date), entryId: e.id, bills }); api.invalidate && api.invalidate(); await this.show(r.message); }
    catch (er) { this.setState({ busy: false, note: api.message(er), err: true }); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api(); const lk = st.lk;
    const inr = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const d = st.d || (api ? { entries: [], bills: [], kinds: ['BANK/CASH', 'CRNT', 'SALRTN', 'DBNT', 'PURRTN', 'JOUNRAL'] } : { kinds: ['BANK/CASH'], entries: [{ id: 1, number: 'SRC3351/26-27', date: '2026-11-02', ftype: 'BANKREC', bank: 'SURAT PEOPLES BANK', chequeNo: '000123', amount: 279547, pending: 841 }], bills: [{ id: 2, number: 'DBT226/26-27', date: '2026-10-11', ftype: 'DBNT', net: 210, pending: 210, crDays: 0, diffDays: 68 }] });
    const pink = 'background: rgba(255,120,150,.14)';
    const e = this.entry(); const sel = this.used();
    return {
      theme, f: st.f, busy: !!st.busy, kinds: d.kinds || ['BANK/CASH'],
      lkx: { parties: (lk && (lk.parties || lk.customers)) || [], partyCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }] },
      setParty: (r) => this.setState({ f: { ...this.state.f, partyId: r ? String(r.id) : '' }, d: null, sel: null, adj: {} }),
      setDate: (ev) => this.setState({ f: { ...this.state.f, date: ev.target.value } }),
      setKind: (ev) => { const v = ev.target.value; this.setState({ f: { ...this.state.f, kind: v }, d: null, sel: null, adj: {} }, () => { if (this.state.f.partyId) this.show(); }); },
      show: () => this.show(), save: () => this.save(),
      bankCap: st.f.kind === 'BANK/CASH' ? 'Bank Name' : 'Book Name',
      entries: d.entries.map((x) => ({ number: x.number, date: this.dmy(x.date), ftype: x.ftype, bank: x.bank, chq: x.chequeNo || '', amount: inr(x.amount), pending: inr(x.pending), on: st.sel === x.id, st: st.sel === x.id ? pink : '',
        tog: () => { if (st.sel && st.sel !== x.id) { this.setState({ note: 'you can select only one bank entry', err: true }); return; } this.setState({ sel: st.sel === x.id ? null : x.id, adj: {}, note: '', err: false }); } })),
      noEntries: d.entries.length === 0, emptyE: st.d ? 'No entry left to adjust' : 'Select the party and press Show',
      bills: d.bills.map((b) => ({ number: b.number, date: this.dmy(b.date), ftype: b.ftype, net: inr(b.net), pending: inr(b.pending), cr: b.crDays, dd: b.diffDays, on: st.adj[b.id] !== undefined, st: st.adj[b.id] !== undefined ? pink : '', amt: st.adj[b.id] !== undefined ? st.adj[b.id] : '',
        tog: () => this.togBill(b), setAmt: (ev) => { const v = ev.target.value; if (!e) return; const n = Number(v) || 0; const left = e.pending - this.used(b.id); if (n > left + 0.001 || n > b.pending + 0.001) { this.setState({ note: 'Please Select Same Amount As Selected in Bank', err: true }); return; } this.setState({ adj: { ...this.state.adj, [b.id]: v }, note: '', err: false }); } })),
      noBills: d.bills.length === 0,
      totAmt: inr(e ? e.pending : 0), selAmt: inr(sel), balAmt: inr(e ? e.pending - sel : 0),
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted'
    };
  }
}

/* ----- view ----- */
class AdjustmentModuleView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <style>
        {"*{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased} .dark{--bg:#141414;--sb:#1B1B1B;--s1:#1E1E1E;--s2:#262626;--s3:#2E2E2E;--bd:#262626;--bd2:#383838;--t1:#EDEDED;--t2:#B5B5B5;--t3:#8F8F8F;--ib:#F5F5F5;--it:#171717;--pop:#1E1E1E;color-scheme:dark} .light{--bg:#F4F3F0;--sb:#ECEBE7;--s1:#EEEDE9;--s2:#E7E6E1;--s3:#DEDCD6;--bd:#E1DFD9;--bd2:#D2CFC8;--t1:#1C1B19;--t2:#4A4844;--t3:#625F59;--ib:#1C1B19;--it:#FFFFFF;--pop:#FAF9F7;color-scheme:light} .app{display:flex;height:100vh;overflow:hidden;background:var(--bg);color:var(--t1)} a{color:inherit;text-decoration:none} button,input,select,textarea{font:inherit;color:inherit} .sbw{flex:0 0 236px;height:100%;overflow-y:auto;background:var(--sb);border-right:1px solid var(--bd)} .main{flex:1 1 auto;min-width:0;height:100%;display:flex;flex-direction:column;overflow:hidden} .main>*{flex:none} .hdr{display:flex;align-items:center;gap:8px;min-height:56px;padding:10px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap} .bc{display:flex;align-items:center;gap:8px;font-size:17px;flex:1 1 auto;min-width:0;white-space:nowrap} .bc .m{color:var(--t3)} .bc a.m{cursor:pointer;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} .btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:0;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2);color:var(--t1)} .btn:hover{background:var(--s3)} .btn.pr{background:var(--ib);color:var(--it)} .btn.sm{height:30px;padding:0 10px;font-size:13px} .btn.gh{background:transparent}.btn.gh:hover{background:var(--s2)} .btn.no{background:rgba(239,68,68,.14);color:#F87171} .btn.ok{background:#16A34A;color:#fff} .inp{height:32px;border-radius:8px;border:1px solid transparent;background:var(--s2);padding:0 10px;font-size:14px;color:var(--t1);min-width:0} .inp::placeholder{color:var(--t3)} .muted{color:var(--t3)}.t2{color:var(--t2)} .tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:11.5px;font-weight:500;white-space:nowrap;background:var(--s2);color:var(--t2)} .t-green{background:rgba(34,197,94,.14);color:#4ADE80}.t-orange{background:rgba(249,115,22,.15);color:#FB923C}.t-red{background:rgba(239,68,68,.15);color:#F87171}.t-blue{background:rgba(59,130,246,.16);color:#60A5FA}.t-gray{background:var(--s2);color:var(--t2)}.t-purple{background:rgba(168,85,247,.16);color:#C084FC} .light .t-green{color:#15803D}.light .t-orange{color:#C2410C}.light .t-red{color:#B91C1C}.light .t-blue{color:#1D4ED8}.light .t-purple{color:#7E22CE} .tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--bd);overflow-x:auto;scrollbar-width:none} .tab{display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--t3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;white-space:nowrap} .tab:hover{color:var(--t1)} .tab.on{color:var(--t1);border-bottom-color:var(--t1)} .tab .n{font-size:12px;background:var(--s2);border-radius:6px;padding:0 6px;color:var(--t2);font-variant-numeric:tabular-nums} .dot{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.dot::before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--c,#8F8F8F)} .fbar{display:flex;align-items:center;gap:8px;padding:8px 20px;flex-wrap:wrap} .bulk{display:flex;align-items:center;gap:8px;padding:6px 20px;background:rgba(59,130,246,.10);border-top:1px solid rgba(59,130,246,.25);border-bottom:1px solid rgba(59,130,246,.25);flex-wrap:wrap;font-size:13.5px} .okbar{display:flex;align-items:center;gap:10px;margin:0 20px 8px;padding:8px 12px;border-radius:8px;background:rgba(34,197,94,.12);color:#4ADE80;font-size:13.5px} .light .okbar{color:#15803D} .okbar button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer} .reg{flex:1 1 auto!important;min-height:0;overflow:auto;margin:0 20px 12px;border:1px solid var(--bd);border-radius:10px} table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .reg>table.cft{min-height:100%} thead th{background:var(--s1);color:var(--t3);font-weight:400;text-align:left;padding:0 9px;white-space:nowrap;border-bottom:1px solid var(--bd)} td{padding:0 9px;border-bottom:1px solid var(--bd);white-space:nowrap} .r{text-align:right;font-variant-numeric:tabular-nums} .cbx{width:15px;height:15px;margin:0;accent-color:#3B82F6;vertical-align:middle;cursor:pointer} .reg tbody tr:nth-child(even)>td{background:rgba(255,255,255,.04)} .light .reg tbody tr:nth-child(even)>td{background:#EEEDE9} .reg tbody tr:hover>td{background:var(--s2)} .reg tbody tr.sel>td{background:rgba(59,130,246,.22)!important} .light .reg tbody tr.sel>td{background:#DBEAFE!important} .reg tbody tr.sel>td:first-child{box-shadow:inset 3px 0 0 #3B82F6} .cft tbody tr:not(.fillr):not(.more){cursor:pointer;user-select:none} .cft tbody tr.fillr>td{height:auto!important;padding:0!important;border:0!important;background:transparent!important} .cft tbody tr.more>td{height:40px!important;text-align:center;color:var(--t3);font-size:13px;background:transparent!important} .cft tfoot td{position:sticky;bottom:0;z-index:4;background:var(--s2);font-weight:600;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .cft td.lnk{color:var(--t1);font-weight:500;text-decoration:underline;text-decoration-color:var(--bd2);text-underline-offset:3px} .spin{display:inline-block;width:12px;height:12px;border:2px solid var(--bd2);border-top-color:#3B82F6;border-radius:50%;animation:sp .8s linear infinite;margin-right:8px;vertical-align:-2px} @keyframes sp{to{transform:rotate(360deg)}} .aiw{flex:none;height:100vh} @media (max-width:760px){.aiw{display:none}.sbw{display:none}} /* gen17: one table size across the app */ table{font-size:13.5px;line-height:18px} thead th{font-size:13px;padding-top:7px;padding-bottom:7px;height:34px} tbody tr>td{height:36px!important;padding-top:3px;padding-bottom:3px} tbody td .sub{font-size:11.5px;line-height:14px} tfoot td{height:38px} table .tag{height:20px;font-size:11.5px;padding:0 7px} table .btn.sm{height:26px;padding:0 9px;font-size:12.5px} table .cin,table .inp{height:28px;font-size:13.5px} .ent{flex:1 1 auto!important;min-height:0;display:flex;flex-direction:column;overflow:auto} .ent>*{flex:none} .sec{padding:10px 20px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:8px} .sh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sh h2{margin:0;font-size:15px;font-weight:600;white-space:nowrap} .props{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--bd);border-radius:12px;overflow:hidden} .pg{display:flex;flex-direction:column;padding:4px 0 6px;min-width:0} .pg+.pg{border-left:1px solid var(--bd)} .pgt{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--t3);padding:5px 14px 1px} .pr{display:grid;grid-template-columns:112px minmax(0,1fr) auto;align-items:center;gap:6px;padding:0 10px 0 14px;min-height:28px} .pr:hover{background:var(--s1)} .pr label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .pv{height:26px;border:1px solid transparent;border-radius:7px;background:transparent;padding:0 8px;font-size:13.5px;color:var(--t1);width:100%;min-width:0} .pv:hover{background:var(--s2)}.pv:focus{outline:0;border-color:#3B82F6;background:var(--bg)} .pv[readonly]{color:var(--t2)}.pv[readonly]:hover{background:transparent} .pv::placeholder{color:var(--t3)} select.pv{cursor:pointer} .pr .unit{font-size:12px;color:var(--t3);white-space:nowrap} .sec.items{flex:1 1 auto!important;min-height:250px} .tw{flex:1 1 auto;min-height:0;overflow:auto;border:1px solid var(--bd);border-radius:10px} .it thead th{position:sticky;top:0;z-index:2} .it tbody td{height:36px} .it tfoot td{position:sticky;bottom:0;background:var(--s2);font-weight:600;height:38px;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .it td.n{color:var(--t3);width:34px} .it td.nm{font-weight:500} .cin{height:28px;border:1px solid var(--bd2);border-radius:6px;background:transparent;padding:0 7px;font-size:13.5px;color:var(--t1);width:100%;min-width:64px} .cin:focus{outline:0;border-color:#3B82F6} .cin::placeholder{color:var(--t3)} .cols3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px} .box{border:1px solid var(--bd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0} .box h3{margin:0 0 3px;font-size:13px;font-weight:600} .kv{display:flex;justify-content:space-between;gap:12px;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums} .kv span:first-child{color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .kv span:last-child{white-space:nowrap} .kv.big{border-top:1px dashed var(--bd2);padding-top:6px;margin-top:3px}.kv.big span:first-child{color:var(--t1);font-weight:600}.kv.big span:last-child{font-size:18px;font-weight:600} .flg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px} .fl{display:flex;flex-direction:column;gap:1px;min-width:0} .fl label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .fl .inp{height:28px;font-size:13px;width:100%;padding:0 8px} .fl label{font-size:11.5px} .actbar{display:flex;align-items:center;gap:6px;padding:10px 20px;border-top:1px solid var(--bd);flex-wrap:wrap} .actbar .btn{height:32px} .actbar select.inp{width:110px;height:32px} @media (max-width:1180px){.props,.cols3{grid-template-columns:repeat(2,minmax(0,1fr))}.pg:nth-child(3){grid-column:1 / -1;border-left:0;border-top:1px solid var(--bd)}} /* gen19: breadcrumb parent is a clear link back */ .bc a.m{cursor:pointer;text-decoration:none;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px;transition:background .12s,color .12s} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} /* gen27: collapsible sidebar */ .sbw{transition:flex-basis .18s ease,width .18s ease} .sbw:has(.sbc){flex:0 0 64px!important;width:64px!important;max-width:64px!important;min-width:64px!important}"}
      </style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="adjm" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Transaction
              </span>
              <span className="m">
                /
              </span>
              <span>
                Adjustment Module
              </span>
            </div>
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy}>
              Save (F2)
            </button>
          </header>
          <div className="ent">
            <section className="sec">
              <div className="sh">
                <h2>
                  Adjustment Entry
                </h2>
                <span className={v.noteCls} style={{"fontSize":"13px"}} role="status">
                  {v.note}
                </span>
              </div>
              <div style={{"display":"flex","gap":"12px","flexWrap":"wrap","alignItems":"end","marginBottom":"12px"}}>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","width":"340px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Party
                  </label>
                  <Lookup fid="adj-party" cls="inp" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.setParty} ph="Party" noun="party" />
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Date
                  </label>
                  <input className="inp" type="text" aria-label="Date" value={v.f?.date} onChange={v.setDate} style={{"width":"120px"}} />
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Type
                  </label>
                  <select className="inp" aria-label="Type" value={v.f?.kind} onChange={v.setKind}>
                    {(v.kinds || []).map((k, $index) => (
                      <Fragment key={$index}>
                        <option value={k}>
                          {k}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <button className="btn" type="button" onClick={v.show}>
                  Show
                </button>
                {' '}
                <span className="muted" style={{"fontSize":"13px"}}>
                  {"Total Amt "}
                  <b>
                    {v.totAmt}
                  </b>
                  {" · Selected Amt "}
                  <b>
                    {v.selAmt}
                  </b>
                  {" · Balance "}
                  <b>
                    {v.balAmt}
                  </b>
                </span>
              </div>
              <div style={{"display":"grid","gridTemplateColumns":"1fr 1fr","gap":"16px","alignItems":"start"}}>
                <div className="box">
                  <h3>
                    Bank Details
                  </h3>
                  <div className="tw" style={{"maxHeight":"520px"}}>
                    <table className="it" style={{"width":"100%"}}>
                      <thead>
                        <tr>
                          <th style={{"width":"54px"}}>
                            Select
                          </th>
                          <th>
                            Vch No.
                          </th>
                          <th>
                            Vch Dt.
                          </th>
                          <th>
                            Type
                          </th>
                          <th>
                            {v.bankCap}
                          </th>
                          <th>
                            Cheque No
                          </th>
                          <th className="r">
                            Amount
                          </th>
                          <th className="r">
                            Pending Amt
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.entries || []).map((e, $index) => (
                          <Fragment key={$index}>
                            <tr style={sx(e?.st)}>
                              <td>
                                <input type="checkbox" aria-label="Select entry" checked={e?.on} onChange={e?.tog} />
                              </td>
                              <td>
                                {e?.number}
                              </td>
                              <td>
                                {e?.date}
                              </td>
                              <td>
                                {e?.ftype}
                              </td>
                              <td>
                                {e?.bank}
                              </td>
                              <td>
                                {e?.chq}
                              </td>
                              <td className="r">
                                {e?.amount}
                              </td>
                              <td className="r">
                                {e?.pending}
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                        {v.noEntries ? (
                          <>
                            <tr>
                              <td colSpan="8" className="muted" style={{"textAlign":"center","padding":"14px"}}>
                                {v.emptyE}
                              </td>
                            </tr>
                          </>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="box">
                  <h3>
                    Bill Details
                  </h3>
                  <div className="tw" style={{"maxHeight":"520px"}}>
                    <table className="it" style={{"width":"100%"}}>
                      <thead>
                        <tr>
                          <th style={{"width":"54px"}}>
                            Select
                          </th>
                          <th>
                            Bill No
                          </th>
                          <th>
                            Bill Date
                          </th>
                          <th>
                            Type
                          </th>
                          <th className="r">
                            Net Amount
                          </th>
                          <th className="r">
                            Pending Amount
                          </th>
                          <th className="r">
                            Cr Days
                          </th>
                          <th className="r">
                            DiffDays
                          </th>
                          <th className="r" style={{"width":"120px"}}>
                            Adj Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.bills || []).map((b, $index) => (
                          <Fragment key={$index}>
                            <tr style={sx(b?.st)}>
                              <td>
                                <input type="checkbox" aria-label="Select bill" checked={b?.on} onChange={b?.tog} />
                              </td>
                              <td>
                                {b?.number}
                              </td>
                              <td>
                                {b?.date}
                              </td>
                              <td>
                                {b?.ftype}
                              </td>
                              <td className="r">
                                {b?.net}
                              </td>
                              <td className="r">
                                {b?.pending}
                              </td>
                              <td className="r">
                                {b?.cr}
                              </td>
                              <td className="r">
                                {b?.dd}
                              </td>
                              <td className="r">
                                <input className="cin" type="text" aria-label="Adj Amount" value={b?.amt} onChange={b?.setAmt} style={{"width":"100px","textAlign":"right"}} />
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                        {v.noBills ? (
                          <>
                            <tr>
                              <td colSpan="9" className="muted" style={{"textAlign":"center","padding":"14px"}}>
                                No pending bill
                              </td>
                            </tr>
                          </>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="pay" />
        </div>
      </div>
      </>
    );
  }
}

export default function AdjustmentModule(props) {
  const theme = useTheme();
  return <AdjustmentModuleView {...props} theme={theme} />;
}
