/* eslint-disable */
// PendingAdjustment — converted 1:1 from the YarnFlow design (PendingAdjustment.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './PendingAdjustment.css?raw';

/* ----- screen logic (same as the design) ----- */
// old FrmPendingAdjustment ('Pending Bill Adjustment', Ftype OTHERBILL): Cost Center, Book (Bok_TraType 115), the number
// and date, Party, Type, Based On, the bills adjusted (Enter opens the old FrmPendingBillAdjustment, the party's pending
// bills of the Type), Remark and the Total Amount; Save (F2), Delete, Cancel; the toolbar |< < > >|, Show Record, Print.
const TYPES = [['SALRTN', 'Sale return'], ['PURRTN', 'Purchase return'], ['CRNT', 'Credit note'], ['DBNT', 'Debit note'], ['GENSAL', 'General sale'], ['GENSALRTN', 'General sale return'], ['GENPUR', 'General purchase'], ['GENPURRTN', 'General purchase return']];
// the picker's columns in the old order (FrmPendingBillAdjustment): [key, caption, kind (c check, t text, d date, n amount, q qty, i int, e editable, u worked out)]
const PCOLS = [['chk', '', 'c'], ['billNo', 'Bill no', 't'], ['billDate', 'Date', 'd'], ['net', 'Net amt', 'n'], ['paid', 'Paid amt', 'n'], ['pending', 'Remain amt', 'n'], ['qty', 'Qty', 'q'], ['broker', 'Broker', 't'],
  ['intPer', 'Int (%)', 'e'], ['difference', 'Difference', 'u'], ['book', 'Book', 't'], ['taxable', 'Taxable amt', 'n'], ['sgst', 'SGST amt', 'n'], ['cgst', 'CGST amt', 'n'], ['igst', 'IGST amt', 'n'],
  ['amount', 'Adj amount', 'e'], ['addLess', 'Add/Less', 'e'], ['crDays', 'Cr. days', 'i'], ['diffDays', 'Diff. days', 'i'], ['perDay', 'Per day int', 'u'], ['basicInt', 'Basic int.', 'u'], ['gstPer', 'GST (%)', 'e'], ['withGst', 'With GST amt', 'u']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { lk: null, meta: null, f: this.blank(), rows: [], pick: [], openId: null, open: null, note: '', err: false, busy: false, dlg: {}, rl: { rows: [] }, pickMsg: '' }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  today() { const d = new Date(); const z = (x) => String(x).padStart(2, '0'); return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  n(v) { return Number(String(v ?? '').replace(/,/g, '')) || 0; }
  say(note, err) { this.setState({ note, err: !!err }); }
  /** old ClearData: the date today, Type, Based On and the bills cleared; Cost Center and Book stay */
  blank(k) { const x = k || {}; return { costCenterId: x.costCenterId || '', bookId: x.bookId || '', number: x.number || '', date: this.today(), partyId: '', type: x.type || 'DBNT', basedOn: '', remark: '' }; }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    this.keyH = (e) => this.onKey(e); window.addEventListener('keydown', this.keyH);
    try {
      const [lk, meta] = await Promise.all([api.lookups(), api.get('/pending-bill-adjustments/meta')]);
      const bookId = meta.books[0] ? String(meta.books[0].id) : '';
      const cc = (lk.costCenters || []).find((c) => c.isDefault) || (lk.costCenters || [])[0];
      this.setState({ lk, meta, f: { ...this.state.f, bookId, costCenterId: cc ? String(cc.id) : '' } });
      if (bookId) await this.pickBook(bookId);
      else this.say('No pending adjustment book. Add one under Masters › Books.', true);
    } catch (e) { this.say(api.message(e), true); }
  }
  componentWillUnmount() { if (this.keyH) window.removeEventListener('keydown', this.keyH); }
  /** old LookUpEditBook_EditValueChanged: ClearData and the next number of the book */
  async pickBook(bookId) {
    const api = this.api(); if (!api || !bookId) return;
    try {
      const nx = await api.get('/vouchers/pending-adjustments/next-number', { bookId });
      this.setState({ f: this.blank({ ...this.state.f, bookId, number: nx.number }), rows: [], openId: null, open: null, note: '', err: false });
    } catch (e) { this.say(api.message(e), true); }
  }
  /** Enter on Bill No (old TxtAdBillNo_KeyDown → FrmPendingBillAdjustment) */
  async openPick() {
    const api = this.api(); const f = this.state.f; if (!api) return;
    if (!f.partyId) return this.say('Please Select Party', true);
    if (!f.type) return this.say('Please Select Type', true);
    try {
      const r = await api.get('/pending-bill-adjustments/bills', { type: f.type, partyId: f.partyId, date: this.iso(f.date) || undefined, id: this.state.openId || undefined });
      // what is already chosen stays ticked with its amount; Int (%) 18 and GST (%) 12 as the old grid's defaults
      const mine = new Map(this.state.rows.map((x) => [x.billId, x.amount]));
      const pick = r.rows.map((x) => ({ ...x, chk: mine.has(x.billId), amount: mine.has(x.billId) ? mine.get(x.billId) : 0, intPer: 18, gstPer: 12, addLess: 0 }));
      if (!pick.length) return this.say('No pending bill of this Type for the party', true);
      this.setState({ pick, dlg: { pick: true }, pickMsg: '', note: '', err: false });
    } catch (e) { this.say(api.message(e), true); }
  }
  /** old RepositoryItemCheckEditSelectBill_CheckedChanged: a tick takes the Remain Amt */
  tick(i) { const pick = this.state.pick.slice(); const r = pick[i]; const on = !r.chk; pick[i] = { ...r, chk: on, amount: on ? r.pending : 0 }; this.setState({ pick }); }
  edit(i, k, v) {
    const pick = this.state.pick.slice(); const r = pick[i]; let x = this.n(v);
    if (k === 'amount') { if (Math.abs(x) > Math.abs(r.pending) + 0.004) { this.setState({ pickMsg: 'Adj amount cannot be more than the Remain amt ' + r.pending }); x = r.pending; } pick[i] = { ...r, amount: x, chk: Math.abs(x) > 0.004 }; }
    else pick[i] = { ...r, [k]: x };
    this.setState({ pick });
  }
  /** the old grid's worked-out columns */
  work(r) { const per = r.chk ? r.amount * r.intPer * 0.01 / 365 : 0; const basic = r.chk ? per * r.diffDays : 0; const wg = r.chk ? (100 + r.gstPer) / 100 * basic : 0; return { perDay: per, basicInt: basic, withGst: wg, difference: wg - r.addLess }; }
  pickOk() {
    const rows = this.state.pick.filter((r) => r.chk && Math.abs(r.amount) > 0.004).map((r) => ({ billId: r.billId, billNo: r.billNo, billDate: r.billDate, net: r.net, paid: r.paid, pending: r.pending, amount: r.amount, book: r.book }));
    this.setState({ rows, dlg: {} });
  }
  async save() {
    const api = this.api(); if (!api) return; const st = this.state; const f = st.f;
    if (!f.bookId) return this.say('Please Select Book', true);
    if (!f.partyId) return this.say('Please Select Party', true);
    if (!f.type) return this.say('Please Select Type', true);
    if (!st.rows.length) return this.say('Please Select Bill For Adjustment', true);
    if (st.open && !st.open.sameYear) return this.say('You can not edit Voucher No. Because It was saved into diff prev year.', true);
    this.setState({ busy: true });
    try {
      const body = { bookId: f.bookId, costCenterId: f.costCenterId || null, date: this.iso(f.date), partyId: f.partyId, type: f.type, basedOn: f.basedOn, remark: f.remark, rows: st.rows.map((r) => ({ billId: r.billId, amount: r.amount })) };
      const out = st.openId ? await api.put('/pending-bill-adjustments/' + st.openId, body) : await api.post('/pending-bill-adjustments', body);
      api.invalidate(); this.setState({ busy: false });
      await this.pickBook(f.bookId);
      this.say(out.message);
    } catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  /** old FillControl */
  async openRec(id) {
    const api = this.api(); if (!api || !id) return;
    try {
      const d = await api.get('/pending-bill-adjustments/' + id);
      const f = { costCenterId: d.costCenterId ? String(d.costCenterId) : this.state.f.costCenterId, bookId: String(d.bookId || this.state.f.bookId), number: d.number, date: this.dmy(d.date), partyId: d.partyId ? String(d.partyId) : '', type: d.type, basedOn: d.basedOn || '', remark: d.remark || '' };
      this.setState({ f, rows: d.rows.filter((r) => r.chk), openId: d.id, open: d, dlg: {}, note: d.sameYear ? '' : 'Saved in an earlier year: it can be seen but not changed here.', err: false });
    } catch (e) { this.say(api.message(e), true); }
  }
  async del() {
    const api = this.api(); const st = this.state; if (!api) return;
    if (!st.openId) return this.say('Please Select Voucher', true);
    if (!window.confirm('Are You Sure Want To Delete Voucher ?')) return;
    this.setState({ busy: true });
    try { const r = await api.del('/pending-bill-adjustments/' + st.openId); api.invalidate(); this.setState({ busy: false }); await this.pickBook(st.f.bookId); this.say(r.message); }
    catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  async nav(dir) {
    const api = this.api(); const f = this.state.f; if (!api || !f.bookId) return this.say('Please Select Book', true);
    try { const r = await api.get('/pending-bill-adjustments/nav', { bookId: f.bookId, id: this.state.openId || undefined, dir }); if (r.id) await this.openRec(r.id); else this.say(dir === 'next' || dir === 'last' ? 'This is the last voucher' : 'This is the first voucher'); }
    catch (e) { this.say(api.message(e), true); }
  }
  async records() {
    const api = this.api(); const st = this.state; if (!st.f.bookId) return this.say('Please Select Book', true);
    const rl = { ...st.rl, from: st.rl.from || '', to: st.rl.to || '' };
    this.setState({ dlg: { records: true }, rl });
    try { const rows = await api.get('/pending-bill-adjustments', { bookId: st.f.bookId, from: this.iso(rl.from) || undefined, to: this.iso(rl.to) || undefined }); this.setState({ rl: { ...this.state.rl, rows } }); }
    catch (e) { this.say(api.message(e), true); }
  }
  print() {
    const st = this.state; if (!st.openId) return this.say('Please Select Voucher', true);
    const o = st.open; const inr = (x) => (Number(x) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const party = this.partyName(); const tl = (TYPES.find((t) => t[0] === o.type) || [o.type, o.type])[1];
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rows = st.rows.map((r) => '<tr><td>' + esc(r.billNo) + '</td><td>' + this.dmy(r.billDate) + '</td><td class=r>' + inr(r.net) + '</td><td class=r>' + inr(r.amount) + '</td></tr>').join('');
    const html = '<!doctype html><meta charset=utf-8><title>' + esc(o.number) + '</title><style>body{font:13px Inter,Arial,sans-serif;margin:28px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px 8px;text-align:left}.r{text-align:right}h2{margin:0 0 4px}</style>'
      + '<h2>Pending bill adjustment</h2><div>No. <b>' + esc(o.number) + '</b> &nbsp; Date <b>' + this.dmy(o.date) + '</b></div><div>Party <b>' + esc(party) + '</b> &nbsp; Type <b>' + esc(tl) + '</b> &nbsp; Based on <b>' + esc(o.basedOn || '-') + '</b></div><div>Remark ' + esc(o.remark || '') + '</div><br>'
      + '<table><tr><th>Bill no</th><th>Date</th><th class=r>Net amt</th><th class=r>Adj amount</th></tr>' + rows + '<tr><th colspan=3>Total</th><th class=r>' + inr(o.amount) + '</th></tr></table><script>print()<\/script>';
    const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); }
  }
  partyName() { const lk = this.state.lk; const id = Number(this.state.f.partyId); const a = lk && id ? ((lk.parties || lk.ledgers || []).find((x) => Number(x.id) === id) || (lk.ledgers || []).find((x) => Number(x.id) === id)) : null; return a ? a.name : (this.state.open && this.state.open.partyName) || ''; }
  onKey(e) {
    if (!e) return;
    if (this.state.dlg.pick) { if (e.key === 'Escape') this.setState({ dlg: {} }); return; }
    if (this.state.dlg.records) { if (e.key === 'Escape') this.setState({ dlg: {} }); return; }
    if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's')) { e.preventDefault(); this.save(); }
  }
  lkx(lk) {
    const c = this._lkx; if (c && c.lk === lk) return c.v; const api = this.api();
    const v = { parties: (lk && (lk.parties || lk.customers)) || [], partyCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }] };
    this._lkx = { lk, v }; return v;
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const f = st.f; const api = this.api();
    const inr = (x) => { const v = Number(x) || 0; const s0 = Math.abs(v).toFixed(2); let [i, fr] = s0.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + '.' + fr; };
    const upd = (k) => (e) => this.setState({ f: { ...this.state.f, [k]: e && e.target ? e.target.value : e } });
    const meta = st.meta || { books: [], types: [], basedOn: [] };
    const ccs = (st.lk && st.lk.costCenters) || [];
    const total = st.rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    const pRows = st.pick.map((r, i) => {
      const w = this.work(r);
      return { rc: r.chk ? 'on' : '', cells: PCOLS.map(([k, l, t]) => {
        if (t === 'c') return { chk: true, v: !!r.chk, on: () => this.tick(i), c: '' };
        if (t === 'e') return { inp: true, l, v: String(r[k] ?? ''), on: (e) => this.edit(i, k, e.target.value), c: 'r' };
        const v = t === 'u' ? w[k] : r[k];
        return { txt: true, v: t === 'd' ? this.dmy(v) : t === 'n' || t === 'u' ? inr(v) : t === 'q' ? (Number(v) || 0).toFixed(3) : String(v ?? ''), c: ['n', 'u', 'q', 'i'].includes(t) ? 'r' : '' };
      }) };
    });
    const sumK = ['net', 'paid', 'pending', 'amount', 'basicInt', 'withGst', 'difference'];
    const pFoot = PCOLS.map(([k, , t]) => {
      if (k === 'billNo') return { v: st.pick.filter((r) => r.chk).length + ' of ' + st.pick.length, c: '' };
      if (!sumK.includes(k)) return { v: '', c: '' };
      const tot = st.pick.reduce((a, r) => a + (t === 'u' ? this.work(r)[k] : (k === 'amount' && !r.chk ? 0 : Number(r[k]) || 0)), 0);
      return { v: inr(tot), c: 'r' };
    });
    const o = st.open; const tl = (TYPES.find((t) => t[0] === f.type) || [f.type, f.type])[1];
    return {
      theme, bootCls: api && !st.lk && !st.err ? 'booting' : '',
      who: o ? (o.user ? '[ ' + o.user + ' ] ' : '') + 'Entry ' + o.number : '',
      f, busy: !!st.busy, noDel: !st.openId || !!st.busy,
      showCc: ccs.length > 0, ccOpts: ccs.map((c) => ({ v: String(c.id), t: c.name })), bookCls: ccs.length > 0 ? '' : 'c2',
      bookOpts: meta.books.map((b) => ({ v: String(b.id), t: b.name })),
      typeOpts: (meta.types.length ? meta.types : TYPES.map((t) => t[0])).map((v) => ({ v, t: (TYPES.find((t) => t[0] === v) || [v, v])[1] })),
      basedOpts: meta.basedOn,
      lkx: this.lkx(st.lk),
      billText: st.rows.length ? st.rows.map((r) => r.billNo).join(', ') : 'No bill chosen',
      total: inr(total),
      hasRows: st.rows.length > 0, selCount: st.rows.length + ' bill(s)',
      sel: st.rows.map((r) => ({ billNo: r.billNo, date: this.dmy(r.billDate), net: inr(r.net), paid: inr(r.paid), pending: inr(r.pending), amount: inr(r.amount), book: r.book || '' })),
      set: {
        costCenterId: upd('costCenterId'), bookId: (e) => this.pickBook(e.target.value), date: upd('date'), remark: upd('remark'), basedOn: upd('basedOn'),
        type: (e) => this.setState({ f: { ...this.state.f, type: e.target.value }, rows: [] }),
        party: (r) => this.setState({ f: { ...this.state.f, partyId: r ? String(r.id) : '' }, rows: [] })
      },
      act: {
        save: () => this.save(), del: () => this.del(), clear: () => this.pickBook(f.bookId), pick: () => this.openPick(),
        first: () => this.nav('first'), prev: () => this.nav('prev'), next: () => this.nav('next'), last: () => this.nav('last'),
        records: () => this.records(), print: () => this.print(),
        pickOk: () => this.pickOk(), pickClose: () => this.setState({ dlg: {} })
      },
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'tag t-red' : 'tag t-green',
      dlg: st.dlg, pickTitle: 'Pending bills · ' + tl + ' · ' + this.partyName(), pickMsg: st.pickMsg,
      pHeads: PCOLS.map((c) => ({ l: c[1], c: ['n', 'u', 'q', 'i', 'e'].includes(c[2]) ? 'r' : '' })), pRows, pFoot,
      rl: { from: st.rl.from || '', to: st.rl.to || '', setFrom: (v) => this.setState({ rl: { ...this.state.rl, from: v } }), setTo: (v) => this.setState({ rl: { ...this.state.rl, to: v } }), load: () => this.records(),
        rows: (st.rl.rows || []).map((x) => ({ number: x.number, date: this.dmy(x.date), party: x.party, type: x.type, basedOn: x.basedOn, amount: inr(x.amount), remark: x.remark, open: () => this.openRec(x.id) })),
        count: (st.rl.rows || []).length + ' voucher(s)', close: () => this.setState({ dlg: {} }) }
    };
  }
}

