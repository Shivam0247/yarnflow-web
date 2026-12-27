/* eslint-disable */
// Registers — converted 1:1 from the YarnFlow design (Registers.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './Registers.css?raw';

/* ----- screen logic (same as the design) ----- */
// The old Report Selection registers (Registers, Outstanding, Stock, Order & dispatch, MIS): From / To, the old Choice
// and Report format (built-in formats, then the team's saved formats of that register from the old software), the
// companies; Show gives the grid with group sub-totals and totals, search, sort, Excel and print.
const SIDE = { all: 'rall', salpur: 'rsp', journal: 'rjv', bank: 'rbank', cash: 'rcash', interest: 'rint', ccod: 'rccod', tds: 'rtds', monthly: 'rmon', gst: 'rgst',
  osbill: 'obill', osfifo: 'ofifo', osfifom: 'ofifom', osparty: 'oparty', osaging: 'oaging', stkled: 'sled', stkgrp: 'sgrp', trdstk: 'tstk', stkpivot: 'spiv', soreg: 'isor', poreg: 'ipor', dispreg: 'idsp', mis: 'mis' };
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { meta: null, key: 'salpur', format: '', choice: '', from: '', to: '', rate: '18', cos: {}, data: null, q: '', grouped: true, sort: null, note: '', err: false, busy: false, wa: { open: false, mobiles: '', caption: '' }, lastQs: '' }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    // opened for one register: its key, or { key, q, show } from an entry screen (F11: the item's stock ledger, shown at once)
    let key = 'salpur', q0 = '', show0 = false;
    try { const m = window.localStorage.getItem('yf-reg'); if (m) { window.localStorage.removeItem('yf-reg'); if (m.startsWith('{')) { const o = JSON.parse(m); key = o.key || key; q0 = o.q || ''; show0 = !!o.show; } else key = m; } } catch (e) {}
    this.onKey = (e) => { try { window.localStorage.removeItem('yf-reg'); } catch (x) {} if (e && e.detail) this.setKey(e.detail); };
    try { window.addEventListener('yf-reg', this.onKey); } catch (e) {}
    try {
      const meta = await api.get('/registers/meta');
      const fy = api.fy || {}; const t = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      const end = fy.endDate && fy.endDate < t ? fy.endDate : t;
      const cos = {}; cos[String(api.session.companyId || (meta.companies[0] || {}).id)] = true;
      this.setState({ meta, cos, from: this.dmy((end.slice(0, 7) + '-01')), to: this.dmy(end) }, () => { this.setKey(key); if (q0) this.setState({ q: q0 }, () => { if (show0) void this.show(); }); });
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  componentWillUnmount() { try { window.removeEventListener('yf-reg', this.onKey); } catch (e) {} }
  reg(key) { const m = this.state.meta; return m ? m.registers.find((r) => r.key === (key || this.state.key)) : null; }
  setKey(key) {
    const r = this.reg(key) || this.reg('salpur'); if (!r) return;
    const fy = (this.api() && this.api().fy) || {};
    // outstanding / stock / interest are "as on To": From is the year's start
    const asOn = /^(os|stk|trd|interest)/.test(r.key);
    const patch = { key: r.key, format: r.formats[0] || (r.savedFormats[0] ? 's:' + r.savedFormats[0].regId : ''), choice: r.choices ? r.choices[0][0] : '', data: null, note: '', err: false, sort: null, q: '' };
    if (asOn && fy.startDate) patch.from = this.dmy(fy.startDate);
    this.setState(patch);
  }
  async show() {
    const api = this.api(); const st = this.state; if (!api) return;
    const from = this.iso(st.from), to = this.iso(st.to);
    if (!from || !to) return this.setState({ note: 'Please Enter Date', err: true });
    const cos = Object.keys(st.cos).filter((k) => st.cos[k]);
    if (!cos.length) return this.setState({ note: 'Please Select Company', err: true });
    this.setState({ busy: true, note: 'Loading…', err: false });
    // the same register as a print page (sent as a PDF on WhatsApp)
    const pq = new URLSearchParams({ key: st.key, format: st.format, from, to, companies: cos.join(',') });
    if (st.choice && !String(st.format).startsWith('s:')) pq.set('choice', st.choice);
    if (st.rate) pq.set('rate', st.rate);
    this.setState({ lastQs: pq.toString() });
    try {
      let data;
      if (String(st.format).startsWith('s:')) {
        // a saved format of the old software (RegisterReportsMst) with its own columns, captions and sums
        const d = await api.get('/saved-queries/' + st.format.slice(2) + '/data', { from, to, companies: cos.join(',') });
        const cols = d.cols.filter((c) => c.show).sort((a, b) => a.seq - b.seq).map((c) => ({ k: c.field, l: c.cap, t: c.dec === 0 ? 'i' : (c.dec != null || c.sum) && typeof (d.rows[0] || {})[c.field] === 'number' ? (c.dec === 3 ? 'q' : 'n') : (/date|dt$/i.test(c.field) ? 'd' : undefined), sum: /sum/i.test(String(c.sum || '')) }));
        data = { cols, rows: d.rows, name: d.name, format: d.name };
      } else {
        data = await api.get('/registers/run', { key: st.key, format: st.format, choice: st.choice || undefined, from, to, companies: cos.join(','), rate: st.rate || undefined });
      }
      this.setState({ data, busy: false, note: data.note || '', err: false, sort: null });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  fmt(v, t) {
    if (v === null || v === undefined || v === '') return '';
    if (t === 'd') return this.dmy(v) || String(v);
    if (t === 'n') { const x = Number(v) || 0; return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    if (t === 'q') { const x = Number(v) || 0; return x.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); }
    if (t === 'p') { const x = Number(v) || 0; return x.toLocaleString('en-IN', { maximumFractionDigits: 4 }); }
    if (t === 'i') return String(Math.round(Number(v) || 0));
    return String(v);
  }
  view() {
    const st = this.state; const d = st.data; if (!d) return [];
    const q = st.q.trim().toLowerCase();
    let rows = q ? d.rows.filter((r) => d.cols.some((c) => String(r[c.k] ?? '').toLowerCase().includes(q))) : d.rows.slice();
    if (st.sort) { const { k, dir } = st.sort; rows.sort((a, b) => { const x = a[k], y = b[k]; const nx = typeof x === 'number' && typeof y === 'number'; return (nx ? x - y : String(x ?? '').localeCompare(String(y ?? ''))) * dir; }); }
    return rows;
  }
  excel() {
    const st = this.state; const d = st.data; if (!d) return;
    const rows = this.view();
    import('@e965/xlsx').then((XLSX) => {
      const aoa = [d.cols.map((c) => c.l)].concat(rows.map((r) => d.cols.map((c) => (c.t === 'd' ? this.dmy(r[c.k]) : r[c.k] ?? ''))));
      aoa.push(d.cols.map((c, i) => (i === 0 ? 'Total' : c.sum ? rows.reduce((a, r) => a + (Number(r[c.k]) || 0), 0) : '')));
      const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Register');
      XLSX.writeFile(wb, (d.format || 'Register').replace(/[^A-Za-z0-9 ()-]/g, '') + '.xlsx');
    });
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api();
    const meta = st.meta || { companies: [], registers: [] };
    const r = this.reg() || { key: st.key, name: 'Registers', formats: [], savedFormats: [] };
    const d = st.data; const rows = this.view();
    const cols = d ? d.cols : [];
    const sumCols = cols.filter((c) => c.sum);
    const groupKey = d && d.group && cols.some((c) => c.k === d.group) ? d.group : null;
    const out = [];
    const cap = 4000; let shown = 0;
    const cellsOf = (x) => cols.map((c) => ({ v: this.fmt(x[c.k], c.t), c: ['n', 'q', 'p', 'i'].includes(c.t) ? 'r' : '' }));
    if (groupKey && st.grouped && !st.sort) {
      let cur = null; let acc = null; let cnt = 0;
      const close = () => { if (cur === null) return; out.push({ rc: 'gt', cells: cols.map((c, i) => ({ v: i === 0 ? 'Total of ' + cur + ' (' + cnt + ')' : c.sum ? this.fmt(acc[c.k], c.t) : '', c: c.sum ? 'r' : '' })) }); };
      for (const x of rows) {
        const g = String(x[groupKey] ?? '');
        if (g !== cur) { close(); cur = g; cnt = 0; acc = {}; if (shown < cap) out.push({ rc: 'gh', cells: cols.map((c, i) => ({ v: i === 0 ? g : '', c: '' })) }); }
        cnt++; sumCols.forEach((c) => { acc[c.k] = (acc[c.k] || 0) + (Number(x[c.k]) || 0); });
        if (shown < cap) { out.push({ rc: '', cells: cellsOf(x) }); shown++; }
      }
      close();
    } else for (const x of rows) { if (shown >= cap) break; out.push({ rc: '', cells: cellsOf(x) }); shown++; }
    const foot = cols.map((c, i) => ({ v: i === 0 ? 'Total (' + rows.length + ')' : c.sum ? this.fmt(rows.reduce((a, x) => a + (Number(x[c.k]) || 0), 0), c.t) : '', c: c.sum ? 'r' : '' }));
    const fmtOpts = r.formats.map((f) => ({ v: f, t: f })).concat((r.savedFormats || []).map((s) => ({ v: 's:' + s.regId, t: '★ ' + s.name })));
    return {
      theme, bootCls: api && !st.meta && !st.err ? 'booting' : '', side: SIDE[r.key] || 'rsp', title: r.name, key: r.key,
      regOpts: meta.registers.map((x) => ({ v: x.key, t: x.name })),
      from: st.from, to: st.to, format: st.format, fmtOpts, rate: st.rate, hasRate: !!r.rate,
      hasChoice: !!r.choices && !String(st.format).startsWith('s:'), choice: st.choice, choiceOpts: (r.choices || []).map((c) => ({ v: c[0], t: c[1] })),
      coRows: meta.companies.map((c) => ({ name: c.short || c.name, on: !!st.cos[c.id], tog: () => { const m = { ...this.state.cos }; m[c.id] = !m[c.id]; this.setState({ cos: m }); } })),
      busy: !!st.busy, q: st.q, grouped: st.grouped, hasGroupCol: !!groupKey,
      count: d ? rows.length + ' rows' + (rows.length > shown ? ' · first ' + shown + ' shown (Excel has all)' : '') : '',
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'tag t-red' : 'tag t-mu',
      noRows: !d || !rows.length, hasRows: !!d && rows.length > 0, emptyMsg: d ? 'Nothing for this selection.' : 'Choose the format and press Show.',
      ptitle: d ? (d.name || r.name) + ' — ' + (d.format || '') + ' — ' + st.from + ' to ' + st.to : '',
      heads: cols.map((c) => ({ l: c.l + (st.sort && st.sort.k === c.k ? (st.sort.dir > 0 ? ' ▲' : ' ▼') : ''), c: ['n', 'q', 'p', 'i'].includes(c.t) ? 'r' : '', sort: () => this.setState({ sort: st.sort && st.sort.k === c.k ? (st.sort.dir > 0 ? { k: c.k, dir: -1 } : null) : { k: c.k, dir: 1 } }) })),
      rows: out, foot,
      set: {
        key: (e) => this.setKey(e.target.value), from: (v) => this.setState({ from: v }), to: (v) => this.setState({ to: v }),
        format: (e) => this.setState({ format: e.target.value, data: null }), choice: (e) => this.setState({ choice: e.target.value, data: null }), rate: (e) => this.setState({ rate: e.target.value }),
        q: (e) => this.setState({ q: e.target.value }), grouped: () => this.setState({ grouped: !st.grouped })
      },
      act: { show: () => this.show(), excel: () => this.excel(), print: () => window.print(), wa: () => this.setState({ wa: { open: true, mobiles: st.wa.mobiles, caption: st.wa.caption || ((d && (d.format || d.name)) || r.name) } }) },
      wa: { open: !!st.wa.open, mobiles: st.wa.mobiles, caption: st.wa.caption,
        setM: (e) => this.setState({ wa: { ...this.state.wa, mobiles: e.target.value } }), setC: (e) => this.setState({ wa: { ...this.state.wa, caption: e.target.value } }),
        close: () => this.setState({ wa: { ...this.state.wa, open: false } }),
        send: async () => { const a = this.api(); if (!a) return; try { const res = await a.post('/share/report', { path: '/print/registers?' + this.state.lastQs, caption: this.state.wa.caption, mobiles: this.state.wa.mobiles });
          this.setState({ wa: { ...this.state.wa, open: false }, note: 'Queued on WhatsApp to ' + res.sent.join(', '), err: false }); } catch (e) { this.setState({ note: a.message(e), err: true }); } } }
    };
  }
}

/* ----- view ----- */
class RegistersView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active={v.side} />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Reports
              </span>
              <span className="m">
                /
              </span>
              <span>
                {v.title}
              </span>
            </div>
            <select className="inp" style={{"width":"260px"}} aria-label="Register" value={v.key} onChange={v.set?.key}>
              {(v.regOpts || []).map((o, $index) => (
                <Fragment key={$index}>
                  <option value={o?.v}>
                    {o?.t}
                  </option>
                </Fragment>
              ))}
            </select>
          </header>
          <div className="top">
            <div className="f w">
              <span>
                From
              </span>
              <DateField fid="rg-from" cls="inp" value={v.from} onChange={v.set?.from} aria="From" />
            </div>
            <div className="f w">
              <span>
                To
              </span>
              <DateField fid="rg-to" cls="inp" value={v.to} onChange={v.set?.to} aria="To" />
            </div>
            {v.hasChoice ? (
              <>
                <div className="f ch">
                  <span>
                    Choice
                  </span>
                  <select className="inp" aria-label="Choice" value={v.choice} onChange={v.set?.choice}>
                    {(v.choiceOpts || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.t}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
            <div className="f fm">
              <span>
                Report format
              </span>
              <select className="inp" aria-label="Report format" value={v.format} onChange={v.set?.format}>
                {(v.fmtOpts || []).map((o, $index) => (
                  <Fragment key={$index}>
                    <option value={o?.v}>
                      {o?.t}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            {v.hasRate ? (
              <>
                <div className="f rt">
                  <span>
                    Interest %
                  </span>
                  <input className="inp" type="text" inputMode="decimal" aria-label="Interest %" value={v.rate} onChange={v.set?.rate} />
                </div>
              </>
            ) : null}
            <div className="f">
              <span>
                Company
              </span>
              <div className="cos">
                {(v.coRows || []).map((c, $index) => (
                  <Fragment key={$index}>
                    <label>
                      <input type="checkbox" checked={c?.on} onChange={c?.tog} />
                      {c?.name}
                    </label>
                  </Fragment>
                ))}
              </div>
            </div>
            <button className="btn pr" type="button" onClick={v.act?.show} disabled={v.busy}>
              Show
            </button>
          </div>
          <div className="bar2">
            <input className="inp srch" type="search" placeholder="Search in the result" aria-label="Search in the result" value={v.q} onChange={v.set?.q} />
            {' '}
            <span className="mu">
              {v.count}
            </span>
            <span className="sp" />
            {' '}
            {v.hasGroupCol ? (
              <>
                <label className="mu" style={{"display":"flex","gap":"6px","alignItems":"center"}}>
                  <input type="checkbox" checked={v.grouped} onChange={v.set?.grouped} />
                  {" Group with sub-totals"}
                </label>
              </>
            ) : null}
            {' '}
            <button className="btn" type="button" onClick={v.act?.excel} disabled={v.noRows}>
              Export to Excel
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.act?.print} disabled={v.noRows}>
              Print
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.act?.wa} disabled={v.noRows}>
              WhatsApp
            </button>
          </div>
          {v.wa?.open ? (
            <>
              <div className="bar2" style={{"gap":"8px"}}>
                <span className="mu">
                  Send this register as PDF on WhatsApp
                </span>
                {' '}
                <input className="inp" type="text" aria-label="WhatsApp numbers" placeholder="Mobile no. (more than one with commas)" value={v.wa?.mobiles} onChange={v.wa?.setM} style={{"width":"280px"}} />
                {' '}
                <input className="inp" type="text" aria-label="Caption" placeholder="Caption" value={v.wa?.caption} onChange={v.wa?.setC} style={{"width":"260px"}} />
                {' '}
                <button className="btn pr" type="button" onClick={v.wa?.send}>
                  Send
                </button>
                {' '}
                <button className="btn" type="button" onClick={v.wa?.close}>
                  Cancel
                </button>
              </div>
            </>
          ) : null}
          {' '}
          {v.hasNote ? (
            <>
              <div className="note2" role="status">
                <span className={v.noteCls}>
                  {v.note}
                </span>
              </div>
            </>
          ) : null}
          <div className="eg">
            <div className="ptitle">
              {v.ptitle}
            </div>
            {v.noRows ? (
              <>
                <div className="empty">
                  {v.emptyMsg}
                </div>
              </>
            ) : null}
            {' '}
            {v.hasRows ? (
              <>
                <table>
                  <thead>
                    <tr>
                      {(v.heads || []).map((h, $index) => (
                        <Fragment key={$index}>
                          <th className={h?.c} onClick={h?.sort}>
                            {h?.l}
                          </th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(v.rows || []).map((r, $index) => (
                      <Fragment key={$index}>
                        <tr className={r?.rc}>
                          {(r?.cells || []).map((c, $index) => (
                            <Fragment key={$index}>
                              <td className={c?.c} title={c?.v}>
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
              </>
            ) : null}
          </div>
        </div>
        <div className="aiw">
          <Assistant page="regs" />
        </div>
      </div>
      </>
    );
  }
}

export default function Registers(props) {
  const theme = useTheme();
  return <RegistersView {...props} theme={theme} />;
}
