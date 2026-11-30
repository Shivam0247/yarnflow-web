/* eslint-disable */
// DateField — converted 1:1 from the YarnFlow design (DateField.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';

import CSS from './DateField.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * One date: type it (5 → 05-this month, 5-11, 051126, 05/11/2026 …) or pick it from the calendar.
 *  value: 'dd-mm-yyyy' (or what is being typed); onChange(text) on every change; the text is tidied to
 *  dd-mm-yyyy when the field is left or a day is picked. F4 / Alt+↓ opens the calendar; while it is open
 *  the arrow keys move the day, PgUp / PgDn the month, Enter picks, Esc closes.
 *  fid, cls, aria
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const z = (n) => String(n).padStart(2, '0');
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { open: false, cur: null, pos: null };
    this.onWin = () => { if (this.state.open) this.place(); };
    this.onDoc = (e) => { if (!this.state.open) return; const el = document.getElementById(this.props.fid); const w = el && el.parentElement; if (w && w.contains(e.target)) return; if (e.target.closest && e.target.closest('.dfp')) return; this.setState({ open: false }); };
  }
  componentDidUpdate(pp, ps) {
    if (this.state.open && !ps.open) { window.addEventListener('resize', this.onWin); window.addEventListener('scroll', this.onWin, true); document.addEventListener('mousedown', this.onDoc, true); }
    if (!this.state.open && ps.open) this.unlisten();
  }
  componentWillUnmount() { this.unlisten(); }
  unlisten() { window.removeEventListener('resize', this.onWin); window.removeEventListener('scroll', this.onWin, true); document.removeEventListener('mousedown', this.onDoc, true); }
  parse(v) { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(v || '').trim()); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getDate() === +m[1] ? d : null; }
  fmt(d) { return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); }
  norm(v) {
    const t = String(v || '').trim(); if (!t) return '';
    const now = new Date(); const a = t.split(/[^0-9]+/).filter(Boolean); let d, m, y;
    if (a.length === 1 && /^(\d{6}|\d{8})$/.test(a[0])) { d = +a[0].slice(0, 2); m = +a[0].slice(2, 4); y = +a[0].slice(4); }
    else if (a.length === 1 && /^\d{4}$/.test(a[0])) { d = +a[0].slice(0, 2); m = +a[0].slice(2, 4); y = now.getFullYear(); }
    else { d = +a[0]; m = a[1] ? +a[1] : now.getMonth() + 1; y = a[2] ? +a[2] : now.getFullYear(); }
    if (y < 100) y += 2000;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? this.fmt(dt) : t;
  }
  emit(v) { if (this.props.onChange) this.props.onChange(v); }
  place() {
    const el = document.getElementById(this.props.fid); if (!el) return;
    const r = el.getBoundingClientRect(); const W = window.innerWidth, H = window.innerHeight; const w = 280, h = 340;
    const left = Math.max(8, Math.min(r.left, W - w - 8));
    const top = H - r.bottom > h + 8 || r.top < h + 8 ? r.bottom + 4 : r.top - h - 4;
    this.setState({ pos: { left, top } });
  }
  openCal() { const d = this.parse(this.norm(this.props.value)) || new Date(); this.setState({ open: true, cur: new Date(d.getFullYear(), d.getMonth(), d.getDate()) }); setTimeout(() => this.place(), 0); }
  pick(d) { this.emit(this.fmt(d)); this.setState({ open: false }); const el = document.getElementById(this.props.fid); if (el) el.focus(); }
  move(days, months) { const c = this.state.cur || new Date(); const n = new Date(c.getFullYear(), c.getMonth() + (months || 0), c.getDate() + (days || 0)); this.setState({ cur: n }); }
  key(e) {
    const k = e.key;
    if (k === 'F4' || (e.altKey && k === 'ArrowDown')) { e.preventDefault(); this.state.open ? this.setState({ open: false }) : this.openCal(); return; }
    if (!this.state.open) return;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); this.setState({ open: false }); return; }
    if (k === 'Enter') { e.preventDefault(); this.pick(this.state.cur || new Date()); return; }
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [-7, 0], ArrowDown: [7, 0], PageUp: [0, -1], PageDown: [0, 1] }[k];
    if (mv) { e.preventDefault(); this.move(mv[0], mv[1]); }
  }
  renderVals() {
    const st = this.state; const v = this.props.value || '';
    const sel = this.parse(v); const cur = st.cur || sel || new Date();
    const y = cur.getFullYear(), m = cur.getMonth();
    const first = new Date(y, m, 1); const start = new Date(y, m, 1 - first.getDay());
    const t = new Date(); const tk = t.toDateString();
    const days = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const cls = ['dfd', d.getMonth() !== m ? 'out' : '', sel && d.toDateString() === sel.toDateString() ? 'sel' : '', d.toDateString() === cur.toDateString() ? 'cur' : '', d.toDateString() === tk ? 'today' : ''].filter(Boolean).join(' ');
      days.push({ n: d.getDate(), cls, aria: this.fmt(d), pick: () => this.pick(d) });
    }
    const shift = (mo) => () => this.setState({ cur: new Date(y, m + mo, Math.min(cur.getDate(), 28)) });
    return {
      fid: this.props.fid, cls: (this.props.cls || 'fi') + ' dfi', aria: this.props.aria || 'Date', shown: v,
      type: (e) => this.emit(e.target.value),
      blur: () => { const n = this.norm(this.props.value); if (n !== (this.props.value || '')) this.emit(n); },
      key: (e) => this.key(e),
      keep: (e) => e.preventDefault(),
      toggle: () => { if (st.open) this.setState({ open: false }); else { this.openCal(); const el = document.getElementById(this.props.fid); if (el) el.focus(); } },
      btnCls: st.open ? 'dfb on' : 'dfb', open: st.open,
      popStyle: st.pos ? 'left: ' + st.pos.left + 'px; top: ' + st.pos.top + 'px' : 'visibility: hidden',
      title: MONTHS[m] + ' ' + y, wds: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], days,
      prevM: shift(-1), nextM: shift(1), prevY: shift(-12), nextY: shift(12),
      pickToday: () => this.pick(new Date()), clear: () => { this.emit(''); this.setState({ open: false }); }
    };
  }
}

