/* eslint-disable */
// SalesTargets — Transaction › Order › Sales Targets: each user's kg target for a month against what their parties
// booked (approved saudas), what was collected from their parties, and the visits and payment follow-ups they logged
// in the Sales app. ADMIN users set the targets and which sales person (Master › Persons) each user is; the Sales app
// home shows each user their own target. A row opens that user's visits of the month.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './SalesTargets.css?raw';

const monthNow = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };
const monthLabel = (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const kg = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const inr = (n) => '₹ ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const num = (v) => { const s = String(v ?? '').replace(/[,\s]/g, ''); if (s === '') return 0; const n = Number(s); return isNaN(n) || n < 0 ? NaN : n; };
const at = (t) => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const WHAT = { ORDER: 'Order', PAYMENT: 'Payment', OTHER: 'Other' };

class SalesTargets extends DCLogic {
  constructor(p) { super(p); this.state = { month: monthNow(), data: null, edits: {}, busy: false, msg: null, open: null, visits: {} }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  admin() { const api = this.api(); return !!(api && api.session && api.session.user && api.session.user.role === 'ADMIN'); }
  componentDidMount() { this.load(); this._key = (e) => { if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') { e.preventDefault(); this.save(); } }; window.addEventListener('keydown', this._key); }
  componentWillUnmount() { window.removeEventListener('keydown', this._key); }
  dirty() { return Object.keys(this.state.edits).length > 0; }
  say(text, ok = true) { this.setState({ msg: { text, ok } }); }

  async load(month) {
    const api = this.api(); if (!api) return;
    const m = month || this.state.month;
    try { const data = await api.get('/sales-targets', { month: m }); this.setState({ data, month: m, edits: {}, open: null, visits: {} }); }
    catch (e) { this.say(api.message(e), false); }
  }
  setMonth(m) {
    if (!m || m === this.state.month) return;
    if (this.dirty() && !window.confirm('You have targets not saved yet. Leave them and open ' + monthLabel(m) + '?')) return;
    this.setState({ msg: null }); this.load(m);
  }
  edit(userId, k, v) { const e = { ...this.state.edits }; e[userId] = { ...(e[userId] || {}), [k]: v }; this.setState({ edits: e, msg: null }); }
  val(r, k) { const e = this.state.edits[r.userId]; return e && k in e ? e[k] : k === 'targetKg' ? (r.targetKg ? String(r.targetKg) : '') : (r.personId ? String(r.personId) : ''); }

  async save() {
    const api = this.api(); const st = this.state; if (!api || !st.data || st.busy) return;
    const ids = Object.keys(st.edits);
    if (!ids.length) { this.say('Nothing to save'); return; }
    const rows = [];
    for (const id of ids) {
      const r = st.data.rows.find((x) => String(x.userId) === id); if (!r) continue;
      const t = num(this.val(r, 'targetKg'));
      if (isNaN(t)) { this.say(r.name + ': enter the target in kg', false); return; }
      const e = st.edits[id];
      rows.push({ userId: r.userId, targetKg: t, ...('personId' in e ? { personId: e.personId ? Number(e.personId) : null } : {}) });
    }
    this.setState({ busy: true });
    try { await api.put('/sales-targets', { month: st.month, rows }); await this.load(); this.say('✓ Saved ' + rows.length + (rows.length === 1 ? ' target' : ' targets') + ' for ' + monthLabel(st.month)); }
    catch (e) { this.say(api.message(e), false); } finally { this.setState({ busy: false }); }
  }
  /** start this month from last month's targets (only users with no target yet) */
  async copyLast() {
    const api = this.api(); const st = this.state; if (!api || !st.data) return;
    try {
      const last = await api.get('/sales-targets', { month: prevMonth(st.month) });
      const e = { ...st.edits }; let n = 0;
      for (const r of last.rows) {
        const cur = st.data.rows.find((x) => x.userId === r.userId);
        if (r.targetKg > 0 && cur && !cur.targetKg && !(e[r.userId] && 'targetKg' in e[r.userId])) { e[r.userId] = { ...(e[r.userId] || {}), targetKg: String(r.targetKg) }; n++; }
      }
      this.setState({ edits: e }); this.say(n ? n + ' targets taken from ' + monthLabel(prevMonth(st.month)) + ' — check and Save' : 'No targets in ' + monthLabel(prevMonth(st.month)) + ' to take', !!n);
    } catch (x) { this.say(api.message(x), false); }
  }
  async toggle(r) {
    const st = this.state;
    if (st.open === r.userId) { this.setState({ open: null }); return; }
    this.setState({ open: r.userId });
    if (st.visits[r.userId]) return;
    const api = this.api(); const [y, m] = st.month.split('-').map(Number);
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    try { const v = await api.get('/sales-app/visits', { all: '1', userId: r.userId, from: st.month + '-01', to }); this.setState({ visits: { ...this.state.visits, [r.userId]: v.rows } }); }
    catch (e) { this.setState({ visits: { ...this.state.visits, [r.userId]: [] } }); }
  }

  render() {
    const st = this.state; const d = st.data; const theme = this.props.theme ?? 'dark'; const admin = this.admin();
    const rows = d ? d.rows : [];
    const tot = rows.reduce((a, r) => ({ t: a.t + (num(this.val(r, 'targetKg')) || 0), k: a.k + r.achievedKg, v: a.v + r.achievedValue, c: a.c + r.collected, vi: a.vi + r.visits, f: a.f + r.followups }), { t: 0, k: 0, v: 0, c: 0, vi: 0, f: 0 });
    const pct = (a, t) => (t > 0 ? Math.round((a / t) * 100) : null);
    const color = (p) => (p === null ? '#8F8F8F' : p >= 100 ? '#16A34A' : p >= 60 ? '#F59E0B' : '#DC2626');
    return (
      <>
        <style>{CSS}</style>
        <div className={`app ${theme}`}>
          <div className="sbw"><Sidebar active="stgt" /></div>
          <div className="main">
            <header className="hdr">
              <div className="bc"><span className="m">Transaction</span><span className="m">/</span><span className="m">Order</span><span className="m">/</span><span>Sales Targets</span></div>
              {admin ? <button className="btn" type="button" onClick={() => this.copyLast()}>Copy last month</button> : null}
              {admin ? <button className="btn pr" type="button" disabled={st.busy || !this.dirty()} onClick={() => this.save()}>{st.busy ? 'Saving…' : 'Save'}</button> : null}
            </header>
            <div className="st-bar">
              <button className="btn gh" type="button" aria-label="Month before" onClick={() => this.setMonth(prevMonth(st.month))}>‹</button>
              <input className="inp" type="month" aria-label="Month" value={st.month} onChange={(e) => this.setMonth(e.target.value)} />
              <button className="btn gh" type="button" aria-label="Next month" onClick={() => { const [y, m] = st.month.split('-').map(Number); this.setMonth(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7)); }}>›</button>
              <div style={{ flex: 1 }} />
              <span className="muted">Booked = approved saudas of the user's sales person's parties · Collected = receipts from those parties</span>
            </div>
            <div className="cards">
              <div className="cardx"><span className="muted">Target</span><b>{kg(tot.t)} kg</b></div>
              <div className="cardx"><span className="muted">Booked</span><b>{kg(tot.k)} kg</b><span className="muted">{tot.t > 0 ? pct(tot.k, tot.t) + '% of target' : inr(tot.v)}</span></div>
              <div className="cardx"><span className="muted">Collected</span><b>{inr(tot.c)}</b></div>
              <div className="cardx"><span className="muted">Visits · follow-ups</span><b>{tot.vi} · {tot.f}</b></div>
            </div>
            {st.msg ? <div className={'st-msg ' + (st.msg.ok ? 'ok' : 'err')}>{st.msg.text}</div> : null}
            <div className="tw" style={{ paddingTop: 14 }}>
              <table>
                <thead><tr><th>User</th><th>Sales person</th><th className="r">Target kg</th><th className="r">Booked kg</th><th>Achieved</th><th className="r">Booked ₹</th><th className="r">Collected ₹</th><th className="r">Visits</th><th className="r">Follow-ups</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const t = num(this.val(r, 'targetKg')); const p = pct(r.achievedKg, t || 0); const e = st.edits[r.userId] || {};
                    const taken = new Set(d.persons.filter((x) => x.userId && x.userId !== r.userId).map((x) => x.id));
                    return (
                      <Fragment key={r.userId}>
                        <tr className={st.open === r.userId ? 'st-open' : ''}>
                          <td style={{ cursor: 'pointer' }} onClick={() => this.toggle(r)}><div className="cell"><span className="lg">{String(r.name || '?').slice(0, 1).toUpperCase()}</span><span>{r.name}<span className="muted" style={{ fontSize: 12 }}> · {String(r.role || '').toLowerCase()}</span></span></div></td>
                          <td>{admin ? (
                            <select className={'st-sel' + ('personId' in e ? ' ch' : '')} aria-label={'Sales person of ' + r.name} value={this.val(r, 'personId')} onChange={(ev) => this.edit(r.userId, 'personId', ev.target.value)}>
                              <option value="">— not a sales person —</option>
                              {d.persons.map((x) => <option key={x.id} value={x.id} disabled={taken.has(x.id)}>{x.name}{taken.has(x.id) ? ' (linked)' : ''}</option>)}
                            </select>) : <span className="t2">{r.personName || '—'}</span>}</td>
                          <td className="r">{admin ? <input className={'st-num' + ('targetKg' in e ? ' ch' : '') + (isNaN(t) ? ' bad' : '')} inputMode="numeric" aria-label={'Target kg of ' + r.name} value={this.val(r, 'targetKg')} placeholder="0"
                            onChange={(ev) => this.edit(r.userId, 'targetKg', ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { const n = ev.currentTarget.closest('tr').nextElementSibling; const i = n && (n.querySelector('.st-num') || (n.nextElementSibling && n.nextElementSibling.querySelector('.st-num'))); if (i) i.focus(); } }} /> : kg(r.targetKg)}</td>
                          <td className="r">{r.personId ? kg(r.achievedKg) : <span className="muted">—</span>}</td>
                          <td>{r.personId && t > 0 ? <div className="st-pb" style={{ '--c': color(p) }}><i><b style={{ width: Math.min(100, p) + '%' }} /></i><span className="r" style={{ minWidth: 40 }}>{p}%</span></div> : <span className="muted">{r.personId ? 'No target' : 'Link a sales person'}</span>}</td>
                          <td className="r">{r.personId ? inr(r.achievedValue) : ''}</td>
                          <td className="r">{r.personId ? inr(r.collected) : ''}</td>
                          <td className="r">{r.visits || <span className="muted">0</span>}</td>
                          <td className="r">{r.followups || <span className="muted">0</span>}</td>
                        </tr>
                        {st.open === r.userId ? (
                          <tr className="st-open"><td colSpan={9}><div className="st-vis">
                            {!st.visits[r.userId] ? <span className="muted">Loading visits…</span> : !st.visits[r.userId].length ? <span className="muted">No visits logged in {monthLabel(st.month)}</span>
                              : st.visits[r.userId].map((v) => (
                                <div className="v" key={v.id}><span className="w">{at(v.at)}</span><span style={{ minWidth: 200 }}>{v.party}{v.city ? <span className="muted"> · {v.city}</span> : null}</span>
                                  <span className="tag">{WHAT[v.purpose] || v.purpose}</span><span className="t2" style={{ flex: 1 }}>{v.note}{v.nextDate ? ' · ' + (v.amount ? inr(v.amount) + ' promised' : 'pays') + ' by ' + v.nextDate.split('-').reverse().join('-') : ''}</span>
                                  {v.lat !== null ? <a className="muted" href={'https://maps.google.com/?q=' + v.lat + ',' + v.lng} target="_blank" rel="noreferrer">Map</a> : null}</div>))}
                          </div></td></tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
                {rows.length ? <tfoot><tr><td>Total</td><td /><td className="r">{kg(tot.t)}</td><td className="r">{kg(tot.k)}</td><td>{tot.t > 0 ? pct(tot.k, tot.t) + '%' : ''}</td><td className="r">{inr(tot.v)}</td><td className="r">{inr(tot.c)}</td><td className="r">{tot.vi}</td><td className="r">{tot.f}</td></tr></tfoot> : null}
              </table>
              {d && !rows.length ? <div className="muted" style={{ padding: 20 }}>No users in this company.</div> : null}
            </div>
          </div>
        </div>
      </>
    );
  }
}

export default function SalesTargetsScreen(props) {
  const theme = useTheme();
  return <SalesTargets {...props} theme={theme} />;
}
