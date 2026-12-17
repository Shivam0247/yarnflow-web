/* eslint-disable */
// YearEnd — converted 1:1 from the YarnFlow design (YearEnd.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateRange from '@/components/DateRange/DateRange';
import Sidebar from '@/components/Sidebar/Sidebar';



/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { f: { from: '', to: '' }, m: null, shares: [], s: { cs: '', ci: '', oi: '', amt: '', cl: true, op: true }, ask: { open: false, kind: '', pw: '' }, note: '', err: false, busy: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  componentDidMount() {
    this.load(true);
    this._key = (e) => { if (e.key === 'F2') { e.preventDefault(); this.askStart(); } };
    try { window.addEventListener('keydown', this._key); } catch (e) {}
  }
  componentWillUnmount() { try { window.removeEventListener('keydown', this._key); } catch (e) {} }
  async load(first, note) {
    const api = this.api(); if (!api) return;
    this.setState({ busy: true, note: 'Calculating profit / loss…', err: false });
    try {
      const to = first ? null : this.iso(this.state.f.to);
      const m = await api.get('/year-end', to ? { to } : {});
      const st = m.stock;
      this.setState({ m, busy: false, note: note || '', f: { from: this.dmy(m.fy.startDate), to: this.dmy(m.to) },
        shares: m.partners.map((p) => ({ id: p.id, name: p.name, ratio: String(p.ratio), amount: '0' })),
        s: { ...this.state.s, cs: st.closingStockId ? String(st.closingStockId) : '', ci: st.closingInvId ? String(st.closingInvId) : '', oi: st.openingInvId ? String(st.openingInvId) : '', amt: st.amount ? String(st.amount) : '' } });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  askStart() { const st = this.state; if (!st.m || st.m.done || st.busy) return; let ok = false; try { ok = window.confirm('Are You Sure Want To Start Year End Process?'); } catch (e) {} if (ok) this.setState({ ask: { open: true, kind: 'run', pw: '' } }); }
  askRevert() { let ok = false; try { ok = window.confirm('Are You Sure Want To Revert Year End Process?'); } catch (e) {} if (ok) this.setState({ ask: { open: true, kind: 'revert', pw: '' } }); }
  async go() {
    const api = this.api(); const st = this.state; const pw = st.ask.pw; const kind = st.ask.kind;
    this.setState({ ask: { open: false, kind: '', pw: '' }, busy: true, note: kind === 'run' ? 'Year end process is running…' : 'Year End Process Rever Is In Process.', err: false });
    try {
      const r = kind === 'run'
        ? await api.post('/year-end/run', { to: this.iso(st.f.to), password: pw, shares: st.shares.map((x) => ({ id: x.id, ratio: Number(x.ratio) || 0, amount: Number(x.amount) || 0 })) })
        : await api.post('/year-end/revert', { password: pw });
      await this.load(false, r.message);
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async passStock() {
    const api = this.api(); const s = this.state.s; this.setState({ busy: true, note: 'Passing stock JV…', err: false });
    try { const r = await api.post('/year-end/stock-jv', { to: this.iso(this.state.f.to), closingStockId: Number(s.cs), closingInvId: Number(s.ci), openingInvId: Number(s.oi), amount: Number(String(s.amt).replace(/,/g, '')) || 0, onlyClosing: !!s.cl, onlyOpening: !!s.op });
      await this.load(false, r.message); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const live = !!this.api();
    const inr = (n, d) => { const v = Number(n) || 0; const s = Math.abs(v).toFixed(d); let [i, f] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + (f ? '.' + f : ''); };
    const m = st.m || { fy: { label: '26-27' }, profitLoss: 1080760.07, kind: 'Profit', done: false, accounts: [{ id: 1, name: 'BROKERAGE INCOME', bal: -902550 }, { id: 2, name: 'AUDIT FEE', bal: 2000 }], stock: { choices: { closingStock: [], closingInv: [], openingInv: [] }, closingStockValue: null, passed: 0 } };
    const shares = live ? st.shares : [{ id: 1, name: 'BHARATBHAI BABULAL PATEL HUF', ratio: '100', amount: '1080760.07' }];
    const upd = (i, k) => (e) => { const v = e.target.value; const a = this.state.shares.slice(); a[i] = { ...a[i], [k]: v }; this.setState({ shares: a }); };
    const setS = {}; ['cs', 'ci', 'oi', 'amt'].forEach((k) => { setS[k] = (e) => this.setState({ s: { ...this.state.s, [k]: e.target.value } }); });
    setS.cl = () => this.setState({ s: { ...this.state.s, cl: !this.state.s.cl } }); setS.op = () => this.setState({ s: { ...this.state.s, op: !this.state.s.op } });
    const opt = (l) => (l || []).map((o) => ({ v: String(o.id), l: o.name }));
    const accs = m.accounts || [];
    const dr = accs.reduce((a, x) => a + (x.bal > 0 ? x.bal : 0), 0), cr = accs.reduce((a, x) => a + (x.bal < 0 ? -x.bal : 0), 0);
    const stk = m.stock || {};
    return {
      theme, f: st.f, busy: !!st.busy, done: !!m.done, noStart: !!st.busy || !!m.done, noStock: !!st.busy || !!m.done,
      fyL: m.fy ? m.fy.label : '', setRange: ({ from, to }) => this.setState({ f: { ...this.state.f, from, to } }), load: () => this.load(false),
      plL: m.kind === 'Loss' ? 'Total Loss For Period :-' : 'Total Profit For Period :-', plAmt: inr(Math.abs(m.profitLoss || 0), 2),
      partners: shares.map((p, i) => ({ name: p.name, ratio: p.ratio, amount: p.amount, setRatio: upd(i, 'ratio'), setAmount: upd(i, 'amount') })),
      ratioTot: inr(shares.reduce((a, x) => a + (Number(x.ratio) || 0), 0), 2), shareTot: inr(shares.reduce((a, x) => a + (Number(x.amount) || 0), 0), 2),
      share: () => { const pl = Number(m.profitLoss) || 0; this.setState({ shares: this.state.shares.map((x) => ({ ...x, amount: String(Math.round(pl * (Number(x.ratio) || 0)) / 100) })) }); },
      s: st.s, setS, ch: { cs: opt(stk.choices && stk.choices.closingStock), ci: opt(stk.choices && stk.choices.closingInv), oi: opt(stk.choices && stk.choices.openingInv) },
      stockHint: (stk.closingStockValue != null ? 'Closing stock entered for the period: ₹ ' + inr(stk.closingStockValue, 2) + '. ' : '') + (stk.passed ? 'Stock JV already passed: ₹ ' + inr(stk.passed, 2) + ' (passing again replaces it).' : 'Closing JV on the To date, opening JV the next day.'),
      passStock: () => this.passStock(),
      accs: accs.map((a) => ({ name: a.name, dr: a.bal > 0 ? inr(a.bal, 2) : '', cr: a.bal < 0 ? inr(-a.bal, 2) : '' })), accN: accs.length + ' accounts', accDr: inr(dr, 2), accCr: inr(cr, 2),
      askStart: () => this.askStart(), askRevert: () => this.askRevert(),
      ask: { open: !!st.ask.open, title: st.ask.kind === 'revert' ? 'Revert year end process' : 'Start year end process', pw: st.ask.pw,
        setPw: (e) => this.setState({ ask: { ...this.state.ask, pw: e.target.value } }), cancel: () => this.setState({ ask: { open: false, kind: '', pw: '' } }), ok: () => this.go() },
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted'
    };
  }
}

/* ----- view ----- */
class YearEndView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <style>
        {"*{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased} .dark{--bg:#141414;--sb:#1B1B1B;--s1:#1E1E1E;--s2:#262626;--s3:#2E2E2E;--bd:#262626;--bd2:#383838;--t1:#EDEDED;--t2:#B5B5B5;--t3:#8F8F8F;--ib:#F5F5F5;--it:#171717;--pop:#1E1E1E;color-scheme:dark} .light{--bg:#F4F3F0;--sb:#ECEBE7;--s1:#EEEDE9;--s2:#E7E6E1;--s3:#DEDCD6;--bd:#E1DFD9;--bd2:#D2CFC8;--t1:#1C1B19;--t2:#4A4844;--t3:#625F59;--ib:#1C1B19;--it:#FFFFFF;--pop:#FAF9F7;color-scheme:light} .app{display:flex;height:100vh;overflow:hidden;background:var(--bg);color:var(--t1)} a{color:inherit;text-decoration:none} button,input,select,textarea{font:inherit;color:inherit} .sbw{flex:0 0 236px;height:100%;overflow-y:auto;background:var(--sb);border-right:1px solid var(--bd)} .main{flex:1 1 auto;min-width:0;height:100%;display:flex;flex-direction:column;overflow:hidden} .main>*{flex:none} .hdr{display:flex;align-items:center;gap:8px;min-height:56px;padding:10px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap} .bc{display:flex;align-items:center;gap:8px;font-size:17px;flex:1 1 auto;min-width:0;white-space:nowrap} .bc .m{color:var(--t3)} .bc a.m{cursor:pointer;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} .btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:0;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2);color:var(--t1)} .btn:hover{background:var(--s3)} .btn.pr{background:var(--ib);color:var(--it)} .btn.sm{height:30px;padding:0 10px;font-size:13px} .btn.gh{background:transparent}.btn.gh:hover{background:var(--s2)} .btn.no{background:rgba(239,68,68,.14);color:#F87171} .btn.ok{background:#16A34A;color:#fff} .inp{height:32px;border-radius:8px;border:1px solid transparent;background:var(--s2);padding:0 10px;font-size:14px;color:var(--t1);min-width:0} .inp::placeholder{color:var(--t3)} .muted{color:var(--t3)}.t2{color:var(--t2)} .tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:11.5px;font-weight:500;white-space:nowrap;background:var(--s2);color:var(--t2)} .t-green{background:rgba(34,197,94,.14);color:#4ADE80}.t-orange{background:rgba(249,115,22,.15);color:#FB923C}.t-red{background:rgba(239,68,68,.15);color:#F87171}.t-blue{background:rgba(59,130,246,.16);color:#60A5FA}.t-gray{background:var(--s2);color:var(--t2)}.t-purple{background:rgba(168,85,247,.16);color:#C084FC} .light .t-green{color:#15803D}.light .t-orange{color:#C2410C}.light .t-red{color:#B91C1C}.light .t-blue{color:#1D4ED8}.light .t-purple{color:#7E22CE} .tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--bd);overflow-x:auto;scrollbar-width:none} .tab{display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--t3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;white-space:nowrap} .tab:hover{color:var(--t1)} .tab.on{color:var(--t1);border-bottom-color:var(--t1)} .tab .n{font-size:12px;background:var(--s2);border-radius:6px;padding:0 6px;color:var(--t2);font-variant-numeric:tabular-nums} .dot{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.dot::before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--c,#8F8F8F)} .fbar{display:flex;align-items:center;gap:8px;padding:8px 20px;flex-wrap:wrap} .bulk{display:flex;align-items:center;gap:8px;padding:6px 20px;background:rgba(59,130,246,.10);border-top:1px solid rgba(59,130,246,.25);border-bottom:1px solid rgba(59,130,246,.25);flex-wrap:wrap;font-size:13.5px} .okbar{display:flex;align-items:center;gap:10px;margin:0 20px 8px;padding:8px 12px;border-radius:8px;background:rgba(34,197,94,.12);color:#4ADE80;font-size:13.5px} .light .okbar{color:#15803D} .okbar button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer} .reg{flex:1 1 auto!important;min-height:0;overflow:auto;margin:0 20px 12px;border:1px solid var(--bd);border-radius:10px} table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .reg>table.cft{min-height:100%} thead th{background:var(--s1);color:var(--t3);font-weight:400;text-align:left;padding:0 9px;white-space:nowrap;border-bottom:1px solid var(--bd)} td{padding:0 9px;border-bottom:1px solid var(--bd);white-space:nowrap} .r{text-align:right;font-variant-numeric:tabular-nums} .cbx{width:15px;height:15px;margin:0;accent-color:#3B82F6;vertical-align:middle;cursor:pointer} .reg tbody tr:nth-child(even)>td{background:rgba(255,255,255,.04)} .light .reg tbody tr:nth-child(even)>td{background:#EEEDE9} .reg tbody tr:hover>td{background:var(--s2)} .reg tbody tr.sel>td{background:rgba(59,130,246,.22)!important} .light .reg tbody tr.sel>td{background:#DBEAFE!important} .reg tbody tr.sel>td:first-child{box-shadow:inset 3px 0 0 #3B82F6} .cft tbody tr:not(.fillr):not(.more){cursor:pointer;user-select:none} .cft tbody tr.fillr>td{height:auto!important;padding:0!important;border:0!important;background:transparent!important} .cft tbody tr.more>td{height:40px!important;text-align:center;color:var(--t3);font-size:13px;background:transparent!important} .cft tfoot td{position:sticky;bottom:0;z-index:4;background:var(--s2);font-weight:600;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .cft td.lnk{color:var(--t1);font-weight:500;text-decoration:underline;text-decoration-color:var(--bd2);text-underline-offset:3px} .spin{display:inline-block;width:12px;height:12px;border:2px solid var(--bd2);border-top-color:#3B82F6;border-radius:50%;animation:sp .8s linear infinite;margin-right:8px;vertical-align:-2px} @keyframes sp{to{transform:rotate(360deg)}} .aiw{flex:none;height:100vh} @media (max-width:760px){.aiw{display:none}.sbw{display:none}} /* gen17: one table size across the app */ table{font-size:13.5px;line-height:18px} thead th{font-size:13px;padding-top:7px;padding-bottom:7px;height:34px} tbody tr>td{height:36px!important;padding-top:3px;padding-bottom:3px} tbody td .sub{font-size:11.5px;line-height:14px} tfoot td{height:38px} table .tag{height:20px;font-size:11.5px;padding:0 7px} table .btn.sm{height:26px;padding:0 9px;font-size:12.5px} table .cin,table .inp{height:28px;font-size:13.5px} .ent{flex:1 1 auto!important;min-height:0;display:flex;flex-direction:column;overflow:auto} .ent>*{flex:none} .sec{padding:10px 20px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:8px} .sh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sh h2{margin:0;font-size:15px;font-weight:600;white-space:nowrap} .props{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--bd);border-radius:12px;overflow:hidden} .pg{display:flex;flex-direction:column;padding:4px 0 6px;min-width:0} .pg+.pg{border-left:1px solid var(--bd)} .pgt{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--t3);padding:5px 14px 1px} .pr{display:grid;grid-template-columns:112px minmax(0,1fr) auto;align-items:center;gap:6px;padding:0 10px 0 14px;min-height:28px} .pr:hover{background:var(--s1)} .pr label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .pv{height:26px;border:1px solid transparent;border-radius:7px;background:transparent;padding:0 8px;font-size:13.5px;color:var(--t1);width:100%;min-width:0} .pv:hover{background:var(--s2)}.pv:focus{outline:0;border-color:#3B82F6;background:var(--bg)} .pv[readonly]{color:var(--t2)}.pv[readonly]:hover{background:transparent} .pv::placeholder{color:var(--t3)} select.pv{cursor:pointer} .pr .unit{font-size:12px;color:var(--t3);white-space:nowrap} .sec.items{flex:1 1 auto!important;min-height:250px} .tw{flex:1 1 auto;min-height:0;overflow:auto;border:1px solid var(--bd);border-radius:10px} .it thead th{position:sticky;top:0;z-index:2} .it tbody td{height:36px} .it tfoot td{position:sticky;bottom:0;background:var(--s2);font-weight:600;height:38px;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .it td.n{color:var(--t3);width:34px} .it td.nm{font-weight:500} .cin{height:28px;border:1px solid var(--bd2);border-radius:6px;background:transparent;padding:0 7px;font-size:13.5px;color:var(--t1);width:100%;min-width:64px} .cin:focus{outline:0;border-color:#3B82F6} .cin::placeholder{color:var(--t3)} .cols3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px} .box{border:1px solid var(--bd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0} .box h3{margin:0 0 3px;font-size:13px;font-weight:600} .kv{display:flex;justify-content:space-between;gap:12px;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums} .kv span:first-child{color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .kv span:last-child{white-space:nowrap} .kv.big{border-top:1px dashed var(--bd2);padding-top:6px;margin-top:3px}.kv.big span:first-child{color:var(--t1);font-weight:600}.kv.big span:last-child{font-size:18px;font-weight:600} .flg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px} .fl{display:flex;flex-direction:column;gap:1px;min-width:0} .fl label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .fl .inp{height:28px;font-size:13px;width:100%;padding:0 8px} .fl label{font-size:11.5px} .actbar{display:flex;align-items:center;gap:6px;padding:10px 20px;border-top:1px solid var(--bd);flex-wrap:wrap} .actbar .btn{height:32px} .actbar select.inp{width:110px;height:32px} @media (max-width:1180px){.props,.cols3{grid-template-columns:repeat(2,minmax(0,1fr))}.pg:nth-child(3){grid-column:1 / -1;border-left:0;border-top:1px solid var(--bd)}} /* gen19: breadcrumb parent is a clear link back */ .bc a.m{cursor:pointer;text-decoration:none;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px;transition:background .12s,color .12s} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} /* gen27: collapsible sidebar */ .sbw{transition:flex-basis .18s ease,width .18s ease} .sbw:has(.sbc){flex:0 0 64px!important;width:64px!important;max-width:64px!important;min-width:64px!important}"}
      </style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="yend" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Utility
              </span>
              <span className="m">
                /
              </span>
              <span>
                Year end process
              </span>
            </div>
            <button className="btn" type="button" onClick={v.askRevert} disabled={v.busy}>
              Revert process
            </button>
            {' '}
            <button className="btn pr" type="button" onClick={v.askStart} disabled={v.noStart}>
              Start process (F2)
            </button>
          </header>
          <div className="ent">
            <section className="sec">
              <div className="sh">
                <h2>
                  {"Year end period "}{v.fyL}
                </h2>
                <span className={v.noteCls} style={{"fontSize":"13px"}} role="status">
                  {v.note}
                </span>
              </div>
              {v.done ? (
                <>
                  <div className="tag t-green" style={{"marginBottom":"10px","display":"inline-block"}}>
                    Year end is done for this year — the year is locked. Revert the process to change it.
                  </div>
                </>
              ) : null}
              <div style={{"display":"flex","gap":"14px","flexWrap":"wrap","alignItems":"end","marginBottom":"14px"}}>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    From - To
                  </label>
                  <DateRange from={v.f?.from} to={v.f?.to} onRange={v.setRange} />
                </div>
                <button className="btn" type="button" onClick={v.load}>
                  Calculate
                </button>
                <div className="box" style={{"minWidth":"300px"}}>
                  <h3>
                    {v.plL}
                  </h3>
                  <div style={{"fontSize":"22px","fontWeight":"600"}}>
                    {"₹ "}{v.plAmt}
                  </div>
                </div>
              </div>
              <div style={{"display":"grid","gridTemplateColumns":"1fr 1fr","gap":"16px","alignItems":"start"}}>
                <div className="box">
                  <h3>
                    {"Profit / loss sharing accounts & ratio"}
                  </h3>
                  <div className="tw">
                    <table className="it" style={{"width":"100%"}}>
                      <thead>
                        <tr>
                          <th>
                            Proprietor / partner
                          </th>
                          <th className="r" style={{"width":"110px"}}>
                            Ratio (%)
                          </th>
                          <th className="r" style={{"width":"160px"}}>
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.partners || []).map((p, $index) => (
                          <Fragment key={$index}>
                            <tr>
                              <td>
                                {p?.name}
                              </td>
                              <td className="r">
                                <input className="cin" type="text" aria-label="Ratio" value={p?.ratio} onChange={p?.setRatio} style={{"width":"80px","textAlign":"right"}} />
                              </td>
                              <td className="r">
                                <input className="cin" type="text" aria-label="Amount" value={p?.amount} onChange={p?.setAmount} style={{"width":"130px","textAlign":"right"}} />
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
                          <td className="r">
                            {v.ratioTot}
                          </td>
                          <td className="r">
                            {v.shareTot}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div style={{"display":"flex","gap":"10px","marginTop":"8px"}}>
                    <button className="btn" type="button" onClick={v.share} disabled={v.done}>
                      Profit share
                    </button>
                    <span className="muted" style={{"fontSize":"12.5px","alignSelf":"center"}}>
                      Works out each one's amount from the ratio.
                    </span>
                  </div>
                </div>
                <div className="box">
                  <h3>
                    Stock JV
                  </h3>
                  <div style={{"display":"grid","gridTemplateColumns":"170px 1fr","gap":"8px","alignItems":"center","fontSize":"13px"}}>
                    <label className="muted">
                      Closing stock A/c
                    </label>
                    <select className="inp" aria-label="Closing stock account" value={v.s?.cs} onChange={v.setS?.cs}>
                      <option value="">
                        —
                      </option>
                      {(v.ch?.cs || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o?.v}>
                            {o?.l}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                    {' '}
                    <label className="muted">
                      Closing stock inventory A/c
                    </label>
                    <select className="inp" aria-label="Closing stock inventory account" value={v.s?.ci} onChange={v.setS?.ci}>
                      <option value="">
                        —
                      </option>
                      {(v.ch?.ci || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o?.v}>
                            {o?.l}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                    {' '}
                    <label className="muted">
                      Opening stock A/c
                    </label>
                    <select className="inp" aria-label="Opening stock account" value={v.s?.oi} onChange={v.setS?.oi}>
                      <option value="">
                        —
                      </option>
                      {(v.ch?.oi || []).map((o, $index) => (
                        <Fragment key={$index}>
                          <option value={o?.v}>
                            {o?.l}
                          </option>
                        </Fragment>
                      ))}
                    </select>
                    {' '}
                    <label className="muted">
                      Amount
                    </label>
                    <input className="inp" type="text" aria-label="Closing stock amount" value={v.s?.amt} onChange={v.setS?.amt} />
                  </div>
                  <div className="muted" style={{"fontSize":"12.5px","margin":"6px 0"}}>
                    {v.stockHint}
                  </div>
                  <div style={{"display":"flex","gap":"14px","alignItems":"center","flexWrap":"wrap"}}>
                    <label style={{"fontSize":"13px"}}>
                      <input type="checkbox" checked={v.s?.cl} onChange={v.setS?.cl} disabled={v.done} />
                      {" Only closing JV"}
                    </label>
                    {' '}
                    <label style={{"fontSize":"13px"}}>
                      <input type="checkbox" checked={v.s?.op} onChange={v.setS?.op} disabled={v.done} />
                      {" Only opening JV"}
                    </label>
                    {' '}
                    <button className="btn" type="button" onClick={v.passStock} disabled={v.noStock}>
                      Pass stock JV
                    </button>
                  </div>
                </div>
              </div>
            </section>
            <section className="sec">
              <div className="sh">
                <h2>
                  {"Profit & loss accounts going to the Profit & Loss Account"}
                </h2>
                <span className="muted" style={{"fontSize":"13px"}}>
                  {v.accN}
                </span>
              </div>
              <div className="tw" style={{"maxHeight":"420px"}}>
                <table className="it" style={{"width":"100%"}}>
                  <thead>
                    <tr>
                      <th>
                        Account
                      </th>
                      <th className="r">
                        Debit
                      </th>
                      <th className="r">
                        Credit
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v.accs || []).map((a, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td>
                            {a?.name}
                          </td>
                          <td className="r">
                            {a?.dr}
                          </td>
                          <td className="r">
                            {a?.cr}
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
                      <td className="r">
                        {v.accDr}
                      </td>
                      <td className="r">
                        {v.accCr}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>
        </div>
        {v.ask?.open ? (
          <>
            <div style={{"position":"fixed","inset":"0","background":"rgba(0,0,0,.45)","display":"flex","alignItems":"center","justifyContent":"center","zIndex":"50"}}>
              <div className="box" style={{"background":"var(--s1, #1C1C1C)","width":"400px","padding":"18px","gap":"10px"}} role="dialog" aria-label="Password verify">
                <h3>
                  {v.ask?.title}
                </h3>
                <div className="muted" style={{"fontSize":"13px"}}>
                  Enter your password to go on.
                </div>
                <input className="inp" type="password" aria-label="Password" value={v.ask?.pw} onChange={v.ask?.setPw} autoComplete="current-password" />
                <div style={{"display":"flex","gap":"8px","justifyContent":"flex-end"}}>
                  <button className="btn" type="button" onClick={v.ask?.cancel}>
                    Cancel
                  </button>
                  <button className="btn pr" type="button" onClick={v.ask?.ok}>
                    OK
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="pay" />
        </div>
      </div>
      </>
    );
  }
}

export default function YearEnd(props) {
  const theme = useTheme();
  return <YearEndView {...props} theme={theme} />;
}
