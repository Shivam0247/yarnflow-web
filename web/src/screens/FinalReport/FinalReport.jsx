/* eslint-disable */
// FinalReport — converted 1:1 from the YarnFlow design (FinalReport.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './FinalReport.css?raw';

/* ----- screen logic (same as the design) ----- */
// old Account Reports › Final Report: Trail Balance, Profit & Loss, Balance Sheet (FrmFinalReportSelection → Trailbalance).
// The selection's From / To (and Closing Balance for P&L and Balance Sheet) sit on the report itself; Refresh runs it.
const MODES = [['tb', 'Trial Balance', 'ftb'], ['pl', 'Profit & Loss', 'fpl'], ['bs', 'Balance Sheet', 'fbs']];
// Trail Balance columns in the old order: [key, caption, kind]
const TB = [['group', 'Group Name', 't'], ['name', 'Party Name', 't'], ['openDb', 'Opening Db.', 'n'], ['openCr', 'Opening Cr.', 'n'], ['db', 'Debit Bal.', 'n'], ['cr', 'Credit Bal.', 'n'],
  ['closeDb', 'Closing Db.', 'n'], ['closeCr', 'Closing Cr.', 'n'], ['address', 'Address', 't'], ['area', 'Area', 't'], ['city', 'City', 't'], ['state', 'State', 't'], ['mobile', 'Mobile No', 't'], ['gstin', 'GST No.', 't'], ['pan', 'Pan No.', 't']];