/* ----- view ----- */
class PendingAdjustmentView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="padj" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <span className="m">
                {"Journal & notes"}
              </span>
              <span className="m">
                /
              </span>
              <span>
                Pending bill adjustment
              </span>
            </div>
          </header>
          <div className="tb" role="toolbar" aria-label="Tools">
            <button className="btn sm" type="button" onClick={v.act?.first} title="First" aria-label="First">
              ⏮
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.prev} title="Previous" aria-label="Previous">
              ◀
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.next} title="Next" aria-label="Next">
              ▶
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.last} title="Last" aria-label="Last">
              ⏭
            </button>
            {' '}
            <span className="sep" />
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.records}>
              Show records
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.print}>
              Print
            </button>
            {' '}
            <span className="who">
              {v.who}
            </span>
          </div>
          <div className="card">
            {v.showCc ? (
              <>
                <div className="f">
                  <span>
                    Cost center
                  </span>
                  <select className="inp" aria-label="Cost center" value={v.f?.costCenterId} onChange={v.set?.costCenterId}>
                    <option value="" />
                    {(v.ccOpts || []).map((o, $index) => (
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
            <div className={`f ${v.bookCls ?? ""}`}>
              <span>
                Book
              </span>
              <select className="inp" aria-label="Book" value={v.f?.bookId} onChange={v.set?.bookId}>
                {(v.bookOpts || []).map((o, $index) => (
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
                Entry no
              </span>
              <input className="inp" type="text" aria-label="Entry no" value={v.f?.number} readOnly />
            </div>
            <div className="f">
              <span>
                Date
              </span>
              <DateField fid="pa-date" cls="inp" value={v.f?.date} onChange={v.set?.date} aria="Date" />
            </div>
            <div className="f c2">
              <span>
                Party
              </span>
              <Lookup fid="pa-party" cls="inp" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.set?.party} ph="Party" noun="party" />
            </div>
            <div className="f">
              <span>
                Type
              </span>
              <select className="inp" aria-label="Type" value={v.f?.type} onChange={v.set?.type}>
                {(v.typeOpts || []).map((o, $index) => (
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
                Based on
              </span>
              <select className="inp" aria-label="Based on" value={v.f?.basedOn} onChange={v.set?.basedOn}>
                <option value="" />
                {(v.basedOpts || []).map((o, $index) => (
                  <Fragment key={$index}>
                    <option value={o}>
                      {o}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            <div className="f c4">
              <span>
                Bills adjusted
              </span>
              <button className="inp pick" type="button" aria-label="Choose bills" onClick={v.act?.pick}>
                <span>
                  {v.billText}
                </span>
                <span className="muted">
                  Choose…
                </span>
              </button>
            </div>
            <div className="f c2">
              <span>
                Remark
              </span>
              <input className="inp" type="text" aria-label="Remark" value={v.f?.remark} onChange={v.set?.remark} />
            </div>
            <div className="f">
              <span>
                Total amount
              </span>
              <input className="inp r" type="text" aria-label="Total amount" value={v.total} readOnly />
            </div>
          </div>
          <div className="act">
            <button className="btn pr" type="button" onClick={v.act?.save} disabled={v.busy}>
              Save (F2)
            </button>
            {' '}
            <button className="btn no" type="button" onClick={v.act?.del} disabled={v.noDel}>
              Delete
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.act?.clear}>
              Cancel
            </button>
            {' '}
            <span className="sp" />
            {' '}
            <span className="hint">
              Enter on Bills adjusted, or Choose, lists the party's pending bills of the Type.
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
          {' '}
          {v.hasRows ? (
            <>
              <div className="ttl">
                Adjusted bills
              </div>
              <div className="eg">
                <table>
                  <thead>
                    <tr>
                      <th>
                        Bill no
                      </th>
                      <th>
                        Date
                      </th>
                      <th className="r">
                        Net amt
                      </th>
                      <th className="r">
                        Paid amt
                      </th>
                      <th className="r">
                        Remain amt
                      </th>
                      <th className="r">
                        Adj amount
                      </th>
                      <th>
                        Book
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v.sel || []).map((r, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td>
                            {r?.billNo}
                          </td>
                          <td>
                            {r?.date}
                          </td>
                          <td className="r">
                            {r?.net}
                          </td>
                          <td className="r">
                            {r?.paid}
                          </td>
                          <td className="r">
                            {r?.pending}
                          </td>
                          <td className="r">
                            {r?.amount}
                          </td>
                          <td>
                            {r?.book}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>
                        {v.selCount}
                      </td>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td className="r">
                        {v.total}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          ) : null}
        </div>
        {v.dlg?.pick ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Pending bills">
                <b>
                  {v.pickTitle}
                </b>
                <div className="lst">
                  <table>
                    <thead>
                      <tr>
                        {(v.pHeads || []).map((h, $index) => (
                          <Fragment key={$index}>
                            <th className={h?.c}>
                              {h?.l}
                            </th>
                          </Fragment>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(v.pRows || []).map((r, $index) => (
                        <Fragment key={$index}>
                          <tr className={r?.rc}>
                            {(r?.cells || []).map((c, $index) => (
                              <Fragment key={$index}>
                                <td className={c?.c}>
                                  {c?.chk ? (
                                    <>
                                      <input type="checkbox" aria-label="Select bill" checked={c?.v} onChange={c?.on} />
                                    </>
                                  ) : null}
                                  {c?.txt ? (
                                    <>
                                      {c?.v}
                                    </>
                                  ) : null}
                                  {c?.inp ? (
                                    <>
                                      <input className="ci" type="text" inputMode="decimal" aria-label={c?.l} value={c?.v} onChange={c?.on} />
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
                        {(v.pFoot || []).map((t, $index) => (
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
                <div className="act2">
                  <span className="muted" style={{"marginRight":"auto"}}>
                    {v.pickMsg}
                  </span>
                  <button className="btn" type="button" onClick={v.act?.pickClose}>
                    Close
                  </button>
                  <button className="btn pr" type="button" onClick={v.act?.pickOk}>
                    OK
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {' '}
        {v.dlg?.records ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Record list">
                <b>
                  Pending bill adjustments
                </b>
                <div style={{"display":"flex","gap":"10px","alignItems":"center"}}>
                  <span className="muted">
                    From
                  </span>
                  <DateField fid="r-from" cls="inp" value={v.rl?.from} onChange={v.rl?.setFrom} aria="From" />
                  <span className="muted">
                    To
                  </span>
                  <DateField fid="r-to" cls="inp" value={v.rl?.to} onChange={v.rl?.setTo} aria="To" />
                  <button className="btn sm" type="button" onClick={v.rl?.load}>
                    Show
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
                          Date
                        </th>
                        <th>
                          Party
                        </th>
                        <th>
                          Type
                        </th>
                        <th>
                          Based on
                        </th>
                        <th className="r">
                          Amount
                        </th>
                        <th>
                          Remark
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(v.rl?.rows || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <tr className="hov" onClick={x?.open}>
                            <td>
                              {x?.number}
                            </td>
                            <td>
                              {x?.date}
                            </td>
                            <td>
                              {x?.party}
                            </td>
                            <td>
                              {x?.type}
                            </td>
                            <td>
                              {x?.basedOn}
                            </td>
                            <td className="r">
                              {x?.amount}
                            </td>
                            <td>
                              {x?.remark}
                            </td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="act2">
                  <span className="muted" style={{"marginRight":"auto"}}>
                    {v.rl?.count}
                  </span>
                  <button className="btn" type="button" onClick={v.rl?.close}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="padj" />
        </div>
      </div>
      </>
    );
  }
}

export default function PendingAdjustment(props) {
  const theme = useTheme();
  return <PendingAdjustmentView {...props} theme={theme} />;
}