/* ----- view ----- */
class DateFieldView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <span className="dfw">
        <input id={v.fid} className={v.cls} type="text" inputMode="numeric" value={v.shown} placeholder="dd-mm-yyyy" aria-label={v.aria} autoComplete="off" onChange={v.type} onKeyDown={v.key} onBlur={v.blur} />
        {' '}
        <button className={v.btnCls} type="button" tabIndex="-1" aria-label="Open calendar" title="Calendar (F4)" onMouseDown={v.keep} onClick={v.toggle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </button>
        {' '}
        {v.open ? (
          <>
            <div className="dfp" style={sx(v.popStyle)} onMouseDown={v.keep} role="dialog" aria-label="Choose a date">
              <div className="dfh">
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
              <div className="dfg">
                {(v.wds || []).map((w, $index) => (
                  <Fragment key={$index}>
                    <span className="wd">
                      {w}
                    </span>
                  </Fragment>
                ))}
                {(v.days || []).map((d, $index) => (
                  <Fragment key={$index}>
                    <button className={d?.cls} type="button" tabIndex="-1" aria-label={d?.aria} onClick={d?.pick}>
                      <span>
                        {d?.n}
                      </span>
                    </button>
                  </Fragment>
                ))}
              </div>
              <div className="dff">
                <button type="button" tabIndex="-1" onClick={v.pickToday}>
                  Today
                </button>
                <button type="button" tabIndex="-1" onClick={v.clear}>
                  Clear
                </button>
                <span>
                  ← → ↑ ↓ · Enter
                </span>
              </div>
            </div>
          </>
        ) : null}
      </span>
      </>
    );
  }
}

export default function DateField(props) {
  const theme = useTheme();
  return <DateFieldView {...props} theme={theme} />;
}
