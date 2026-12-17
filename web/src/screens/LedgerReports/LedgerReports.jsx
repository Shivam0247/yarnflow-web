/* eslint-disable */
// LedgerReports — converted 1:1 from the YarnFlow design (LedgerReports.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './LedgerReports.css?raw';

/* ----- screen logic (same as the design) ----- */
// old Report Selection for Account Ledger › Multiple Ledger / Group Wise Ledger / Account Confirmation Ledger: From,
// To, the report format of the mode, Company / Group / Account selections, Transactional Party, Opening Bal. Req?,
// Preview (the old Crystal reports, here /print/ledgers). Multiple ledger takes the ticked accounts; group wise takes
// every account of the ticked groups; account confirmation takes either.
const MODES = [['multiple', 'Multiple ledger', 'lmul'], ['group', 'Group wise ledger', 'lgrp'], ['confirm', 'Account confirmation', 'lcon']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { lk: null, meta: null, mode: 'multiple', format: '', from: '', to: '', cos: {}, grs: {}, acs: {}, gq: '', aq: '', onlyTxn: false, opening: true, note: '', ok: '', wa: { open: false, mobiles: '', caption: '' } }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    let mode = 'multiple'; try { const m = window.localStorage.getItem('yf-lrep'); if (m) { window.localStorage.removeItem('yf-lrep'); if (MODES.some((x) => x[0] === m)) mode = m; } } catch (e) {}
    this.onMode = (e) => { try { window.localStorage.removeItem('yf-lrep'); } catch (x) {} const m = e && e.detail; if (MODES.some((x) => x[0] === m)) this.setMode(m); };
    try { window.addEventListener('yf-lrep', this.onMode); } catch (e) {}
    try {
      const [lk, meta] = await Promise.all([api.lookups(), api.get('/ledger-reports/meta')]);
      const cos = {}; cos[String(api.session.companyId || (meta.companies[0] || {}).id)] = true;
      const t = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      this.setState({ lk, meta, cos, from: this.dmy(meta.from), to: this.dmy(t < meta.to ? t : meta.to), mode, format: meta.formats[mode][0] });
    } catch (e) { this.setState({ note: api.message(e) }); }
  }
  componentWillUnmount() { try { window.removeEventListener('yf-lrep', this.onMode); } catch (e) {} }
  setMode(mode) { const meta = this.state.meta; this.setState({ mode, format: meta ? meta.formats[mode][0] : '', note: '' }); }
  accounts() {
    const lk = this.state.lk; if (!lk) return [];
    return (lk.ledgers || []).map((a) => ({ id: a.id, name: a.name, groupId: a.groupId, group: a.groupName || '', city: a.city || '' }));
  }
  preview() { const qs = this.qs(); if (qs) { try { window.open('/print/ledgers?' + qs, '_blank'); } catch (e) {} } }
  async sendWa() {
    const api = this.api(); const qs = this.qs(); if (!api || !qs) return;
    try { const r = await api.post('/share/report', { path: '/print/ledgers?' + qs, caption: this.state.wa.caption, mobiles: this.state.wa.mobiles });
      this.setState({ wa: { ...this.state.wa, open: false }, ok: 'Queued on WhatsApp to ' + r.sent.join(', ') }); }
    catch (e) { this.setState({ note: api.message(e) }); }
  }
  qs() {
    const st = this.state; const from = this.iso(st.from), to = this.iso(st.to);
    if (!from || !to) return this.setState({ note: 'Please Enter Date' });
    const cos = Object.keys(st.cos).filter((k) => st.cos[k]);
    if (!cos.length) return this.setState({ note: 'Please Select Company' });
    const grs = st.mode === 'multiple' ? [] : Object.keys(st.grs).filter((k) => st.grs[k]);
    const acs = st.mode === 'group' ? [] : Object.keys(st.acs).filter((k) => st.acs[k]);
    if (st.mode === 'group' && !grs.length) return this.setState({ note: 'Please Select Group' });
    if (st.mode === 'multiple' && !acs.length) return this.setState({ note: 'Please Select Account' });
    if (st.mode === 'confirm' && !acs.length && !grs.length) return this.setState({ note: 'Please Select Account or Group' });
    this.setState({ note: '' });
    const p = { format: st.format, from, to, companies: cos.join(','), onlyTxn: st.onlyTxn ? '1' : '0', opening: st.opening ? '1' : '0' };
    if (grs.length) p.groups = grs.join(','); if (acs.length) p.accounts = acs.join(',');
    return Object.keys(p).map((k) => k + '=' + encodeURIComponent(p[k])).join('&');
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api();
    const meta = st.meta || { companies: [], groups: [], formats: { multiple: [], group: [], confirm: [] } };
    const tog = (k, id) => () => { const m = { ...this.state[k] }; m[id] = !m[id]; this.setState({ [k]: m }); };
    const gq = st.gq.trim().toLowerCase(), aq = st.aq.trim().toLowerCase();
    const grs = meta.groups.filter((g) => !gq || g.name.toLowerCase().includes(gq));
    const ticked = new Set(Object.keys(st.grs).filter((k) => st.grs[k]).map(Number));
    const all = this.accounts();
    let acs = all.filter((a) => (!ticked.size || ticked.has(Number(a.groupId))) && (!aq || a.name.toLowerCase().includes(aq)));
    const shown = acs.slice(0, 400);
    const showAcc = st.mode !== 'group', showGrp = true;
    const mode = MODES.find((m) => m[0] === st.mode) || MODES[0];
    const nOn = (o) => Object.keys(o).filter((k) => o[k]).length;
    return {
      theme, bootCls: api && !st.lk && !st.note ? 'booting' : '', side: mode[2], title: mode[1],
      modeSeg: MODES.map((m) => ({ l: m[1], c: st.mode === m[0] ? 'on' : '', go: () => this.setMode(m[0]) })),
      from: st.from, to: st.to, format: st.format, fmtOpts: meta.formats[st.mode] || [], onlyTxn: st.onlyTxn, opening: st.opening,
      hasNote: !!st.note, note: st.note,
      coRows: meta.companies.map((c) => ({ name: c.name, on: !!st.cos[c.id], tog: tog('cos', c.id) })), coCount: nOn(st.cos) + ' ticked',
      grRows: grs.map((g) => ({ name: g.name, on: !!st.grs[g.id], tog: tog('grs', g.id) })), grCount: nOn(st.grs) + ' ticked',
      acRows: showAcc ? shown.map((a) => ({ name: a.name, sub: a.group + (a.city ? ' · ' + a.city : ''), on: !!st.acs[a.id], tog: tog('acs', a.id) })) : [],
      acCount: showAcc ? nOn(st.acs) + ' ticked' : 'every account of the ticked groups',
      acHint: showAcc ? (acs.length > shown.length ? 'first ' + shown.length + ' of ' + acs.length + ' — search to narrow' : acs.length + ' shown') : '',
      gq: st.gq, aq: st.aq,
      set: {
        from: (v) => this.setState({ from: v }), to: (v) => this.setState({ to: v }), format: (e) => this.setState({ format: e.target.value }),
        onlyTxn: () => this.setState({ onlyTxn: !st.onlyTxn }), opening: () => this.setState({ opening: !st.opening }),
        gq: (e) => this.setState({ gq: e.target.value }), aq: (e) => this.setState({ aq: e.target.value })
      },
      wa: { open: !!st.wa.open, mobiles: st.wa.mobiles, caption: st.wa.caption, setM: (e) => this.setState({ wa: { ...this.state.wa, mobiles: e.target.value } }),
        setC: (e) => this.setState({ wa: { ...this.state.wa, caption: e.target.value } }), close: () => this.setState({ wa: { ...this.state.wa, open: false } }), send: () => this.sendWa() },
      hasOk: !!st.ok, ok: st.ok,
      act: {
        preview: () => this.preview(), wa: () => this.setState({ wa: { ...st.wa, open: true, caption: st.wa.caption || st.format }, ok: '' }),
        coAll: () => this.setState({ cos: Object.fromEntries(meta.companies.map((c) => [c.id, true])) }), coNone: () => this.setState({ cos: {} }),
        grAll: () => this.setState({ grs: { ...st.grs, ...Object.fromEntries(grs.map((g) => [g.id, true])) } }), grNone: () => this.setState({ grs: {} }),
        acAll: () => this.setState({ acs: { ...st.acs, ...Object.fromEntries(acs.map((a) => [a.id, true])) } }), acNone: () => this.setState({ acs: {} })
      }
    };
  }
}

