/* eslint-disable */
// DateRange — converted 1:1 from the YarnFlow design (DateRange.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';

import CSS from './DateRange.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * From – To date range with a calendar, used by every register and report.
 *  from, to : the dates, as dd-mm-yyyy (or yyyy-mm-dd with fmt="iso"); '' = open-ended
 *  min, max : yyyy-mm-dd limits (default: the selected financial year)
 *  onRange  : ({ from, to }) => void   both dates at once (preferred)
 *  onFrom / onTo : (event-like { target: { value } }) => void   for screens that take one date at a time
 *  cls      : input class (default 'inp');  fid: id of the From box
 * Type a date (01-04-2026, 1/4/26, 010426, or 1-4 for this financial year) and press Enter or leave the box,
 * or open the calendar (calendar button, Alt+↓ or F4): pick From, then To. In the calendar ← → ↑ ↓ move,
 * PgUp / PgDn change month, Enter picks, Esc closes. Quick choices set both dates.
 */
const MS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => (n < 10 ? '0' : '') + n;
const isoOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const dmyOf = (iso) => (iso ? iso.split('-').reverse().join('-') : '');
const addD = (iso, n) => { const d = dOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const addM = (iso, n) => { const d = dOf(iso); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return isoOf(d); };
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { open: null, view: null, cur: null, tf: null, tt: null, bad: null, pos: null };
    this.uid = 'dr' + Math.random().toString(36).slice(2, 8);
    this.onWin = (e) => { if (e && e.target && e.target.closest && e.target.closest('.drp')) return; if (this.state.open) this.place(this.state.open); };
  }
  componentDidUpdate(pp, ps) {
    if (this.state.open && !ps.open) { window.addEventListener('resize', this.onWin); window.addEventListener('scroll', this.onWin, true); }
    if (!this.state.open && ps.open) this.unlisten();
  }
  componentWillUnmount() { this.unlisten(); }
  unlisten() { window.removeEventListener('resize', this.onWin); window.removeEventListener('scroll', this.onWin, true); }
  iso() { return this.props.fmt === 'iso'; }
  // value in → yyyy-mm-dd
  toIso(v) { if (!v) return ''; v = String(v); if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); const m = v.match(/^(\d{2})-(\d{2})-(\d{4})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  out(iso) { return this.iso() ? iso : dmyOf(iso); }
  fy() {
    const api = typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null;
    const f = api && api.fy;
    const now = new Date(); const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { s: (f && f.startDate) || y + '-04-01', e: (f && f.endDate) || y + 1 + '-03-31' };
  }
  lim() { const f = this.fy(); return { min: this.props.min || (this.props.free ? '' : f.s), max: this.props.max || (this.props.free ? '' : f.e) }; }
  F() { return this.toIso(this.props.from); }
  T() { return this.toIso(this.props.to); }
  /** what was typed → yyyy-mm-dd, or null */
  parse(txt) {
    const s = String(txt || '').trim();
    if (!s) return '';
    const fy = this.fy(); const ys = Number(fy.s.slice(0, 4));
    let d, m, y;
    let mm = s.match(/^(\d{1,2})[-/.\s](\d{1,2})(?:[-/.\s](\d{2}|\d{4}))?$/);
    if (mm) { d = +mm[1]; m = +mm[2]; y = mm[3] ? +mm[3] : null; }
    else if ((mm = s.match(/^(\d{2})(\d{2})(\d{2}|\d{4})?$/))) { d = +mm[1]; m = +mm[2]; y = mm[3] ? +mm[3] : null; }
    else if ((mm = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { y = +mm[1]; m = +mm[2]; d = +mm[3]; }
    else return null;
    if (y === null) y = m >= 4 ? ys : ys + 1; // no year: inside the selected financial year
    else if (y < 100) y += 2000;
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return isoOf(dt);
  }
  emit(f, t) {
    const p = this.props; if (f && t && f > t) { if (this.state.open === 'to') f = t; else t = f; }
    const F = this.out(f), T = this.out(t);
    if (p.onRange) p.onRange({ from: F, to: T });
    else { if (f !== this.F() && p.onFrom) p.onFrom({ target: { value: F }, currentTarget: { value: F } }); if (t !== this.T() && p.onTo) p.onTo({ target: { value: T }, currentTarget: { value: T } }); }
  }
  place(which) {
    const el = document.getElementById(which === 'to' ? this.uid + 't' : this.idF()); if (!el) return;
    const r = el.getBoundingClientRect(); const W = 296, H = 400;
    const left = Math.max(12, Math.min(r.left, window.innerWidth - W - 12));
    const below = window.innerHeight - r.bottom - 12;
    const top = below >= H || below > r.top ? r.bottom + 6 : Math.max(8, r.top - 6 - H);
    this.setState({ pos: { left, top } });
  }
  idF() { return this.props.fid || this.uid + 'f'; }
  openCal(which) {
    const cur = (which === 'to' ? this.T() : this.F()) || (which === 'to' ? this.F() : '') || isoOf(new Date());
    this.place(which);
    this.setState({ open: which, view: cur.slice(0, 8) + '01', cur });
  }
  close() { if (this.state.open) this.setState({ open: null }); }
  pickDay(iso) {
    const which = this.state.open; let f = this.F(), t = this.T();
    if (which === 'from') {
      f = iso; if (t && t < f) t = f;
      this.emit(f, t);
      // then the To date, like the old software's range: the calendar stays open on it
      const el = document.getElementById(this.uid + 't'); if (el) el.focus();
      this.place('to'); this.setState({ open: 'to', cur: t || f, tf: null });
    } else {
      t = iso; if (f && f > t) f = t;
      this.emit(f, t); this.setState({ open: null, tt: null });
    }
  }
  commit(which) {
    const st = this.state; const txt = which === 'to' ? st.tt : st.tf;
    if (txt === null) return true;
    const v = this.parse(txt);
    if (v === null) { this.setState({ bad: which }); return false; }
    const f = which === 'from' ? v : this.F(), t = which === 'to' ? v : this.T();
    this.setState(which === 'to' ? { tt: null, bad: null } : { tf: null, bad: null });
    this.emit(f, t);
    return true;
  }
  key(e, which) {
    const k = e.key; const st = this.state;
    if ((k === 'ArrowDown' && e.altKey) || k === 'F4') { e.preventDefault(); if (st.open) this.close(); else this.openCal(which); return; }
    if (k === 'Escape') { if (st.open || st.tf !== null || st.tt !== null) { e.preventDefault(); e.stopPropagation(); this.setState({ open: null, tf: null, tt: null, bad: null }); } return; }
    if (st.open === which && (st.tf === null && st.tt === null)) {
      const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
      if (mv !== undefined) { e.preventDefault(); const cur = addD(st.cur, mv); this.setState({ cur, view: cur.slice(0, 8) + '01' }); return; }
      if (k === 'PageUp' || k === 'PageDown') { e.preventDefault(); const cur = addM(st.cur, k === 'PageUp' ? -1 : 1); this.setState({ cur, view: cur.slice(0, 8) + '01' }); return; }
      if (k === 'Enter') { e.preventDefault(); const L = this.lim(); if ((!L.min || st.cur >= L.min) && (!L.max || st.cur <= L.max)) this.pickDay(st.cur); return; }
    }
    if (k === 'Enter') { if (!this.commit(which)) e.preventDefault(); else this.close(); }
  }
  renderVals() {
    const st = this.state; const F = this.F(), T = this.T(); const L = this.lim();
    const today = isoOf(new Date()); const fy = this.fy();
    let days = [], title = '';
    if (st.open && st.view) {
      const v = dOf(st.view); title = MS[v.getMonth()] + ' ' + v.getFullYear();
      const start = new Date(v); start.setDate(1 - v.getDay()); // weeks start on Sunday
      for (let i = 0; i < 42; i++) {
        const d = new Date(start); d.setDate(start.getDate() + i); const iso = isoOf(d);
        const off = (L.min && iso < L.min) || (L.max && iso > L.max);
        const inR = F && T && iso >= F && iso <= T;
        days.push({ n: d.getDate(), off: !!off, aria: dmyOf(iso),
          cls: 'drd' + (d.getMonth() !== v.getMonth() ? ' out' : '') + (inR ? ' in' : '') + (iso === F ? ' s' : '') + (iso === T ? ' e' : '') + (iso === st.cur ? ' cur' : '') + (iso === today ? ' today' : ''),
          pick: () => this.pickDay(iso) });
      }
    }
    // quick choices (inside the financial year)
    const clamp = (a, b) => [L.min && a < L.min ? L.min : a, L.max && b > L.max ? L.max : b];
    const td = dOf(today); const mS = isoOf(new Date(td.getFullYear(), td.getMonth(), 1)), mE = isoOf(new Date(td.getFullYear(), td.getMonth() + 1, 0));
    const lmS = isoOf(new Date(td.getFullYear(), td.getMonth() - 1, 1)), lmE = isoOf(new Date(td.getFullYear(), td.getMonth(), 0));
    const q0 = Math.floor(td.getMonth() / 3) * 3; const qS = isoOf(new Date(td.getFullYear(), q0, 1)), qE = isoOf(new Date(td.getFullYear(), q0 + 3, 0));
    const P = [['Today', today, today], ['Yesterday', addD(today, -1), addD(today, -1)], ['This month', mS, mE], ['Last month', lmS, lmE], ['This quarter', qS, qE], ['Whole year', fy.s, fy.e]];
    const presets = P.map(([l, a, b]) => { const [x, y] = clamp(a, b); return { l, cls: x === F && y === T ? 'on' : '', go: () => { this.setState({ open: null, tf: null, tt: null, bad: null }); this.emit(x, y); } }; });
    const pos = st.pos || { left: 0, top: 0 };
    const cls = this.props.cls || 'inp';
    return {
      idF: this.idF(), idT: this.uid + 't', open: !!st.open,
      clsF: cls + ' dri' + (st.bad === 'from' ? ' bad' : ''), clsT: cls + ' dri' + (st.bad === 'to' ? ' bad' : ''),
      btnF: 'drb' + (st.open === 'from' ? ' on' : ''), btnT: 'drb' + (st.open === 'to' ? ' on' : ''),
      ariaF: this.props.ariaFrom || 'From date', ariaT: this.props.ariaTo || 'To date',
      shownF: st.tf !== null ? st.tf : dmyOf(F), shownT: st.tt !== null ? st.tt : dmyOf(T),
      popStyle: 'left: ' + pos.left + 'px; top: ' + pos.top + 'px',
      title, days, wds: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], presets,
      fromTxt: dmyOf(F) || '—', toTxt: dmyOf(T) || '—',
      hint: st.open === 'from' ? 'Pick the From date' : 'Pick the To date',
      typeF: (e) => this.setState({ tf: e.target.value, bad: null }), typeT: (e) => this.setState({ tt: e.target.value, bad: null }),
      keyF: (e) => this.key(e, 'from'), keyT: (e) => this.key(e, 'to'),
      focus: (e) => { try { e.target.select(); } catch (x) {} },
      blurF: () => { this.commit('from'); setTimeout(() => { const a = document.activeElement; if (!a || a.id !== this.uid + 't') this.close(); }, 0); },
      blurT: () => { this.commit('to'); setTimeout(() => { const a = document.activeElement; if (!a || a.id !== this.idF()) this.close(); }, 0); },
      toggleF: (e) => { e.preventDefault(); if (st.open === 'from') this.close(); else { const el = document.getElementById(this.idF()); if (el) el.focus(); this.openCal('from'); } },
      toggleT: (e) => { e.preventDefault(); if (st.open === 'to') this.close(); else { const el = document.getElementById(this.uid + 't'); if (el) el.focus(); this.openCal('to'); } },
      keep: (e) => e.preventDefault(),
      prevM: () => this.setState({ view: addM(st.view, -1) }), nextM: () => this.setState({ view: addM(st.view, 1) }),
      prevY: () => this.setState({ view: addM(st.view, -12) }), nextY: () => this.setState({ view: addM(st.view, 12) })
    };
  }
}

/* ----- view ----- */
class DateRangeView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <span className="drw">
        <span className="drf">
          <input id={v.idF} className={v.clsF} type="text" inputMode="numeric" value={v.shownF} placeholder="dd-mm-yyyy" aria-label={v.ariaF} autoComplete="off" onChange={v.typeF} onKeyDown={v.keyF} onFocus={v.focus} onBlur={v.blurF} />
          <button className={v.btnF} type="button" tabIndex="-1" aria-label="Open calendar" onMouseDown={v.toggleF}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
          </button>
        </span>
        {' '}
        <span className="muted">
          to
        </span>
        {' '}
        <span className="drf">
          <input id={v.idT} className={v.clsT} type="text" inputMode="numeric" value={v.shownT} placeholder="dd-mm-yyyy" aria-label={v.ariaT} autoComplete="off" onChange={v.typeT} onKeyDown={v.keyT} onFocus={v.focus} onBlur={v.blurT} />
          <button className={v.btnT} type="button" tabIndex="-1" aria-label="Open calendar" onMouseDown={v.toggleT}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
          </button>
        </span>
        {' '}
        {v.open ? (
          <>
            <div className="drp" style={sx(v.popStyle)} onMouseDown={v.keep} role="dialog" aria-label="Choose dates">
              <div className="drh">
                <button type="button" tabIndex="-1" aria-label="Previous year" onClick={v.prevY}>
                  «
                </button>
                <button type="button" tabIndex="-1" aria-label="Previous month" onClick={v.prevM}>
                  ‹
                </button>
                <b>
                  {v.title}
                </b>
                <button type="button" tabIndex="-1" aria-label="Next month" onClick={v.nextM}>
                  ›
                </button>
                <button type="button" tabIndex="-1" aria-label="Next year" onClick={v.nextY}>
                  »
                </button>
              </div>
              <div className="drt">
                <span>
                  {"From "}
                  <b>
                    {v.fromTxt}
                  </b>
                </span>
                <span>
                  {"To "}
                  <b>
                    {v.toTxt}
                  </b>
                </span>
              </div>
              <div className="drg">
                {(v.wds || []).map((w, $index) => (
                  <Fragment key={$index}>
                    <span className="wd">
                      {w}
                    </span>
                  </Fragment>
                ))}
                {(v.days || []).map((d, $index) => (
                  <Fragment key={$index}>
                    <button className={d?.cls} type="button" tabIndex="-1" disabled={d?.off} aria-label={d?.aria} onClick={d?.pick}>
                      <span>
                        {d?.n}
                      </span>
                    </button>
                  </Fragment>
                ))}
              </div>
              <div className="drq">
                {(v.presets || []).map((p, $index) => (
                  <Fragment key={$index}>
                    <button className={p?.cls} type="button" tabIndex="-1" onClick={p?.go}>
                      {p?.l}
                    </button>
                  </Fragment>
                ))}
              </div>
              <div className="drk">
                {v.hint}
              </div>
            </div>
          </>
        ) : null}
      </span>
      </>
    );
  }
}

export default function DateRange(props) {
  const theme = useTheme();
  return <DateRangeView {...props} theme={theme} />;
}
