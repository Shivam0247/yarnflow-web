/* eslint-disable */
// ShowRecord — converted 1:1 from the YarnFlow design (ShowRecord.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';

import CSS from './ShowRecord.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * The old Show Record list of an entry screen (FrmPendingPurOrder in its *_ShowList modes), for the book chosen on
 * the screen: a status filter (Pending · Clear · All · Hold · Cancel · Lock — Pending shows every pending order of the
 * book, the others a date range, the whole year at first), a search box, a filter box under every heading, sorting by
 * any column, the old totals (order count, quantities), Enter / double-click opens the order, Copy as new.
 *  rows   : [{ id, st: 'Pending'|'Clear'|'Hold'|'Cancel'|'Lock', date: 'yyyy-mm-dd', …fields }]  (one per order line)
 *  cols   : [{ k, l, w, a: 'r', f: 'qty'|'amt'|'date'|'int', st: 1 (status dot) }]
 *  tots   : keys summed in the footer;  countKey: key whose distinct values are counted (the old Ord_Id count)
 *  title, book, noun / nouns, min / max (the year), loading, err
 *  books  : [{ id, name }] the books of this kind; with more than one a Book switch shows (and "All books"),
 *           bookId the one listed ('' = all), onBook(id) asks the screen for that book's rows
 *  tabs   : [[key, label, colour]] status filters (default the order ones), tab: the one shown first,
 *           undated: the tab that lists everything regardless of the dates (default Pending)
 *  copyLabel: text of the copy button (none = no copy)
 *  onOpen(row), onCopy(row), onClose()
 */