/* ----- view ----- */
class LedgerReportsView extends Component {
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
              <span className="m">
                Account ledger
              </span>
              <span className="m">
                /
              </span>
              <span>
                {v.title}
              </span>
            </div>
            <div className="seg">
              {(v.modeSeg || []).map((s, $index) => (
                <Fragment key={$index}>
                  <button type="button" className={s?.c} onClick={s?.go}>
                    {s?.l}
                  </button>
                </Fragment>
              ))}
            </div>
          </header>
          <div className="top">
            <div className="f w">
              <span>
                From
              </span>
              <DateField fid="lr-from" cls="inp" value={v.from} onChange={v.set?.from} aria="From" />
            </div>
            <div className="f w">
              <span>
                To
              </span>
              <DateField fid="lr-to" cls="inp" value={v.to} onChange={v.set?.to} aria="To" />
            </div>
            <div className="f fm">
              <span>
                Report format
              </span>
              <select className="inp" aria-label="Report format" value={v.format} onChange={v.set?.format}>
                {(v.fmtOpts || []).map((o, $index) => (
                  <Fragment key={$index}>
                    <option value={o}>
                      {o}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            <label className="chk">
              <input type="checkbox" checked={v.onlyTxn} onChange={v.set?.onlyTxn} />
              {" Transactional party only"}
            </label>
            {' '}
            <label className="chk">
              <input type="checkbox" checked={v.opening} onChange={v.set?.opening} />
              {" Opening balance"}
            </label>
            {' '}
            <button className="btn pr" type="button" onClick={v.act?.preview}>
              Preview
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.act?.wa}>
              WhatsApp
            </button>
          </div>
          {v.wa?.open ? (
            <>
              <div className="top">
                <span style={{"fontSize":"13px"}}>
                  Send the preview as PDF on WhatsApp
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
          {v.hasOk ? (
            <>
              <div className="note2" role="status">
                <span className="tag">
                  {v.ok}
                </span>
              </div>
            </>
          ) : null}
          {' '}
          {v.hasNote ? (
            <>
              <div className="note2" role="status">
                <span className="tag t-red">
                  {v.note}
                </span>
              </div>
            </>
          ) : null}
          <div className="cols">
            <div className="box">
              <div className="bh">
                Company
                <span className="ct">
                  {v.coCount}
                </span>
              </div>
              <div className="bl">
                {(v.coRows || []).map((r, $index) => (
                  <Fragment key={$index}>
                    <label>
                      <input type="checkbox" checked={r?.on} onChange={r?.tog} />
                      {r?.name}
                    </label>
                  </Fragment>
                ))}
              </div>
              <div className="ba">
                <button className="btn sm" type="button" onClick={v.act?.coAll}>
                  All
                </button>
                <button className="btn sm" type="button" onClick={v.act?.coNone}>
                  None
                </button>
              </div>
            </div>
            <div className="box">
              <div className="bh">
                Account group
                <span className="ct">
                  {v.grCount}
                </span>
              </div>
              <div className="bs">
                <input className="inp" type="search" placeholder="Search group" aria-label="Search group" value={v.gq} onChange={v.set?.gq} />
              </div>
              <div className="bl">
                {(v.grRows || []).map((r, $index) => (
                  <Fragment key={$index}>
                    <label>
                      <input type="checkbox" checked={r?.on} onChange={r?.tog} />
                      {r?.name}
                    </label>
                  </Fragment>
                ))}
              </div>
              <div className="ba">
                <button className="btn sm" type="button" onClick={v.act?.grAll}>
                  All shown
                </button>
                <button className="btn sm" type="button" onClick={v.act?.grNone}>
                  None
                </button>
              </div>
            </div>
            <div className="box">
              <div className="bh">
                Account
                <span className="ct">
                  {v.acCount}
                </span>
              </div>
              <div className="bs">
                <input className="inp" type="search" placeholder="Search account (in the ticked groups, or all)" aria-label="Search account" value={v.aq} onChange={v.set?.aq} />
              </div>
              <div className="bl">
                {(v.acRows || []).map((r, $index) => (
                  <Fragment key={$index}>
                    <label>
                      <input type="checkbox" checked={r?.on} onChange={r?.tog} />
                      {r?.name}
                      <span className="mu">
                        {r?.sub}
                      </span>
                    </label>
                  </Fragment>
                ))}
              </div>
              <div className="ba">
                <button className="btn sm" type="button" onClick={v.act?.acAll}>
                  All shown
                </button>
                <button className="btn sm" type="button" onClick={v.act?.acNone}>
                  None
                </button>
                <span className="mu" style={{"marginLeft":"auto","fontSize":"12px","color":"var(--t3)"}}>
                  {v.acHint}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="lrep" />
        </div>
      </div>
      </>
    );
  }
}

export default function LedgerReports(props) {
  const theme = useTheme();
  return <LedgerReportsView {...props} theme={theme} />;
}