const NUM = ['openDb', 'openCr', 'db', 'cr', 'closeDb', 'closeCr'];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { mode: 'tb', f: { from: '', to: '', closing: '0', nonZero: false, tbGroup: false, report: 2, ratio: false, onlyOpening: false, groupSummary: false, headWise: false, words: false }, cos: [], pick: [], cosOpen: false, data: {}, busy: false, note: '', err: false, shut: {}, sel: null, dlg: {}, mo: null }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  async componentDidMount() {
    let mode = 'tb'; try { const m = window.localStorage.getItem('yf-final'); if (m) { window.localStorage.removeItem('yf-final'); if (MODES.some((x) => x[0] === m)) mode = m; } } catch (e) {}
    this.onMode = (e) => { try { window.localStorage.removeItem('yf-final'); } catch (x) {} const m = e && e.detail; if (MODES.some((x) => x[0] === m)) this.setMode(m); };
    try { window.addEventListener('yf-final', this.onMode); } catch (e) {}
    const api = this.api(); this.setState({ mode }); if (!api) return;
    try {
      const d = await api.get('/final-report/defaults');
      this.setState({ cos: d.companies, pick: [d.companyId], f: { ...this.state.f, from: this.dmy(d.from), to: this.dmy(d.to) } }, () => this.run());
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  componentWillUnmount() { try { window.removeEventListener('yf-final', this.onMode); } catch (e) {} }
  setMode(m) { this.setState({ mode: m, sel: null, note: '', err: false }, () => this.run()); }
  /** the Closing Balance typed for exactly this period (old GetClosingBal) */
  async closing() {
    const api = this.api(); const f = this.state.f; const from = this.iso(f.from), to = this.iso(f.to); if (!api || !from || !to) return;
    try { const r = await api.get('/final-report/closing', { from, to }); this.setState({ f: { ...this.state.f, closing: String(r.amount || 0) } }); } catch (e) {}
  }
  async run() {
    const api = this.api(); if (!api) return; const st = this.state; const f = st.f;
    const from = this.iso(f.from), to = this.iso(f.to);
    if (!from || !to) return this.setState({ note: 'Please Enter Proper Date', err: true });
    if (!st.pick.length) return this.setState({ note: 'Please Select Atleast 1 Company Name', err: true });
    const companies = st.pick.join(',');
    this.setState({ busy: true, note: 'Loading…', err: false });
    try {
      let data;
      if (st.mode === 'tb') data = await api.get('/final-report/trail-balance', { from, to, companies, nonZero: f.nonZero ? '1' : '0' });
      else {
        if (!st.closingRead) { await this.closing(); this.setState({ closingRead: true }); }
        const c = Number(String(this.state.f.closing).replace(/,/g, '')) || 0;
        const body = { from, to, companies, closing: c, groupSummary: f.groupSummary, headWise: f.headWise, words: f.words };
        data = st.mode === 'pl' ? await api.post('/final-report/profit-loss', { ...body, report: f.report, ratio: f.ratio }) : await api.post('/final-report/balance-sheet', { ...body, onlyOpening: f.onlyOpening });
      }
      this.setState({ data: { ...this.state.data, [st.mode]: data }, busy: false, note: '', shut: {} });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  openLedger(id) { if (!id) return; const f = this.state.f; try { window.localStorage.setItem('yf-ledger', JSON.stringify({ id, from: this.iso(f.from), to: this.iso(f.to) })); } catch (e) {} this.go('Ledger' + this.sfx() + '.dc.html'); }
  openStock() { this.go('Stock' + this.sfx() + '.dc.html'); }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  async monthly() {
    const api = this.api(); const id = this.state.sel; const f = this.state.f;
    if (!id) return this.setState({ note: 'Select an account in the list first', err: true });
    try { const r = await api.get('/final-report/monthly', { accountId: id, from: this.iso(f.from), to: this.iso(f.to), companies: this.state.pick.join(',') }); this.setState({ mo: r, dlg: { monthly: true } }); }
    catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async excel() {
    const XLSX = await import('@e965/xlsx'); const st = this.state; const d = st.data[st.mode]; if (!d) return;
    let aoa;
    if (st.mode === 'tb') aoa = [TB.map((c) => c[1])].concat(d.rows.map((r) => TB.map(([k]) => r[k]))).concat([TB.map(([k], i) => (i === 0 ? 'Total' : NUM.includes(k) ? d.total[k] : ''))]);
    else aoa = [['Description', st.mode === 'bs' ? 'Credit Amount' : 'Debit Amount', 'Description', st.mode === 'bs' ? 'Debit Amount' : 'Credit Amount']].concat(d.rows.map((r) => [r.p1 ?? '', r.db ?? '', r.p2 ?? '', r.cr ?? '']));
    const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, MODES.find((m) => m[0] === st.mode)[1].slice(0, 30));
    XLSX.writeFile(wb, MODES.find((m) => m[0] === st.mode)[1].replace(/[^A-Za-z]+/g, '') + '_' + this.iso(st.f.from) + '_' + this.iso(st.f.to) + '.xlsx');
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api(); const f = st.f; const mode = st.mode;
    const inr = (x) => { const v = Number(x) || 0; if (!v) return '0.00'; const s0 = Math.abs(v).toFixed(2); let [i, fr] = s0.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + '.' + fr; };
    const upd = (k, rerun) => (e) => { const v = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e; this.setState({ f: { ...this.state.f, [k]: v } }, rerun ? () => this.run() : undefined); };
    const d = st.data[mode];
    const title = MODES.find((m) => m[0] === mode)[1];
    const out = {
      theme, side: MODES.find((m) => m[0] === mode)[2], bootCls: api && !st.data.tb && !st.data.pl && !st.data.bs && !st.err ? 'booting' : '', title,
      tabs: MODES.map(([k, l]) => ({ l, c: k === mode ? 'on' : '', on: k === mode, go: () => this.setMode(k) })),
      f, busy: st.busy, isTb: mode === 'tb', isPl: mode === 'pl', isBs: mode === 'bs', isPlBs: mode !== 'tb', showClosing: mode !== 'tb',
      plR0: Number(f.report) === 0, plR1: Number(f.report) === 1, plR2: Number(f.report) === 2,
      set: { from: (v) => this.setState({ f: { ...this.state.f, from: v }, closingRead: false }), to: (v) => this.setState({ f: { ...this.state.f, to: v }, closingRead: false }), closing: upd('closing'),
        nonZero: upd('nonZero', true), tbGroup: () => this.setState({ f: { ...f, tbGroup: !f.tbGroup }, shut: {} }), ratio: upd('ratio', true), onlyOpening: upd('onlyOpening', true),
        groupSummary: upd('groupSummary', true), headWise: upd('headWise', true), words: upd('words', true),
        r0: () => this.setState({ f: { ...f, report: 0 } }, () => this.run()), r1: () => this.setState({ f: { ...f, report: 1 } }, () => this.run()), r2: () => this.setState({ f: { ...f, report: 2 } }, () => this.run()) },
      cos: { open: st.cosOpen, toggle: () => this.setState({ cosOpen: !st.cosOpen }),
        label: st.pick.length === st.cos.length && st.cos.length > 1 ? 'All companies' : st.cos.filter((c) => st.pick.includes(c.id)).map((c) => c.name).join(', ') || 'Select',
        list: st.cos.map((c) => ({ name: c.name, on: st.pick.includes(c.id), pick: () => this.setState({ pick: st.pick.includes(c.id) ? st.pick.filter((x) => x !== c.id) : st.pick.concat(c.id) }) })) },
      act: { refresh: () => { this.setState({ cosOpen: false }); this.run(); }, print: () => { try { window.print(); } catch (e) {} }, excel: () => this.excel(), monthly: () => this.monthly() },
      hasNote: !!st.note, note: st.note, noteCls: 'note2' + (st.err ? ' err' : ''),
      dlg: st.dlg, mo: { account: st.mo ? st.mo.account : '', opening: st.mo ? inr(st.mo.opening) + ' ' + st.mo.openingDc : '', rows: st.mo ? st.mo.months.map((x) => ({ m: x.month.split('-').reverse().join('-'), db: inr(x.db), cr: inr(x.cr), bal: inr(x.balance) + ' ' + x.dc })) : [], close: () => this.setState({ dlg: {} }) },
      tbHeads: TB.map(([k, l]) => ({ l, c: NUM.includes(k) ? 'r' : '' })), tbRows: [], tbFoot: [], d: { o: '', dc: '', c: '', n: '' },
      h1: mode === 'bs' ? 'Credit Amount' : 'Debit Amount', h2: mode === 'bs' ? 'Debit Amount' : 'Credit Amount', tRows: [], resLine: ''
    };
    if (mode === 'tb' && d) {
      // grouped by Group Name with the group's sums (old GroupIndex on Gname); Group Summary shows the groups only
      const groups = []; const at = {};
      for (const r of d.rows) { if (!(r.group in at)) { at[r.group] = groups.length; groups.push({ name: r.group, rows: [] }); } groups[at[r.group]].rows.push(r); }
      const rows = [];
      for (const g of groups) {
        const shut = f.tbGroup ? !st.shut[g.name] : !!st.shut[g.name];
        const sums = {}; NUM.forEach((k) => { sums[k] = g.rows.reduce((s, r) => s + r[k], 0); });
        rows.push({ rc: 'gh', click: () => this.setState({ shut: { ...this.state.shut, [g.name]: !this.state.shut[g.name] } }), dbl: () => {},
          cells: TB.map(([k], i) => ({ v: i === 0 ? g.name + ' (' + g.rows.length + ')' : NUM.includes(k) ? inr(sums[k]) : '', car: i === 0 ? (shut ? '▸' : '▾') : '', c: NUM.includes(k) ? 'r' : '' })) });
        if (shut) continue;
        for (const r of g.rows) rows.push({ rc: 'acc' + (st.sel === r.id ? ' on' : ''), click: () => this.setState({ sel: r.id }), dbl: () => (r.stock ? this.openStock() : this.openLedger(r.id)),
          cells: TB.map(([k]) => ({ v: NUM.includes(k) ? inr(r[k]) : k === 'group' ? '' : r[k], c: NUM.includes(k) ? 'r' : k === 'name' ? 'lk' : '' })) });
      }
      out.tbRows = rows;
      out.tbFoot = TB.map(([k], i) => ({ v: i === 0 ? 'Total' : NUM.includes(k) ? inr(d.total[k]) : '', c: NUM.includes(k) ? 'r' : '' }));
      const bad = (x) => (Math.abs(x) > 0.004 ? 'bad' : '');
      out.d = { o: inr(d.diff.opening), oc: bad(d.diff.opening), dc: inr(d.diff.debitCredit), dcc: bad(d.diff.debitCredit), c: inr(d.diff.closing), cc: bad(d.diff.closing), n: d.rows.length + ' accounts · double-click an account for its ledger' };
    }
    if (mode !== 'tb' && d) {
      // old GridView1_RowCellStyle: a group's name grey and bold (GD on the left, GC on the right — the other way in the Balance Sheet), "Total :-" bold and right
      const bs = mode === 'bs';
      const hd1 = (ft) => ft === 'GDGC' || ft === (bs ? 'GC' : 'GD'); const hd2 = (ft) => ft === 'GDGC' || ft === (bs ? 'GD' : 'GC');
      const tot = (s) => !!s && s.toLowerCase().startsWith('total :-');
      const big = (s) => !!s && /^(GROSS|NET|PROFIT|LOSS)/.test(s);
      out.tRows = d.rows.map((r) => ({
        p1: r.p1 ?? '', db: r.db ?? '', p2: r.p2 ?? '', cr: r.cr ?? '',
        c1: (hd1(r.ftype) && !(bs && f.groupSummary) ? 'hd' : tot(r.p1) ? 'tot' : big(r.p1) ? 'big' : '') + (r.dbId ? ' lk' : ''), c2: 'r' + (tot(r.p1) || big(r.p1) ? ' big' : ''),
        c3: (hd2(r.ftype) && !(bs && f.groupSummary) ? 'hd' : tot(r.p2) ? 'tot' : big(r.p2) ? 'big' : '') + (r.crId ? ' lk' : ''), c4: 'r' + (tot(r.p2) || big(r.p2) ? ' big' : ''),
        o1: () => (r.stockDb ? this.openStock() : this.openLedger(r.dbId)), o2: () => (r.stockCr ? this.openStock() : this.openLedger(r.crId)),
        t1: r.dbId ? 'Double-click for the ledger' : '', t2: r.crId ? 'Double-click for the ledger' : ''
      }));
      out.resLine = mode === 'pl'
        ? [d.gross ? d.gross.kind + ' ' + inr(d.gross.amount) : '', d.net ? d.net.kind + ' ' + inr(d.net.amount) : ''].filter(Boolean).join(' · ')
        : (d.result ? d.result.kind + ' ' + inr(d.result.amount) + ' · ' : '') + 'Total Debit ' + inr(d.totalDebit) + ' · Total Credit ' + inr(d.totalCredit);
    }
    return out;
  }
}

/* ----- view ----- */
class FinalReportView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active={v.side} />
        </div>
        <div className={`main ${v.bootCls ?? ""}`} style={{"height":"100vh"}}>
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Final report
              </span>
              <span className="m">
                /
              </span>
              <span>
                {v.title}
              </span>
            </div>
            <div className="tabs" role="tablist">
              {(v.tabs || []).map((t, $index) => (
                <Fragment key={$index}>
                  <button type="button" role="tab" className={t?.c} aria-selected={t?.on} onClick={t?.go}>
                    {t?.l}
                  </button>
                </Fragment>
              ))}
            </div>
          </header>
          <div className="bar">
            <div className="f d">
              <span>
                From
              </span>
              <DateField fid="fr-from" cls="inp" value={v.f?.from} onChange={v.set?.from} aria="From" />
            </div>
            <div className="f d">
              <span>
                To
              </span>
              <DateField fid="fr-to" cls="inp" value={v.f?.to} onChange={v.set?.to} aria="To" />
            </div>
            {v.showClosing ? (
              <>
                <div className="f w">
                  <span>
                    Closing Balance
                  </span>
                  <input className="inp r" type="text" inputMode="decimal" aria-label="Closing Balance" value={v.f?.closing} onChange={v.set?.closing} />
                </div>
              </>
            ) : null}
            <div className="f w cos">
              <span>
                Company
              </span>
              <button className="inp" type="button" style={{"textAlign":"left","cursor":"pointer","overflow":"hidden","textOverflow":"ellipsis","whiteSpace":"nowrap"}} onClick={v.cos?.toggle} aria-label="Company">
                {v.cos?.label}
              </button>
              {' '}
              {v.cos?.open ? (
                <>
                  <div className="pop">
                    {(v.cos?.list || []).map((c, $index) => (
                      <Fragment key={$index}>
                        <label>
                          <input type="checkbox" checked={c?.on} onChange={c?.pick} />
                          {c?.name}
                        </label>
                      </Fragment>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            {v.isTb ? (
              <>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.nonZero} onChange={v.set?.nonZero} />
                  {" Display Only Non Zero Bal."}
                </label>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.tbGroup} onChange={v.set?.tbGroup} />
                  {" Group Summary"}
                </label>
              </>
            ) : null}
            {' '}
            {v.isPl ? (
              <>
                <div className="rg">
                  <label>
                    <input type="radio" name="plr" checked={v.plR0} onChange={v.set?.r0} />
                    {" Trading"}
                  </label>
                  <label>
                    <input type="radio" name="plr" checked={v.plR1} onChange={v.set?.r1} />
                    {" Profit & Loss"}
                  </label>
                  <label>
                    <input type="radio" name="plr" checked={v.plR2} onChange={v.set?.r2} />
                    {" Both"}
                  </label>
                </div>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.ratio} onChange={v.set?.ratio} />
                  {" Profit / Loss Ratio (%)"}
                </label>
              </>
            ) : null}
            {' '}
            {v.isBs ? (
              <>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.onlyOpening} onChange={v.set?.onlyOpening} />
                  {" Only Opening Balance"}
                </label>
              </>
            ) : null}
            {' '}
            {v.isPlBs ? (
              <>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.groupSummary} onChange={v.set?.groupSummary} />
                  {" Only Group Summary"}
                </label>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.headWise} onChange={v.set?.headWise} />
                  {" Account Head Wise CR/DB?"}
                </label>
                <label className="ck">
                  <input type="checkbox" checked={v.f?.words} onChange={v.set?.words} />
                  {" With Db/Cr Words Amount Req?"}
                </label>
              </>
            ) : null}
            {' '}
            <span className="sp" />
            {' '}
            <button className="btn pr" type="button" onClick={v.act?.refresh} disabled={v.busy}>
              Refresh
            </button>
            {' '}
            {v.isTb ? (
              <>
                <button className="btn" type="button" onClick={v.act?.monthly} title="Monthly Details of the selected account">
                  Monthly Details
                </button>
              </>
            ) : null}
            {' '}
            <button className="btn" type="button" onClick={v.act?.print}>
              Print
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.act?.excel}>
              Export To Excel
            </button>
          </div>
          {v.hasNote ? (
            <>
              <div className={v.noteCls} role="status">
                {v.note}
              </div>
            </>
          ) : null}
          {' '}
          {v.isTb ? (
            <>
              <div className="eg">
                <table>
                  <thead>
                    <tr>
                      {(v.tbHeads || []).map((h, $index) => (
                        <Fragment key={$index}>
                          <th className={h?.c}>
                            {h?.l}
                          </th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(v.tbRows || []).map((r, $index) => (
                      <Fragment key={$index}>
                        <tr className={r?.rc} onClick={r?.click} onDoubleClick={r?.dbl}>
                          {(r?.cells || []).map((c, $index) => (
                            <Fragment key={$index}>
                              <td className={c?.c}>
                                {c?.car ? (
                                  <>
                                    <span className="car">
                                      {c?.car}
                                    </span>
                                  </>
                                ) : null}
                                {c?.v}
                              </td>
                            </Fragment>
                          ))}
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      {(v.tbFoot || []).map((t, $index) => (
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
              <div className="sum">
                <span className={v.d?.oc}>
                  {"Opening Diff. "}
                  <b>
                    {v.d?.o}
                  </b>
                </span>
                <span className={v.d?.dcc}>
                  {"Debit-Credit Diff "}
                  <b>
                    {v.d?.dc}
                  </b>
                </span>
                <span className={v.d?.cc}>
                  {"Closing Diff. "}
                  <b>
                    {v.d?.c}
                  </b>
                </span>
                <span>
                  {v.d?.n}
                </span>
              </div>
            </>
          ) : null}
          {' '}
          {v.isPlBs ? (
            <>
              <div className="eg">
                <table style={{"tableLayout":"fixed","width":"100%"}}>
                  <colgroup>
                    <col style={{"width":"34%"}} />
                    <col style={{"width":"16%"}} />
                    <col style={{"width":"34%"}} />
                    <col style={{"width":"16%"}} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>
                        Description
                      </th>
                      <th className="r">
                        {v.h1}
                      </th>
                      <th>
                        Description
                      </th>
                      <th className="r">
                        {v.h2}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v.tRows || []).map((r, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td className={r?.c1} onDoubleClick={r?.o1} title={r?.t1}>
                            {r?.p1}
                          </td>
                          <td className={r?.c2}>
                            {r?.db}
                          </td>
                          <td className={r?.c3} onDoubleClick={r?.o2} title={r?.t2}>
                            {r?.p2}
                          </td>
                          <td className={r?.c4}>
                            {r?.cr}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="sum">
                <span>
                  {v.resLine}
                </span>
              </div>
            </>
          ) : null}
        </div>
        {v.dlg?.monthly ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Monthly Details">
                <b>
                  {"Monthly Details · "}{v.mo?.account}
                </b>
                <div className="lst">
                  <table>
                    <thead>
                      <tr>
                        <th>
                          Month
                        </th>
                        <th className="r">
                          Debit
                        </th>
                        <th className="r">
                          Credit
                        </th>
                        <th className="r">
                          Balance
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          Opening
                        </td>
                        <td />
                        <td />
                        <td className="r">
                          {v.mo?.opening}
                        </td>
                      </tr>
                      {(v.mo?.rows || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <tr>
                            <td>
                              {x?.m}
                            </td>
                            <td className="r">
                              {x?.db}
                            </td>
                            <td className="r">
                              {x?.cr}
                            </td>
                            <td className="r">
                              {x?.bal}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{"display":"flex","justifyContent":"flex-end"}}>
                  <button className="btn" type="button" onClick={v.mo?.close}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="finrep" />
        </div>
      </div>
      </>
    );
  }
}

export default function FinalReport(props) {
  const theme = useTheme();
  return <FinalReportView {...props} theme={theme} />;
}