const ROWH = 32, TOP = 66, VIEW = 30;
let F2 = null;
const TABS = [['Pending', 'Pending', '#3B82F6'], ['Clear', 'Clear', '#22C55E'], ['All', 'All', '#8F8F8F'], ['Hold', 'Hold', '#F97316'], ['Cancel', 'Cancel', '#EF4444'], ['Lock', 'Lock', '#A855F7']];
const SC = { Pending: '#3B82F6', Clear: '#22C55E', Hold: '#F97316', Cancel: '#EF4444', Lock: '#A855F7' };
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { tab: p.tab || (p.tabs && p.tabs[0] ? p.tabs[0][0] : 'Pending'), q: '', cf: {}, sort: null, from: p.min || '', to: p.max || '', hi: 0, top: 0 };
  }
  componentDidMount() { setTimeout(() => { const el = document.getElementById('sr-q'); if (el) el.focus(); }, 0); }
  rows() { return Array.isArray(this.props.rows) ? this.props.rows : []; }
  cols() { return Array.isArray(this.props.cols) ? this.props.cols : []; }
  fmt(v, f) {
    if (v == null || v === '') return '';
    // one formatter for all cells (toLocaleString builds a new one per call: seconds on 12,000 lines)
    const nf = F2 || (F2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    if (f === 'qty') return nf.format(Number(v) || 0);
    if (f === 'amt') { const n = Number(v); return n ? nf.format(n) : ''; }
    if (f === 'rate') { const n = Number(v); return n ? String(Math.round(n * 100) / 100) : ''; }
    if (f === 'int') { const n = Number(v); return n ? String(n) : ''; }
    if (f === 'date') return String(v).slice(0, 10).split('-').reverse().join('-');
    return String(v).replace(/\s+/g, ' ').trim();
  }
  /** display text of each cell, once per list */
  index() {
    const rows = this.rows(), cols = this.cols();
    if (this._ix && this._ix.rows === rows && this._ix.cols === cols) return this._ix;
    const txt = rows.map((r) => cols.map((c) => this.fmt(r[c.k], c.f)));
    const hay = txt.map((t) => t.join('\u0001').toLowerCase());
    const n = {}; for (const r of rows) n[r.st] = (n[r.st] || 0) + 1;
    this._ix = { rows, cols, txt, hay, n };
    return this._ix;
  }
  results() {
    const ix = this.index(); const st = this.state;
    const key = [st.tab, st.q, JSON.stringify(st.cf), st.sort ? st.sort.k + st.sort.d : '', st.from, st.to].join('|');
    if (this._res && this._res.ix === ix && this._res.key === key) return this._res.list;
    const dated = st.tab !== (this.props.undated === undefined ? 'Pending' : this.props.undated);
    const terms = String(st.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cf = Object.entries(st.cf).map(([k, v]) => [Number(k), String(v || '').trim().toLowerCase()]).filter(([, v]) => v);
    const list = [];
    for (let i = 0; i < ix.rows.length; i++) {
      const r = ix.rows[i];
      if (st.tab !== 'All' && r.st !== st.tab) continue;
      if (dated && ((st.from && r.date < st.from) || (st.to && r.date > st.to))) continue;
      const h = ix.hay[i]; let ok = true;
      for (const t of terms) if (h.indexOf(t) < 0) { ok = false; break; }
      if (!ok) continue;
      for (const [k, v] of cf) if (String(ix.txt[i][k] || '').toLowerCase().indexOf(v) < 0) { ok = false; break; }
      if (ok) list.push(i);
    }
    // old default: by order date, then order number, then line
    const s = st.sort;
    if (s) {
      const c = ix.cols[s.k]; const num = c && (c.a === 'r');
      list.sort((a, b) => {
        const x = ix.rows[a][c.k], y = ix.rows[b][c.k];
        const d = num ? (Number(x) || 0) - (Number(y) || 0) : String(x ?? '').localeCompare(String(y ?? ''), 'en', { numeric: true });
        return d * s.d || a - b;
      });
    }
    this._res = { ix, key, list };
    return list;
  }
  reveal(hi) {
    const el = document.getElementById('sr-list'); if (!el) return;
    const y = hi * ROWH, view = el.clientHeight - TOP - 36;
    let t = el.scrollTop;
    if (y < t) t = y; else if (y + ROWH > t + view) t = y + ROWH - view;
    if (t !== el.scrollTop) el.scrollTop = t;
    if (t !== this.state.top) this.setState({ top: t });
  }
  move(step) {
    const n = this.results().length; if (!n) return;
    const hi = Math.max(0, Math.min(n - 1, this.state.hi + step));
    this.setState({ hi }, () => this.reveal(hi));
  }
  sel() { const res = this.results(); const i = res[Math.min(this.state.hi, res.length - 1)]; return i === undefined ? null : this.index().rows[i]; }
  reset(patch) { this.setState({ ...patch, hi: 0, top: 0 }, () => { const el = document.getElementById('sr-list'); if (el) el.scrollTop = 0; }); }
  csv() {
    const ix = this.index(); const res = this.results(); const cols = ix.cols;
    const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [cols.map((c) => esc(c.l)).join(',')].concat(res.map((i) => cols.map((c) => esc(c.f === 'qty' || c.f === 'amt' || c.f === 'rate' ? ix.rows[i][c.k] ?? '' : ix.txt[i][cols.indexOf(c)])).join(',')));
    try {
      const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = String(this.props.title || 'records').replace(/[^\w]+/g, '-') + '-' + String(this.props.book || '').replace(/[^\w]+/g, '-') + '-' + this.state.tab + '.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {}
  }
  renderVals() {
    const p = this.props, st = this.state;
    const cols = this.cols(); const ix = this.index(); const res = this.results(); const n = res.length;
    const grid = 'grid-template-columns: ' + cols.map((c) => (c.w || 110) + 'px').join(' ');
    const start = Math.max(0, Math.floor(st.top / ROWH) - 5), end = Math.min(n, start + VIEW + 10);
    const hiRow = Math.min(st.hi, n - 1);
    const TC = new Map((Array.isArray(p.tabs) && p.tabs.length ? p.tabs : TABS).map((t) => [t[0], t[2]]));
    const vis = [];
    for (let j = start; j < end; j++) {
      const i = res[j]; const r = ix.rows[i];
      vis.push({
        cls: 'srr' + (j === hiRow ? ' on' : ''),
        pick: () => this.setState({ hi: j }),
        open: () => p.onOpen && p.onOpen(r),
        cells: cols.map((c, ci) => ({ c: (c.a === 'r' ? 'r' : '') + (c.st ? ' st' : ''), t: ix.txt[i][ci], s: c.st ? '--c:' + (TC.get(r.st) || SC[r.st] || '#8F8F8F') : '' }))
      });
    }
    // the old footer: count of orders, sums of the quantities
    const tk = new Set(p.tots || []);
    let hasTot = false; const tot = cols.map((c, ci) => {
      if (p.countKey && c.k === p.countKey) { const s = new Set(); for (const i of res) s.add(ix.rows[i][c.k]); hasTot = true; return { c: '', t: (ci === 0 ? 'Total · ' : '') + s.size.toLocaleString('en-IN') + ' ' + (s.size === 1 ? p.noun || 'order' : p.nouns || 'orders') }; }
      if (ci === 0) return { c: '', t: '' };
      if (!tk.has(c.k)) return { c: '', t: '' };
      let s = 0; for (const i of res) s += Number(ix.rows[i][c.k]) || 0; hasTot = true;
      return { c: 'r', t: this.fmt(s, 'qty') };
    });
    if (hasTot && !tot[0].t) tot[0] = { c: '', t: 'Total' };
    const hasF = !!(String(st.q || '').trim() || Object.values(st.cf).some((v) => String(v || '').trim()));
    const datesOff = st.tab === (p.undated === undefined ? 'Pending' : p.undated);
    return {
      title: p.title || 'Show record', book: p.book || '', nouns: p.nouns || 'orders',
      manyBooks: Array.isArray(p.books) && p.books.length > 1, oneBook: !(Array.isArray(p.books) && p.books.length > 1) && !!p.book,
      bookId: p.bookId == null ? '' : String(p.bookId),
      bookOpts: [{ v: '', l: 'All books' }].concat((p.books || []).map((b) => ({ v: String(b.id), l: b.name }))),
      pickBook: (e) => { this._res = null; this.reset({}); if (p.onBook) p.onBook(e.target.value); },
      tabs: (Array.isArray(p.tabs) && p.tabs.length ? p.tabs : TABS).map(([k, l, c]) => ({ l, n: (k === 'All' ? ix.rows.length : ix.n[k] || 0).toLocaleString('en-IN'), on: st.tab === k, cls: st.tab === k ? 'on' : '', c: '--c:' + c, pick: () => this.reset({ tab: k }) })),
      from: st.from, to: st.to, min: p.min || '', max: p.max || '', datesOff, dtsCls: datesOff ? 'dts off' : 'dts',
      setFrom: (e) => this.reset({ from: e.target.value }), setTo: (e) => this.reset({ to: e.target.value }),
      qph: 'Search ' + (p.noun || 'order') + ' no, party, item, lot…', q: st.q, setQ: (e) => this.reset({ q: e.target.value }),
      hasF, clearF: () => this.reset({ q: '', cf: {} }),
      grid,
      head: cols.map((c, ci) => { const fv = st.cf[ci] || ''; return { l: c.l, c: c.a === 'r' ? 'r' : '', arrow: st.sort && st.sort.k === ci ? (st.sort.d > 0 ? '↑' : '↓') : '',
        sort: () => this.reset({ sort: st.sort && st.sort.k === ci ? (st.sort.d > 0 ? { k: ci, d: -1 } : null) : { k: ci, d: 1 } }),
        fv, fc: fv.trim() ? 'has' : '', fa: 'Filter ' + c.l, fon: (e) => this.reset({ cf: { ...this.state.cf, [ci]: e.target.value } }) }; }),
      vis, padTop: 'height: ' + start * ROWH + 'px', padBot: 'height: ' + (n - end) * ROWH + 'px',
      loading: !!p.loading, empty: !p.loading && n === 0,
      emptyText: ix.rows.length ? 'No ' + (p.nouns || 'orders') + ' match. Change the status, dates or filters.' : 'No ' + (p.nouns || 'orders') + ' in this book yet.',
      hasTot: hasTot && n > 0, tot,
      count: n.toLocaleString('en-IN'), countOf: (p.rowNoun || 'lines') + (n !== ix.rows.length ? ' of ' + ix.rows.length.toLocaleString('en-IN') : ''),
      err: p.err || '', none: n === 0, noSel: n === 0,
      // a tab key may be shown with any colour; rows carry it in st
      exportCsv: () => this.csv(), copyLabel: p.onCopy ? p.copyLabel || 'Copy as new' : '',
      openSel: () => { const r = this.sel(); if (r && p.onOpen) p.onOpen(r); },
      copy: () => { const r = this.sel(); if (r && p.onCopy) p.onCopy(r); },
      close: () => p.onClose && p.onClose(),
      backdrop: (e) => { if (e.target === e.currentTarget && p.onClose) p.onClose(); },
      scroll: (e) => { const t = e.currentTarget.scrollTop; if (Math.abs(t - this.state.top) >= ROWH / 2) this.setState({ top: t }); },
      key: (e) => {
        const k = e.key;
        if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'PageDown' || k === 'PageUp') {
          if (e.target && e.target.type === 'date') return;
          e.preventDefault(); this.move(k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : k === 'PageDown' ? VIEW - 2 : -(VIEW - 2)); return;
        }
        if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); const r = this.sel(); if (r && p.onOpen) p.onOpen(r); return; }
        if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (p.onClose) p.onClose(); }
      }
    };
  }
}

