/* eslint-disable */
// DailyRates — Master › Items Details › Daily Rate List: the day's selling rate per kg of each yarn (by grade, and by
// brand where it differs), with the floor below which a sauda waits for approval. A date's list is a draft until it is
// published; the Customer and Sales apps show the latest published list. Rates of a day can start from yesterday's
// list or from the latest booked sauda of each yarn / grade, so the office only types what moved.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './DailyRates.css?raw';

const todayIso = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const dmy = (d) => (d ? String(d).slice(8, 10) + '-' + String(d).slice(5, 7) + '-' + String(d).slice(0, 4) : '');
const hm = (t) => { if (!t) return ''; const d = new Date(t); if (isNaN(d.getTime())) return ''; return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase(); };
const num = (v) => { const s = String(v ?? '').replace(/[₹,\s]/g, ''); if (s === '') return null; const n = Number(s); return isNaN(n) ? NaN : n; };
const f2 = (n) => (n === null || n === undefined || n === '' ? '' : Number(n).toFixed(2));

class DailyRates extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { date: todayIso(), data: null, edits: {}, added: [], q: '', grp: '', only: false, busy: false, msg: null, pop: null,
      fill: { days: '30', overwrite: false }, pub: { till: '', notify: true, note: '' }, add: { item: '', grade: '', brandId: '' } };
  }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  componentDidMount() { this.load(); this._key = (e) => { if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') { e.preventDefault(); this.save(); } }; window.addEventListener('keydown', this._key); this._leave = (e) => { if (this.dirty()) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', this._leave); }
  componentWillUnmount() { window.removeEventListener('keydown', this._key); window.removeEventListener('beforeunload', this._leave); }
  dirty() { return Object.keys(this.state.edits).length > 0; }
  say(text, ok = true) { this.setState({ msg: { text, ok } }); }

  async load(date) {
    const api = this.api(); if (!api) return;
    const d = date || this.state.date;
    try { const data = await api.get('/daily-rates', { date: d }); this.setState({ data, date: d, edits: {}, added: [], only: data.rated > 0, pub: { till: data.validTill ? hm(data.validTill) && new Date(data.validTill).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '', notify: true, note: data.note || '', dhara: f2(data.dharaExtra ?? 1) } }); }
    catch (e) { this.say(api.message(e), false); }
  }
  setDate(d) {
    if (!d || d === this.state.date) return;
    if (this.dirty() && !window.confirm('You have rates not saved yet. Leave them and open ' + dmy(d) + '?')) return;
    this.setState({ msg: null }); this.load(d);
  }

  /** every row of the list: the server's, then rows added here (not yet saved) */
  rows() {
    const st = this.state; const d = st.data; if (!d) return [];
    return d.rows.concat(st.added);
  }
  val(r, k) { const e = this.state.edits[r.key]; return e && k in e ? e[k] : r[k] === null || r[k] === undefined ? '' : k === 'remark' ? r[k] : f2(r[k]); }
  edit(r, k, v) { const e = { ...(this.state.edits[r.key] || {}), [k]: v }; const orig = (x) => (r[x] === null || r[x] === undefined ? '' : x === 'remark' ? r[x] : f2(r[x]));
    const same = ['rate', 'minRate', 'remark'].every((x) => !(x in e) || String(e[x]).trim() === String(orig(x)).trim());
    const edits = { ...this.state.edits }; if (same && !r.isNew) delete edits[r.key]; else edits[r.key] = e; this.setState({ edits, msg: null }); }
  /** what a row would save, or the reason it cannot */
  check(r) {
    const rate = num(this.val(r, 'rate')), min = num(this.val(r, 'minRate'));
    if (Number.isNaN(rate) || (rate !== null && rate <= 0)) return { err: 'Rate must be a number above 0' };
    if (Number.isNaN(min) || (min !== null && min < 0)) return { err: 'Minimum rate must be a number' };
    if (rate !== null && min !== null && min > rate) return { err: 'Minimum rate is above the rate' };
    return { row: { itemId: r.itemId, brandId: r.brandId || null, grade: r.grade || null, rate, minRate: rate === null ? null : min, remark: String(this.val(r, 'remark') || '').trim() || null } };
  }
  async save(quiet) {
    const api = this.api(); const st = this.state; if (!api || st.busy) return false;
    const changed = this.rows().filter((r) => st.edits[r.key]);
    if (!changed.length) { if (!quiet) this.say('Nothing to save'); return true; }
    const out = []; for (const r of changed) { const c = this.check(r); if (c.err) { this.say(r.itemName + (r.grade ? ' ' + r.grade : '') + ': ' + c.err, false); return false; } if (c.row.rate === null && r.isNew) continue; out.push(c.row); }
    this.setState({ busy: true });
    try { const s = await api.put('/daily-rates', { date: st.date, rows: out, note: st.pub.note.trim() || null }); await this.load(); this.say('✓ Saved ' + s.saved + (s.saved === 1 ? ' rate' : ' rates') + (s.removed ? ' · removed ' + s.removed : '')); return true; }
    catch (e) { this.say(api.message(e), false); return false; }
    finally { this.setState({ busy: false }); }
  }
  async copy() {
    const api = this.api(); if (!api) return;
    if (this.dirty() && !(await this.save(true))) return;
    this.setState({ busy: true });
    try { const r = await api.post('/daily-rates/copy', { to: this.state.date }); await this.load(); this.say('✓ Copied ' + r.copied + ' rates from ' + dmy(r.from) + ' (rates already on ' + dmy(this.state.date) + ' kept)'); }
    catch (e) { this.say(api.message(e), false); } finally { this.setState({ busy: false }); }
  }
  async fill() {
    const api = this.api(); const st = this.state; if (!api) return;
    if (this.dirty() && !(await this.save(true))) return;
    this.setState({ busy: true });
    try { const r = await api.post('/daily-rates/from-orders', { date: st.date, days: Number(st.fill.days), overwrite: st.fill.overwrite }); await this.load(); this.setState({ pop: null });
      this.say(r.filled ? '✓ ' + r.filled + ' rates filled from the saudas of the last ' + r.days + ' days' + (st.fill.overwrite ? '' : ' (rates already typed kept)') : 'No booked saudas in the last ' + r.days + ' days to take rates from — try more days', !!r.filled); }
    catch (e) { this.say(api.message(e), false); } finally { this.setState({ busy: false }); }
  }
  async publish() {
    const api = this.api(); const st = this.state; if (!api) return;
    if (this.dirty() && !(await this.save(true))) return;
    this.setState({ busy: true });
    const dhara = num(st.pub.dhara);
    if (dhara === null || Number.isNaN(dhara) || dhara < 0 || dhara > 20) { this.say('Dhara difference: enter ₹ 0 to 20 a kg (usually 1.00)', false); return; }
    try { const r = await api.post('/daily-rates/publish', { date: st.date, note: st.pub.note.trim() || null, notify: st.pub.notify, validTill: st.pub.till || null, dharaExtra: Math.round(dhara * 100) / 100 }); await this.load(); this.setState({ pop: null });
      this.say('✓ Published ' + r.rates + ' rates for ' + dmy(st.date) + ' · Dhara +₹ ' + f2(r.dharaExtra) + ' · the apps show them now' + (r.validTill ? ' till ' + hm(r.validTill) : '') + (r.notified ? ' · ' + r.notified + ' customers told' : '')); }
    catch (e) { this.say(api.message(e), false); } finally { this.setState({ busy: false }); }
  }
  async unpublish() {
    const api = this.api(); if (!api) return;
    if (!window.confirm('Take the list of ' + dmy(this.state.date) + ' back to draft? The apps go back to the list published before it.')) return;
    try { await api.post('/daily-rates/unpublish', { date: this.state.date }); await this.load(); this.say('List of ' + dmy(this.state.date) + ' is a draft again'); }
    catch (e) { this.say(api.message(e), false); }
  }
  addRow() {
    const st = this.state; const d = st.data; if (!d) return;
    const it = d.items.find((i) => i.name.toLowerCase() === st.add.item.trim().toLowerCase());
    if (!it) { this.say('Choose a yarn from the list', false); return; }
    const grade = st.add.grade.trim().replace(/\s+/g, ' ').toUpperCase() || null; const brandId = st.add.brandId ? Number(st.add.brandId) : null;
    const key = it.id + '|' + (brandId || 0) + '|' + (grade || '');
    if (this.rows().some((r) => r.key === key)) { this.say(it.name + (grade ? ' ' + grade : '') + ' is already in the list', false); return; }
    const brandName = brandId ? (d.brands.find((b) => b.id === brandId) || {}).name || null : null;
    const r = { key, itemId: it.id, itemName: it.name, groupName: it.groupName, brandId, brandName, grade, rate: null, minRate: null, remark: null, prevRate: null, change: null, isNew: true };
    this.setState({ added: st.added.concat(r), pop: null, add: { item: '', grade: '', brandId: '' }, q: '', only: false, edits: { ...st.edits, [key]: {} } });
    setTimeout(() => { try { const el = document.querySelector('[data-key="' + key + '"]'); el.focus(); el.scrollIntoView({ block: 'center' }); } catch (e) {} }, 60);
  }
  next(e, i) { if (e.key !== 'Enter') return; e.preventDefault(); const all = Array.from(document.querySelectorAll('input[data-col="' + e.target.dataset.col + '"]')); const n = all[all.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; if (n) { n.focus(); n.select(); } }
  exportCsv() {
    const d = this.state.data; if (!d) return;
    const rows = [['Group', 'Yarn', 'Brand', 'Grade', 'Previous', 'Rate', 'Minimum rate', 'Change', 'Remark']].concat(this.rows().map((r) => [r.groupName, r.itemName, r.brandName, r.grade, f2(r.prevRate), this.val(r, 'rate'), this.val(r, 'minRate'), r.change ?? '', this.val(r, 'remark')]));
    const csv = rows.map((a) => a.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'Daily rates ' + dmy(d.date) + '.csv'; a.click(); } catch (e) {}
  }

  render() {
    const st = this.state; const d = st.data; const theme = this.props.theme ?? 'dark';
    const groups = d ? [...new Set(d.items.map((i) => i.groupName || 'Other'))].sort() : [];
    const q = st.q.trim().toLowerCase();
    const vis = this.rows().filter((r) => (!q || (r.itemName + ' ' + (r.grade || '') + ' ' + (r.brandName || '')).toLowerCase().includes(q)) && (!st.grp || (r.groupName || 'Other') === st.grp)
      && (!st.only || r.rate !== null || st.edits[r.key]));
    const rated = d ? d.rows.filter((r) => r.rate !== null).length : 0;
    const nEdit = Object.keys(st.edits).length;
    const ended = d && d.status === 'PUBLISHED' && d.validTill && new Date(d.validTill).getTime() < Date.now();
    const status = !d ? null : d.status === 'PUBLISHED' ? { t: (ended ? 'Ended ' + hm(d.validTill) : 'Published ' + hm(d.publishedAt)) + (d.publishedBy ? ' · ' + d.publishedBy : '') + (d.validTill && !ended ? ' · till ' + hm(d.validTill) : ''), c: ended ? '#F59E0B' : '#22C55E' }
      : d.status === 'DRAFT' ? { t: 'Draft · not in the apps yet', c: '#F59E0B' } : { t: 'No rates yet', c: '#8F8F8F' };
    let lastGroup = null;
    return (
      <>
        <style>{CSS}</style>
        <div className={`app ${theme}`}>
          <div className="sbw"><Sidebar active="drl" /></div>
          <div className="main">
            <header className="hdr">
              <div className="bc"><span className="m">Items Details</span><span className="m">/</span><span>Daily Rate List</span></div>
              <button className="btn" type="button" disabled={st.busy} onClick={() => this.copy()} title="Copy the list of the day before into this date">Copy previous day</button>
              <button className="btn" type="button" disabled={st.busy} onClick={() => this.setState({ pop: 'fill' })}>Fill from recent saudas</button>
              <button className="btn" type="button" onClick={() => this.setState({ pop: 'add' })}>Add yarn / grade</button>
              <button className="btn" type="button" disabled={st.busy || !nEdit} onClick={() => this.save()}>{st.busy ? 'Saving…' : 'Save' + (nEdit ? ' (' + nEdit + ')' : '')}</button>
              <button className="btn pr" type="button" disabled={st.busy || !d || (!rated && !nEdit)} onClick={() => this.setState({ pop: 'publish' })}>{d && d.status === 'PUBLISHED' ? 'Publish again' : 'Publish'}</button>
            </header>
            <div className="drl-bar">
              <input className="inp" type="date" aria-label="Date" value={st.date} onChange={(e) => this.setDate(e.target.value)} style={{ maxWidth: 160 }} />
              {status ? <span className="drl-st" style={{ '--c': status.c }}>{status.t}</span> : null}
              {d && d.status === 'PUBLISHED' ? <button className="btn gh sm" type="button" onClick={() => this.unpublish()}>Back to draft</button> : null}
              <div style={{ flex: 1 }} />
              {d ? <span className="drl-st" style={{ '--c': '#3B82F6' }} title="Rates here are VND (pay in 1 day). Dhara (15 days) is each rate plus this, set when publishing.">VND {d.terms?.vndDays ?? 1} day · Dhara {d.terms?.dharaDays ?? 15} days +₹ {f2(d.dharaExtra ?? 1)}</span> : null}
              <span className="muted">{d ? rated + ' rated' + (d.prevDate ? ' · compared with ' + dmy(d.prevDate) : '') : ''}</span>
            </div>
            {st.msg ? <div className={'drl-msg ' + (st.msg.ok ? 'ok' : 'err')} role="status">{st.msg.text}</div> : null}
            <div className="fbar">
              <input className="inp" type="text" placeholder="Search yarn, grade, brand" aria-label="Search" value={st.q} onChange={(e) => this.setState({ q: e.target.value })} style={{ maxWidth: 260 }} />
              <select className="inp" aria-label="Item group" value={st.grp} onChange={(e) => this.setState({ grp: e.target.value })}>
                <option value="">All groups</option>{groups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <label className="cell" style={{ gap: 6 }}><input className="cb" type="checkbox" checked={st.only} onChange={(e) => this.setState({ only: e.target.checked })} />Only rated</label>
              <div style={{ flex: 1 }} />
              <button className="btn" type="button" onClick={() => this.exportCsv()}>Excel</button>
            </div>
            <div className="tw">
              <table>
                <thead><tr><th>Yarn</th><th>Brand</th><th>Grade</th><th className="r">Previous</th><th className="r">VND ₹/kg</th><th className="r">Dhara ₹/kg</th><th className="r">Change</th><th className="r">Minimum ₹/kg</th><th>Remark</th><th>Updated</th></tr></thead>
                <tbody>
                  {vis.map((r) => {
                    const g = r.groupName || 'Other'; const head = g !== lastGroup; lastGroup = g;
                    const e = st.edits[r.key]; const rate = num(this.val(r, 'rate')); const c = this.check(r);
                    const ch = rate !== null && !Number.isNaN(rate) && r.prevRate !== null ? Math.round((rate - r.prevRate) * 100) / 100 : null;
                    return (
                      <Fragment key={r.key}>
                        {head ? <tr className="drl-grp"><td colSpan={10}>{g}</td></tr> : null}
                        <tr>
                          <td>{r.itemName}{r.isNew ? <span className="tag" style={{ marginLeft: 8 }}>new</span> : null}</td>
                          <td className="t2">{r.brandName || '—'}</td>
                          <td className="t2">{r.grade || 'All grades'}</td>
                          <td className="r t2">{r.prevRate !== null ? f2(r.prevRate) : '—'}</td>
                          <td className="r"><input className={'drl-num' + (e && 'rate' in e ? ' ch' : '') + (c.err ? ' bad' : '')} inputMode="decimal" data-col="rate" data-key={r.key} aria-label={'Rate of ' + r.itemName + (r.grade ? ' ' + r.grade : '')}
                            value={this.val(r, 'rate')} placeholder="—" onChange={(ev) => this.edit(r, 'rate', ev.target.value)} onKeyDown={(ev) => this.next(ev)} onFocus={(ev) => ev.target.select()} /></td>
                          <td className="r t2">{rate !== null && !Number.isNaN(rate) ? f2(rate + (d.dharaExtra ?? 1)) : '—'}</td>
                          <td className={'r ' + (ch > 0 ? 'up' : ch < 0 ? 'dn' : 'muted')}>{ch === null ? '' : ch === 0 ? '0.00' : (ch > 0 ? '▲ ' : '▼ ') + Math.abs(ch).toFixed(2)}</td>
                          <td className="r"><input className={'drl-num' + (e && 'minRate' in e ? ' ch' : '')} inputMode="decimal" data-col="min" aria-label={'Minimum rate of ' + r.itemName}
                            value={this.val(r, 'minRate')} placeholder="—" onChange={(ev) => this.edit(r, 'minRate', ev.target.value)} onKeyDown={(ev) => this.next(ev)} onFocus={(ev) => ev.target.select()} /></td>
                          <td><input className="drl-rm" data-col="rm" aria-label={'Remark of ' + r.itemName} value={this.val(r, 'remark')} onChange={(ev) => this.edit(r, 'remark', ev.target.value)} onKeyDown={(ev) => this.next(ev)} /></td>
                          <td className="muted" style={{ fontSize: 12 }}>{r.updatedBy ? r.updatedBy + ' · ' + hm(r.updatedAt) : ''}</td>
                        </tr>
                      </Fragment>
                    );
                  })}
                  {d && !vis.length ? <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', height: 80 }}>No yarns match. Clear the search, or add a yarn / grade.</td></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="foot"><span className="muted">{vis.length} of {this.rows().length} rows · Enter moves down · Ctrl+S saves · an empty rate is removed on save</span></div>
          </div>

        {st.pop === 'fill' ? (
          <div className="drl-pop" onClick={(e) => { if (e.target === e.currentTarget) this.setState({ pop: null }); }}>
            <div className="drl-card" role="dialog" aria-label="Fill from recent saudas">
              <h2>Fill from recent saudas</h2>
              <span className="muted">Each yarn and grade booked in the period gets the rate of its latest booked sauda (open, part delivered or completed — not one still waiting for approval). The minimum rate is kept from the day before.</span>
              <label>Saudas of the last
                <select className="inp" value={st.fill.days} onChange={(e) => this.setState({ fill: { ...st.fill, days: e.target.value } })}>
                  {['7', '15', '30', '60', '90'].map((x) => <option key={x} value={x}>{x} days</option>)}
                </select>
              </label>
              <label className="drl-chk"><input type="checkbox" className="cb" checked={st.fill.overwrite} onChange={(e) => this.setState({ fill: { ...st.fill, overwrite: e.target.checked } })} />Replace rates already on {dmy(st.date)}</label>
              <div className="ft"><button className="btn" type="button" onClick={() => this.setState({ pop: null })}>Cancel</button><button className="btn pr" type="button" disabled={st.busy} onClick={() => this.fill()}>{st.busy ? 'Filling…' : 'Fill rates'}</button></div>
            </div>
          </div>
        ) : null}

        {st.pop === 'publish' ? (
          <div className="drl-pop" onClick={(e) => { if (e.target === e.currentTarget) this.setState({ pop: null }); }}>
            <div className="drl-card" role="dialog" aria-label="Publish rates">
              <h2>Publish rates of {d ? dmy(d.date) : ''}</h2>
              <span className="muted">The Customer and Sales apps show this list from now on.{nEdit ? ' Unsaved changes are saved first.' : ''} A sauda the customer is about to send at an older rate is stopped and shown the new rate.</span>
              <label>Dhara difference (₹ a kg)
                <div className="row"><input className="inp" inputMode="decimal" aria-label="Dhara difference" value={st.pub.dhara} onChange={(e) => this.setState({ pub: { ...st.pub, dhara: e.target.value } })} style={{ maxWidth: 100 }} />
                  {['1.00', '1.50'].map((x) => <button key={x} className={'btn sm' + (st.pub.dhara === x ? ' pr' : '')} type="button" onClick={() => this.setState({ pub: { ...st.pub, dhara: x } })}>+₹ {x}</button>)}</div>
                <span className="muted" style={{ fontSize: 12 }}>The rates here are VND (pay in 1 day). Dhara (15 days) is each rate plus this.</span>
              </label>
              <label>Valid till (optional)
                <div className="row"><input className="inp" type="time" value={st.pub.till} onChange={(e) => this.setState({ pub: { ...st.pub, till: e.target.value } })} style={{ maxWidth: 140 }} />
                  {st.pub.till ? <button className="btn gh sm" type="button" onClick={() => this.setState({ pub: { ...st.pub, till: '' } })}>Clear</button> : <span className="muted">Until the next list</span>}</div>
                <span className="muted" style={{ fontSize: 12 }}>After this time the apps take no saudas until you publish the next list.</span>
              </label>
              <label>Note for customers (optional)
                <input className="inp" type="text" maxLength={500} value={st.pub.note} placeholder="e.g. Rates valid till 6 PM today" onChange={(e) => this.setState({ pub: { ...st.pub, note: e.target.value } })} />
              </label>
              <label className="drl-chk"><input type="checkbox" className="cb" checked={st.pub.notify} onChange={(e) => this.setState({ pub: { ...st.pub, notify: e.target.checked } })} />Tell customers with the app that today's rates are out</label>
              <div className="ft"><button className="btn" type="button" onClick={() => this.setState({ pop: null })}>Cancel</button><button className="btn pr" type="button" disabled={st.busy} onClick={() => this.publish()}>{st.busy ? 'Publishing…' : 'Publish'}</button></div>
            </div>
          </div>
        ) : null}

        {st.pop === 'add' && d ? (
          <div className="drl-pop" onClick={(e) => { if (e.target === e.currentTarget) this.setState({ pop: null }); }}>
            <div className="drl-card" role="dialog" aria-label="Add yarn or grade">
              <h2>Add yarn / grade</h2>
              <label>Yarn
                <input className="inp" list="drl-items" autoFocus value={st.add.item} placeholder="Type to search" onChange={(e) => this.setState({ add: { ...st.add, item: e.target.value } })} />
                <datalist id="drl-items">{d.items.map((i) => <option key={i.id} value={i.name}>{i.groupName || ''}</option>)}</datalist>
              </label>
              <div className="row">
                <label style={{ flex: 1 }}>Grade (empty = all grades)
                  <input className="inp" list="drl-grades" value={st.add.grade} onChange={(e) => this.setState({ add: { ...st.add, grade: e.target.value } })} />
                  <datalist id="drl-grades">{d.grades.map((g) => <option key={g} value={g} />)}</datalist>
                </label>
                <label style={{ flex: 1 }}>Brand (empty = any)
                  <select className="inp" value={st.add.brandId} onChange={(e) => this.setState({ add: { ...st.add, brandId: e.target.value } })}>
                    <option value="">Any brand</option>{d.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="ft"><button className="btn" type="button" onClick={() => this.setState({ pop: null })}>Cancel</button><button className="btn pr" type="button" onClick={() => this.addRow()}>Add row</button></div>
            </div>
          </div>
        ) : null}
        </div>
      </>
    );
  }
}

export default function DailyRatesScreen(props) {
  const theme = useTheme();
  return <DailyRates {...props} theme={theme} />;
}
