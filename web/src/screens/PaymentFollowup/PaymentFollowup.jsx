/* eslint-disable */
// PaymentFollowup — converted 1:1 from the YarnFlow design (PaymentFollowup.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './PaymentFollowup.css?raw';

/* ----- screen logic (same as the design) ----- */
// old FrmPaymentFollowupList (Bank › Payment Followup Entry, Ftype PAYFOLLOWUP): Group Sale / Purchase, Status OPEN /
// CLOSE, New Entry, Open (F2), Close (F5), Show Report, Company Wise Party Balance Not Req?, Refresh, Export; the
// grid in the order of its saved layout (Layout/FollowUpList), a row yellow at 31–60 Due Days and red above 60;
// Party Os. Bal. / Party Group Os. Bal. open the outstanding. The entry (old FrmPaymentFollowupEntry) opens over it.
// [key, caption, kind (t text, n amount, i int, d date, l link)]
const COLS = [['company', 'Company name', 't'], ['pId', 'Party id', 'i'], ['name', 'Party name', 't'], ['partyGroup', 'Party group', 't'], ['broker', 'Broker', 't'], ['collector', 'Collection person', 't'],
  ['salesPerson', 'Sales person', 't'], ['crDays', 'Cr days', 'i'], ['crLimit', 'Cr. limit', 'n'], ['lockDays', 'Lock days', 'i'], ['address', 'Address', 't'], ['mobile', 'Mobile no', 't'], ['gstin', 'GST no', 't'],
  ['legBal', 'Leg. bal.', 'n'], ['lastDate', 'Last follow-up date', 'd'], ['lastDesc', 'Last follow-up desc', 't'], ['nextDate', 'Next follow-up date', 'd'], ['dueDays', 'Due days', 'i'], ['accountHead', 'Account head', 't'],
  ['os', 'Party O/S bal.', 'l'], ['os1', 'Party group O/S bal.', 'l']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { lk: null, meta: null, rows: [], sel: -1, group: 'Sale', status: 'OPEN', onlyFl: false, allCo: false, q: '', note: '', err: false, busy: false, dlg: false, e: null, hist: [], dlgNote: '', dlgErr: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  today() { const d = new Date(); const z = (x) => String(x).padStart(2, '0'); return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  addDays(dmy, n) { const i = this.iso(dmy); if (!i) return ''; const d = new Date(i + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return this.dmy(d.toISOString()); }
  say(note, err) { this.setState({ note, err: !!err }); }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    this.keyH = (ev) => this.onKey(ev); window.addEventListener('keydown', this.keyH);
    try { const [lk, meta] = await Promise.all([api.lookups(), api.get('/payment-followups/meta')]); this.setState({ lk, meta }); await this.load(); }
    catch (ex) { this.say(api.message(ex), true); }
  }
  componentWillUnmount() { if (this.keyH) window.removeEventListener('keydown', this.keyH); }
  /** old FillGridControl */
  async load() {
    const api = this.api(); if (!api) return; const st = this.state;
    this.setState({ busy: true, note: 'Loading…', err: false });
    try { const r = await api.get('/payment-followups/list', { status: st.status, group: st.group, companyWise: st.allCo ? '0' : '1' }); this.setState({ rows: r.rows, sel: -1, busy: false, note: '', err: false }); }
    catch (ex) { this.setState({ busy: false }); this.say(api.message(ex), true); }
  }
  visible() {
    const st = this.state; const q = st.q.trim().toLowerCase();
    return st.rows.map((r, i) => ({ r, i })).filter(({ r }) => (!st.onlyFl || r.flId) && (!q || r.name.toLowerCase().includes(q) || String(r.pId || '').includes(q)));
  }
  blankEntry(partyId) {
    const st = this.state; const t = this.today();
    return { id: null, no: String((st.meta && st.meta.nextNo) || ''), partyId: partyId ? String(partyId) : '', date: t, description: '', userId: st.meta ? String(st.meta.userId || '') : '', nextDays: '2', nextDate: this.addDays(t, 2), done: '0', status: 'OPEN', closeDate: '' };
  }
  /** New Entry / double-click: the entry with the party (old PCode / PName), its follow-ups below */
  async openEntry(partyId, flId, closing) {
    const api = this.api(); if (!api) return;
    try {
      if (flId) {
        const d = await api.get('/payment-followups/' + flId);
        const e = { id: d.id, no: String(d.no), partyId: String(d.partyId), date: this.dmy(d.date), description: d.description, userId: d.userId ? String(d.userId) : '', nextDays: String(d.nextDays), nextDate: this.dmy(d.nextDate),
          done: String(d.done), status: d.status, closeDate: this.dmy(d.closeDate) };
        // old BarBtnCloseFollowUp: the follow-up opened with Status CLOSE and today as the Close Date, to be saved
        if (closing) { e.status = 'CLOSE'; e.closeDate = this.today(); }
        this.setState({ dlg: true, e, hist: d.history, dlgNote: closing ? 'Status set to CLOSE — Save to close it' : '', dlgErr: false });
      } else {
        const m = await api.get('/payment-followups/meta', { partyId: partyId || undefined });
        const e = { ...this.blankEntry(partyId), no: String(m.nextNo), done: String(m.done) };
        this.setState({ meta: { ...this.state.meta, ...m }, dlg: true, e, hist: partyId ? m.history : [], dlgNote: '', dlgErr: false });
      }
    } catch (ex) { this.say(api.message(ex), true); }
  }
  async pickParty(r) {
    const api = this.api(); const id = r ? String(r.id) : '';
    this.setState({ e: { ...this.state.e, partyId: id } });
    if (!api || !id) { this.setState({ hist: [] }); return; }
    try { const m = await api.get('/payment-followups/meta', { partyId: id }); if (!this.state.e.id) this.setState({ e: { ...this.state.e, done: String(m.done) } }); this.setState({ hist: m.history }); } catch (ex) {}
  }
  async save() {
    const api = this.api(); const e = this.state.e; if (!api || !e) return;
    this.setState({ busy: true });
    try {
      const body = { partyId: e.partyId || null, date: this.iso(e.date), description: e.description, userId: e.userId || null, nextDays: Number(e.nextDays) || 0, nextDate: this.iso(e.nextDate) || null,
        status: e.status, closeDate: this.iso(e.closeDate) || null, side: this.state.group };
      const out = e.id ? await api.put('/payment-followups/' + e.id, body) : await api.post('/payment-followups', body);
      // old BtnSave: Clear and the party's list again
      const m = await api.get('/payment-followups/meta', { partyId: e.partyId });
      this.setState({ busy: false, meta: { ...this.state.meta, ...m }, e: { ...this.blankEntry(e.partyId), no: String(m.nextNo), done: String(m.done) }, hist: m.history, dlgNote: out.message, dlgErr: false });
      this.load();
    } catch (ex) { this.setState({ busy: false, dlgNote: api.message(ex), dlgErr: true }); }
  }
  async del() {
    const api = this.api(); const e = this.state.e; if (!api || !e || !e.id) return;
    if (!window.confirm('Are You Sure Want To Delete Entry ?')) return;
    try {
      const out = await api.del('/payment-followups/' + e.id);
      const m = await api.get('/payment-followups/meta', { partyId: e.partyId });
      this.setState({ meta: { ...this.state.meta, ...m }, e: { ...this.blankEntry(e.partyId), no: String(m.nextNo), done: String(m.done) }, hist: m.history, dlgNote: out.message, dlgErr: false });
      this.load();
    } catch (ex) { this.setState({ dlgNote: api.message(ex), dlgErr: true }); }
  }
  focused() { const st = this.state; return st.sel >= 0 ? st.rows[st.sel] : null; }
  /** old BarBtnOpenFollowUp */
  async reopen() {
    const api = this.api(); const r = this.focused(); if (!api) return;
    if (!r || !r.flId) return this.say('Please Select Follow Up', true);
    if (!window.confirm('Are You Sure Want To Open FollowUp ?')) return;
    try { const out = await api.post('/payment-followups/' + r.flId + '/open', {}); this.say(out.message); await this.load(); } catch (ex) { this.say(api.message(ex), true); }
  }
  /** old BarBtnCloseFollowUp */
  closeFl() {
    const r = this.focused(); if (!r || !r.flId) return this.say('Please Select Follow Up', true);
    if (!window.confirm('Are You Sure Want To Close FollowUp ?')) return;
    this.openEntry(r.partyId, r.flId, true);
  }
  /** Party Os. Bal. / Party Group Os. Bal. (old OpenOutStanding): the pending bills of the party / its party group, every
   *  bill date, the receipts up to today; a Purchase party's ledger (the outstanding is of sale bills and notes) */
  openOs(r, grp) {
    if (grp && !r.partyGroupId) return this.say('No party group for ' + r.name, true);
    if (this.state.group === 'Purchase') {
      try { window.localStorage.setItem('yf-ledger', JSON.stringify({ id: r.partyId })); } catch (ex) {}
      const a = document.createElement('a'); a.href = 'Ledger' + ((this.props.theme ?? 'dark') === 'light' ? 'Light' : '') + '.dc.html'; document.body.appendChild(a); a.click(); a.remove(); return;
    }
    const t = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const p = { from: '2000-01-01', to: t, choice: 'pending', by: 'group', types: 'SAL,GENSAL,DBNT', ...(grp ? { partyGroups: String(r.partyGroupId) } : { parties: String(r.partyId) }) };
    const qs = Object.keys(p).map((k) => k + '=' + encodeURIComponent(p[k])).join('&');
    try { window.open('/print/outstanding?' + qs, '_blank'); } catch (ex) {}
  }
  async excel(rowsAoa, name) { const XLSX = await import('@e965/xlsx'); const ws = XLSX.utils.aoa_to_sheet(rowsAoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, name); XLSX.writeFile(wb, name + '.xlsx'); }
  onKey(ev) {
    if (!ev) return;
    if (this.state.dlg) {
      if (ev.key === 'Escape') { this.setState({ dlg: false }); return; }
      if (ev.key === 'F2' || ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === 's')) { ev.preventDefault(); this.save(); }
      return;
    }
    if (ev.key === 'F2') { ev.preventDefault(); this.reopen(); }
    if (ev.key === 'F5') { ev.preventDefault(); this.closeFl(); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api();
    const inr = (x) => { const v = Number(x) || 0; const s0 = Math.abs(v).toFixed(2); let [i, fr] = s0.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + '.' + fr; };
    const vis = this.visible();
    const rows = vis.map(({ r, i }) => ({
      rc: (r.dueDays > 60 ? 'rd' : r.dueDays > 30 ? 'y' : '') + (st.sel === i ? ' sel' : ''),
      pick: () => this.setState({ sel: i }), open: () => { this.setState({ sel: i }); this.openEntry(r.partyId, r.flId, false); },
      cells: COLS.map(([k, , t]) => {
        if (t === 'l') return { link: true, v: 'O.S. details', go: (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); this.openOs(r, k === 'os1'); }, c: '' };
        const v = r[k]; const s = t === 'n' ? inr(v) : t === 'd' ? this.dmy(v) : v === null || v === undefined ? '' : String(v);
        return { txt: true, v: s, t: k === 'lastDesc' || k === 'address' ? s : '', c: t === 'n' || t === 'i' ? 'r' : '' };
      })
    }));
    const foot = COLS.map(([k], j) => ({ v: j === 0 ? vis.length + ' parties' : k === 'legBal' ? inr(vis.reduce((a, { r }) => a + (Number(r.legBal) || 0), 0)) : '', c: k === 'legBal' ? 'r' : '' }));
    const e = st.e || this.blankEntry();
    const lk = st.lk || {};
    // old: the party list of the entry is every party (P_Type 'Party'), Sale or Purchase
    const parties = lk.parties || [];
    const upd = (k) => (ev) => this.setState({ e: { ...this.state.e, [k]: ev && ev.target ? ev.target.value : ev } });
    return {
      theme, bootCls: api && !st.lk && !st.err ? 'booting' : '', busy: !!st.busy,
      groupSeg: ['Sale', 'Purchase'].map((g) => ({ l: g, c: st.group === g ? 'on' : '', go: () => this.setState({ group: g }, () => this.load()) })),
      statusSeg: ['OPEN', 'CLOSE'].map((g) => ({ l: g === 'OPEN' ? 'Open' : 'Closed', c: st.status === g ? 'on' : '', go: () => this.setState({ status: g }, () => this.load()) })),
      onlyFl: st.onlyFl, allCo: st.allCo, q: st.q,
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'tag t-red' : 'tag t-green',
      heads: COLS.map((c) => ({ l: c[1], c: c[2] === 'n' || c[2] === 'i' ? 'r' : '' })), rows, foot,
      dlg: st.dlg, e, who: e.id ? 'Follow-up ' + e.no : 'New follow-up', noDel: !e.id || !!st.busy,
      parties, partyCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      userOpts: ((st.meta && st.meta.users) || []).map((u) => ({ v: String(u.id), t: u.name })),
      hasDlgNote: !!st.dlgNote, dlgNote: st.dlgNote, dlgNoteCls: st.dlgErr ? 'tag t-red' : 'tag t-green',
      hist: st.hist.map((x) => ({ rc: e.id === x.id ? 'on hov' : 'hov', no: x.no, party: x.party, date: this.dmy(x.date), description: x.description, user: x.user, nextDays: x.nextDays, nextDate: this.dmy(x.nextDate), countNo: x.countNo, status: x.status, closeDate: this.dmy(x.closeDate), collector: x.collector,
        open: () => this.openEntry(x.partyId, x.id, false) })),
      set: {
        party: (r) => this.pickParty(r), date: (v) => { const nd = Number(this.state.e.nextDays) || 0; this.setState({ e: { ...this.state.e, date: v, nextDate: nd > 0 ? this.addDays(v, nd) : this.state.e.nextDate } }); },
        description: upd('description'), userId: upd('userId'), nextDate: upd('nextDate'), closeDate: upd('closeDate'),
        // old TxtFolloupNextDays_KeyDown: the next date is the follow-up date + the days
        nextDays: (ev) => { const v = ev.target.value; const nd = Number(v) || 0; this.setState({ e: { ...this.state.e, nextDays: v, nextDate: nd > 0 ? this.addDays(this.state.e.date, nd) : this.state.e.nextDate } }); },
        status: (ev) => { const v = ev.target.value; this.setState({ e: { ...this.state.e, status: v, closeDate: v === 'CLOSE' ? (this.state.e.closeDate || this.today()) : '' } }); }
      },
      act: {
        newEntry: () => { const r = this.focused(); this.openEntry(r ? r.partyId : null, null, false); }, reopen: () => this.reopen(), close: () => this.closeFl(), refresh: () => this.load(),
        onlyFl: () => this.setState({ onlyFl: !st.onlyFl }), allCo: () => this.setState({ allCo: !st.allCo }, () => this.load()), search: (ev) => this.setState({ q: ev.target.value }),
        excel: () => this.excel([COLS.filter((c) => c[2] !== 'l').map((c) => c[1])].concat(vis.map(({ r }) => COLS.filter((c) => c[2] !== 'l').map(([k, , t]) => (t === 'd' ? this.dmy(r[k]) : r[k] ?? '')))), 'FollowupList'),
        save: () => this.save(), del: () => this.del(), cancel: () => this.openEntry(e.partyId || null, null, false), closeDlg: () => this.setState({ dlg: false }),
        histExcel: () => this.excel([['Entry no', 'Party', 'Follow-up date', 'Description', 'Follow-up by', 'Next days', 'Next follow-up', 'No. of follow-up', 'Status', 'Close date', 'Collection person']].concat(st.hist.map((x) => [x.no, x.party, this.dmy(x.date), x.description, x.user, x.nextDays, this.dmy(x.nextDate), x.countNo, x.status, this.dmy(x.closeDate), x.collector])), 'FollowupList')
      }
    };
  }
}

/* ----- view ----- */
class PaymentFollowupView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="payfl" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <span className="m">
                {"Bank & cash"}
              </span>
              <span className="m">
                /
              </span>
              <span>
                Payment follow-up
              </span>
            </div>
          </header>
          <div className="tb" role="toolbar" aria-label="Tools">
            <span className="lab">
              Group
            </span>
            <div className="seg">
              {(v.groupSeg || []).map((s, $index) => (
                <Fragment key={$index}>
                  <button type="button" className={s?.c} onClick={s?.go}>
                    {s?.l}
                  </button>
                </Fragment>
              ))}
            </div>
            <span className="lab">
              Status
            </span>
            <div className="seg">
              {(v.statusSeg || []).map((s, $index) => (
                <Fragment key={$index}>
                  <button type="button" className={s?.c} onClick={s?.go}>
                    {s?.l}
                  </button>
                </Fragment>
              ))}
            </div>
            <span className="sep" />
            {' '}
            <button className="btn sm pr" type="button" onClick={v.act?.newEntry}>
              New entry
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.reopen} title="F2">
              Open (F2)
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.close} title="F5">
              Close (F5)
            </button>
            {' '}
            <span className="sep" />
            {' '}
            <label className="chk">
              <input type="checkbox" checked={v.onlyFl} onChange={v.act?.onlyFl} />
              {" Show report (with follow-up only)"}
            </label>
            {' '}
            <label className="chk">
              <input type="checkbox" checked={v.allCo} onChange={v.act?.allCo} />
              {" All companies' balance together"}
            </label>
            {' '}
            <input className="inp srch" type="search" placeholder="Search party" aria-label="Search party" value={v.q} onChange={v.act?.search} />
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.refresh} disabled={v.busy}>
              Refresh
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.excel}>
              Export to Excel
            </button>
            {' '}
            <span className="leg">
              <span>
                <i style={{"background":"var(--yel)"}} />
                Due 31–60 days
              </span>
              <span>
                <i style={{"background":"var(--red)"}} />
                Above 60 days
              </span>
            </span>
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
                {(v.rows || []).map((r, $index) => (
                  <Fragment key={$index}>
                    <tr className={r?.rc} onClick={r?.pick} onDoubleClick={r?.open}>
                      {(r?.cells || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <td className={c?.c} title={c?.t}>
                            {c?.link ? (
                              <>
                                <span className="lk" onClick={c?.go}>
                                  {c?.v}
                                </span>
                              </>
                            ) : null}
                            {c?.txt ? (
                              <>
                                {c?.v}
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
        {v.dlg ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Payment follow-up entry">
                <div className="hd">
                  <b>
                    Payment follow-up entry
                  </b>
                  <span className="muted">
                    {v.who}
                  </span>
                </div>
                <div className="fm">
                  <div className="f">
                    <span>
                      Follow-up id
                    </span>
                    <input className="inp" type="text" aria-label="Follow-up id" value={v.e?.no} readOnly />
                  </div>
                  <div className="f c2">
                    <span>
                      Party
                    </span>
                    <Lookup fid="fl-party" cls="inp" rows={v.parties} cols={v.partyCols} value={v.e?.partyId} onPick={v.set?.party} ph="Party" noun="party" />
                  </div>
                  <div className="f">
                    <span>
                      Follow-up date
                    </span>
                    <DateField fid="fl-date" cls="inp" value={v.e?.date} onChange={v.set?.date} aria="Follow-up date" />
                  </div>
                  <div className="f c4">
                    <span>
                      Description
                    </span>
                    <textarea className="inp" aria-label="Description" value={v.e?.description} onChange={v.set?.description} />
                  </div>
                  <div className="f">
                    <span>
                      Follow-up user
                    </span>
                    <select className="inp" aria-label="Follow-up user" value={v.e?.userId} onChange={v.set?.userId}>
                      <option value="" />
                      {(v.userOpts || []).map((o, $index) => (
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
                      Next follow-up days
                    </span>
                    <input className="inp r" type="text" inputMode="numeric" aria-label="Next follow-up days" value={v.e?.nextDays} onChange={v.set?.nextDays} />
                  </div>
                  <div className="f">
                    <span>
                      Next follow-up date
                    </span>
                    <DateField fid="fl-next" cls="inp" value={v.e?.nextDate} onChange={v.set?.nextDate} aria="Next follow-up date" />
                  </div>
                  <div className="f">
                    <span>
                      Follow-ups done till today
                    </span>
                    <input className="inp r" type="text" aria-label="Follow-ups done till today" value={v.e?.done} readOnly />
                  </div>
                  <div className="f">
                    <span>
                      Status
                    </span>
                    <select className="inp" aria-label="Status" value={v.e?.status} onChange={v.set?.status}>
                      <option value="OPEN">
                        OPEN
                      </option>
                      <option value="CLOSE">
                        CLOSE
                      </option>
                    </select>
                  </div>
                  <div className="f">
                    <span>
                      Close date
                    </span>
                    <DateField fid="fl-close" cls="inp" value={v.e?.closeDate} onChange={v.set?.closeDate} aria="Close date" />
                  </div>
                </div>
                <div className="act2">
                  <button className="btn pr" type="button" onClick={v.act?.save} disabled={v.busy}>
                    Save (F2)
                  </button>
                  {' '}
                  <button className="btn no" type="button" onClick={v.act?.del} disabled={v.noDel}>
                    Delete
                  </button>
                  {' '}
                  <button className="btn" type="button" onClick={v.act?.cancel}>
                    Cancel
                  </button>
                  {' '}
                  <span className="sp" />
                  {v.hasDlgNote ? (
                    <>
                      <span className={v.dlgNoteCls}>
                        {v.dlgNote}
                      </span>
                    </>
                  ) : null}
                  {' '}
                  <button className="btn" type="button" onClick={v.act?.histExcel}>
                    Export to Excel
                  </button>
                  {' '}
                  <button className="btn" type="button" onClick={v.act?.closeDlg}>
                    Close (Esc)
                  </button>
                </div>
                <div className="lst">
                  <table>
                    <thead>
                      <tr>
                        <th>
                          Entry no
                        </th>
                        <th>
                          Party
                        </th>
                        <th>
                          Follow-up date
                        </th>
                        <th>
                          Description
                        </th>
                        <th>
                          Follow-up by
                        </th>
                        <th>
                          Next days
                        </th>
                        <th>
                          Next follow-up
                        </th>
                        <th>
                          No. of follow-up
                        </th>
                        <th>
                          Status
                        </th>
                        <th>
                          Close date
                        </th>
                        <th>
                          Collection person
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(v.hist || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <tr className={x?.rc} onDoubleClick={x?.open} title="Double-click to open">
                            <td>
                              {x?.no}
                            </td>
                            <td>
                              {x?.party}
                            </td>
                            <td>
                              {x?.date}
                            </td>
                            <td title={x?.description}>
                              {x?.description}
                            </td>
                            <td>
                              {x?.user}
                            </td>
                            <td>
                              {x?.nextDays}
                            </td>
                            <td>
                              {x?.nextDate}
                            </td>
                            <td>
                              {x?.countNo}
                            </td>
                            <td>
                              {x?.status}
                            </td>
                            <td>
                              {x?.closeDate}
                            </td>
                            <td>
                              {x?.collector}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="payfl" />
        </div>
      </div>
      </>
    );
  }
}

export default function PaymentFollowup(props) {
  const theme = useTheme();
  return <PaymentFollowupView {...props} theme={theme} />;
}