/* ----- view ----- */
class ShowRecordView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className="srv" onMouseDown={v.backdrop}>
        <div className="srp" role="dialog" aria-modal="true" aria-label={v.title} onKeyDown={v.key}>
          <div className="srh">
            <h2>
              {v.title}
            </h2>
            {v.oneBook ? (
              <>
                <span className="bk" title="Book">
                  {v.book}
                </span>
              </>
            ) : null}
            {' '}
            {v.manyBooks ? (
              <>
                <label className="bks" title="Book — the list shows this book's records">
                  <span>
                    Book
                  </span>
                  <select id="sr-book" value={v.bookId} onChange={v.pickBook}>
                    {(v.bookOpts || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {' '}
            <span className="sp" />
            {' '}
            {v.copyLabel ? (
              <>
                <button className="srb" type="button" onClick={v.copy} disabled={v.noSel} title="Make a new one like the highlighted one">
                  {v.copyLabel}
                </button>
              </>
            ) : null}
            {' '}
            <button className="srb" type="button" onClick={v.exportCsv} disabled={v.none} title="Download the rows shown as a CSV file (opens in Excel)">
              Export
            </button>
            {' '}
            <button className="srb pr" type="button" onClick={v.openSel} disabled={v.noSel}>
              Open
            </button>
            {' '}
            <button className="srx" type="button" onClick={v.close} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="srt">
            <div className="seg" role="tablist" aria-label="Status">
              {(v.tabs || []).map((t, $index) => (
                <Fragment key={$index}>
                  <button className={t?.cls} type="button" role="tab" aria-selected={t?.on} onClick={t?.pick} style={sx(t?.c)}>
                    <span className="d" />
                    {t?.l}
                    <i>
                      {t?.n}
                    </i>
                  </button>
                </Fragment>
              ))}
            </div>
            <label className={v.dtsCls}>
              {"From "}
              <input id="sr-from" type="date" value={v.from} min={v.min} max={v.max} onChange={v.setFrom} disabled={v.datesOff} />
            </label>
            {' '}
            <label className={v.dtsCls}>
              {"To "}
              <input id="sr-to" type="date" value={v.to} min={v.min} max={v.max} onChange={v.setTo} disabled={v.datesOff} />
            </label>
            <div className="srq">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input id="sr-q" type="text" value={v.q} placeholder={v.qph} autoComplete="off" spellCheck="false" onChange={v.setQ} aria-label="Search" />
            </div>
            {v.hasF ? (
              <>
                <button className="srb" type="button" onClick={v.clearF}>
                  Clear filters
                </button>
              </>
            ) : null}
          </div>
          <div className="srl" id="sr-list" onScroll={v.scroll}>
            <div className="srgh" style={sx(v.grid)}>
              {(v.head || []).map((h, $index) => (
                <Fragment key={$index}>
                  <button className={h?.c} type="button" onClick={h?.sort} title={`${h?.l ?? ""} — click to sort`}>
                    {h?.l}
                    <b>
                      {h?.arrow}
                    </b>
                  </button>
                </Fragment>
              ))}
            </div>
            <div className="srgf" style={sx(v.grid)}>
              {(v.head || []).map((h, $index) => (
                <Fragment key={$index}>
                  <span>
                    <input className={h?.fc} type="text" value={h?.fv} placeholder="Filter" aria-label={h?.fa} autoComplete="off" spellCheck="false" onChange={h?.fon} />
                  </span>
                </Fragment>
              ))}
            </div>
            {v.loading ? (
              <>
                <div className="sre">
                  <span className="spin" />
                  {"Loading "}{v.nouns}…
                </div>
              </>
            ) : null}
            {' '}
            {v.empty ? (
              <>
                <div className="sre">
                  {v.emptyText}
                </div>
              </>
            ) : null}
            <div style={sx(v.padTop)} />
            {(v.vis || []).map((r, $index) => (
              <Fragment key={$index}>
                <div className={r?.cls} style={sx(v.grid)} onClick={r?.pick} onDoubleClick={r?.open}>
                  {(r?.cells || []).map((c, $index) => (
                    <Fragment key={$index}>
                      <span className={c?.c} title={c?.t} style={sx(c?.s)}>
                        {c?.t}
                      </span>
                    </Fragment>
                  ))}
                </div>
              </Fragment>
            ))}
            <div style={sx(v.padBot)} />
            {v.hasTot ? (
              <>
                <div className="srgt" style={sx(v.grid)}>
                  {(v.tot || []).map((t, $index) => (
                    <Fragment key={$index}>
                      <span className={t?.c}>
                        {t?.t}
                      </span>
                    </Fragment>
                  ))}
                </div>
              </>
            ) : null}
          </div>
          <div className="srf">
            <span>
              <b>
                {v.count}
              </b>
              {" "}{v.countOf}
            </span>
            <span>
              <kbd>
                ↑
              </kbd>
              {' '}
              <kbd>
                ↓
              </kbd>
              {" move"}
            </span>
            <span>
              <kbd>
                Enter
              </kbd>
              {" open"}
            </span>
            <span>
              <kbd>
                Esc
              </kbd>
              {" close"}
            </span>
            <span className="sp" />
            <span>
              {v.err}
            </span>
          </div>
        </div>
      </div>
      </>
    );
  }
}

export default function ShowRecord(props) {
  const theme = useTheme();
  return <ShowRecordView {...props} theme={theme} />;
}
