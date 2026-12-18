/* eslint-disable */
// BankReco — converted 1:1 from the YarnFlow design (BankReco.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateRange from '@/components/DateRange/DateRange';
import Sidebar from '@/components/Sidebar/Sidebar';



/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { f: { bankId: '', from: '', to: '', show: 'pending', cd: '' }, data: null, cd: {}, on: {}, note: '', err: false, busy: false, auto: { open: false, woc: false, oam: false, lines: null, res: null } }; }
  addDays(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  // old FrmBankReco: on unsaved changes switching the view asks "Want To Save ?"
  async guard() { if (!Object.keys(this.state.cd).length) return; let yes = false; try { yes = window.confirm('Want To Save ?'); } catch (e) {} if (yes) await this.save(true); }
  excelDate(v, X) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { const d = X.SSF.parse_date_code(v); return d ? d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0') : null; }
    const s = String(v).trim(); let m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/.exec(s);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    m = /^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{2,4})/.exec(s);
    if (m) { const mo = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase()) + 1; if (mo) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + String(mo).padStart(2, '0') + '-' + m[1].padStart(2, '0'); } }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? m[0] : null;
  }
  async readStatement(file) {
    const X = await import('@e965/xlsx'); const wb = X.read(await file.arrayBuffer(), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]]; const aoa = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    // find the header row: the first row naming a date and a withdrawal/debit or deposit/credit column
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    let h = -1, col = {};
    for (let i = 0; i < Math.min(aoa.length, 60); i++) {
      const r = aoa[i].map(norm); const find = (...ks) => r.findIndex((c) => ks.some((k) => c === k || c.startsWith(k)));
      const c = { date: find('txndate', 'transactiondate', 'trandate', 'date', 'valuedate'), chq: find('chequeno', 'chqno', 'chq', 'cheque', 'refno', 'chqrefno', 'instrument', 'reference'),
        desc: find('narration', 'description', 'particulars', 'remarks', 'details'), dr: find('withdrawal', 'debit', 'dr', 'withdrawalamt'), cr: find('deposit', 'credit', 'cr', 'depositamt'), amt: find('amount'), drcr: find('drcr', 'type', 'crdr') };
      if (c.date >= 0 && (c.dr >= 0 || c.cr >= 0 || c.amt >= 0)) { h = i; col = c; break; }
    }
    if (h < 0) throw new Error('Could not find the header row (Date and Withdrawal / Deposit columns) in ' + file.name);
    const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, '')); return isFinite(n) ? n : 0; };
    const lines = [];
    for (let i = h + 1; i < aoa.length; i++) {
      const r = aoa[i]; const date = this.excelDate(r[col.date], X); if (!date) continue;
      let dr = col.dr >= 0 ? num(r[col.dr]) : 0, cr = col.cr >= 0 ? num(r[col.cr]) : 0;
      if (col.dr < 0 && col.cr < 0 && col.amt >= 0) { const a = num(r[col.amt]); const t = String(col.drcr >= 0 ? r[col.drcr] : '').toUpperCase(); if (t.startsWith('D')) dr = Math.abs(a); else if (t.startsWith('C')) cr = Math.abs(a); else if (a < 0) dr = -a; else cr = a; }
      if (!dr && !cr) continue;
      lines.push({ date, chq: col.chq >= 0 ? String(r[col.chq] || '').trim().slice(0, 40) : '', desc: col.desc >= 0 ? String(r[col.desc] || '').trim().slice(0, 300) : '', dr: Math.abs(dr), cr: Math.abs(cr) });
    }
    return lines;
  }
  async autoMatch() {
    const api = this.api(); const st = this.state; const a = st.auto; if (!api) return;
    if (!a.lines || !a.lines.length) { this.setState({ note: 'Choose the bank statement Excel first', err: true }); return; }
    const dates = a.lines.map((l) => l.date).sort(); this.setState({ busy: true, note: 'Matching ' + a.lines.length + ' statement lines…', err: false });
    try { const res = await api.post('/bank-reco/auto-match', { bankId: Number(st.f.bankId), from: dates[0], to: dates[dates.length - 1], withoutCheque: a.woc, onlyAmount: a.oam, lines: a.lines });
      this.setState({ busy: false, note: '', auto: { ...this.state.auto, res } }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async exportExcel() {
    const st = this.state; if (!st.data) return; const X = await import('@e965/xlsx');
    const head = ['Date', 'Voucher No', 'Description', 'Bank Name', 'Cheque No', 'Clearing Date', 'Slip No', 'Type', 'Deposit', 'Withdrawal', 'Remark'];
    const body = st.data.rows.map((r) => [this.dmy(r.date), r.number, r.party || '', r.partyBank || '', r.chequeNo || '', st.cd[r.id] !== undefined ? st.cd[r.id] : (r.clearedDate || ''), r.slipNo || '', r.type, r.deposit || 0, r.withdrawal || 0, r.remark || '']);
    const ws = X.utils.aoa_to_sheet([head, ...body]); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'BankReco');
    X.writeFile(wb, 'BankReco_' + String(st.f.from).replace(/-/g, '') + '_' + String(st.f.to).replace(/-/g, '') + '.xlsx');
  }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  componentDidMount() {
    const auto = () => { try { if (window.localStorage.getItem('yf-reco-auto') === '1') { window.localStorage.removeItem('yf-reco-auto'); this.setState({ auto: { ...this.state.auto, open: true } }); } } catch (e) {} };
    this._auto = auto; auto(); try { window.addEventListener('yf-reco-auto', auto); } catch (e) {}
    this.init();
    this._key = (e) => { if (e.key === 'F2') { e.preventDefault(); this.save(); } if (e.key === 'F5') { e.preventDefault(); this.load(); } };
    try { window.addEventListener('keydown', this._key); } catch (e) {}
  }
  componentWillUnmount() { try { window.removeEventListener("keydown", this._key); window.removeEventListener("yf-reco-auto", this._auto); } catch (e) {} }
  async init() {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups(); const t = new Date(); const z = (n) => String(n).padStart(2, '0');
      const first = '01-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); const today = z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear();
      const banks = (lk.banks || []).filter((b) => b.kind === 'BANK' || !b.kind);
      // start with the bank the latest receipt went into
      let bid = banks[0] ? banks[0].id : null;
      try { const last = await api.get('/vouchers/receipts', { pageSize: 1 }); if (last.data && last.data[0]) { const d = await api.get('/vouchers/receipts/' + last.data[0].id); if (d.bankAccountId) bid = d.bankAccountId; } } catch (e) {}
      this.setState({ lk, f: { ...this.state.f, bankId: bid ? String(bid) : '', from: first, to: today } }, () => this.load());
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async load() {
    const api = this.api(); if (!api) return; const f = this.state.f;
    if (!f.bankId) return;
    this.setState({ busy: true, note: 'Loading…', err: false });
    try {
      const data = await api.get('/bank-reco', { bankId: f.bankId, from: this.iso(f.from), to: this.iso(f.to), show: f.show });
      this.setState({ data, cd: {}, on: {}, busy: false, note: '' });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async save(noReload) {
    const api = this.api(); const st = this.state; if (!api || !st.data) return;
    const entries = Object.keys(st.cd).map((id) => ({ id: Number(id), clearedDate: String(st.cd[id] || '').trim() || null }));
    if (!entries.length) { this.setState({ note: 'Please Select Clearing Date', err: true }); return; }
    const bad = entries.find((e) => e.clearedDate && !this.iso(e.clearedDate)); if (bad) { this.setState({ note: 'Clearing date must be dd-mm-yyyy', err: true }); return; }
    this.setState({ busy: true, note: 'Saving…' });
    try { const r = await api.put('/bank-reco', { entries }); this.setState({ cd: {} }); if (!noReload) await this.load(); this.setState({ busy: false, note: '✓ Save Sucess (' + r.updated + ' entries)', err: false }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const live = !!this.api() && !!st.lk; const lk = st.lk || {};
    const inr = (n, d) => { const v = Number(n) || 0; const s = Math.abs(v).toFixed(d); let [i, f] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + (f ? '.' + f : ''); };
    const set = {}; ['bankId', 'from', 'to', 'show', 'cd'].forEach((k) => { set[k] = (e) => { const v = e.target.value; const go = async () => { if (k === 'bankId' || k === 'show') await this.guard(); this.setState({ f: { ...this.state.f, [k]: v } }, () => { if (k === 'bankId' || k === 'show') this.load(); }); }; go(); }; });
    set.range = ({ from, to }) => this.setState({ f: { ...this.state.f, from, to } });
    const T = { RECEIPT: 'Receipt', PAYMENT: 'Payment', RECEIPT_RETURN: 'Rec. return', PAYMENT_RETURN: 'Pay. return', CONTRA: 'Contra', JOURNAL: 'Journal', DEBIT_NOTE: 'Debit note', CREDIT_NOTE: 'Credit note' };
    const src = live && st.data ? st.data.rows : [
      { id: 1, number: 'SRC14142/26-27', date: '2026-11-30', party: 'SAINATH ENTERPRISE(274)', partyBank: 'SURAT MERCANTILE COOP BANK', chequeNo: '000767', clearedDate: '', slipNo: '1898', type: 'RECEIPT', deposit: 159778, withdrawal: 0, remark: '' },
      { id: 2, number: 'SPC2340/26-27', date: '2026-11-23', party: 'CHINCO TEXTILE INDUSTRIES', partyBank: '', chequeNo: '2311261', clearedDate: '', slipNo: '772', type: 'PAYMENT', deposit: 0, withdrawal: 319816, remark: '' }];
    const rows = src.map((r) => { const cd = st.cd[r.id] !== undefined ? st.cd[r.id] : (r.clearedDate || ''); const on = !!st.on[r.id];
      return { dt: this.dmy(r.date), no: r.number, desc: r.party || r.remark || '—', pb: r.partyBank || '—', chq: r.chequeNo || '—', cd, slip: r.slipNo || '—', type: T[r.type] || r.type, dep: r.deposit ? inr(r.deposit, 2) : '', wd: r.withdrawal ? inr(r.withdrawal, 2) : '', rmk: r.remark || '', on,
        tog: () => { const c = { ...this.state.cd };
          if (!on) { const f11 = String(this.state.f.cd || '').trim(); const fi = this.iso(f11);
            const d = fi || this.addDays(String(r.date).slice(0, 10), 2);
            if (d < String(r.date).slice(0, 10)) { this.setState({ note: 'Date should be grater than recieve date.', err: true }); return; }
            if (!r.clearedDate || fi) c[r.id] = this.dmy(d);
          } else c[r.id] = '';
          this.setState({ on: { ...this.state.on, [r.id]: !on }, cd: c }); }, setCd: (e) => this.setState({ cd: { ...this.state.cd, [r.id]: e.target.value } }) }; });
    const ticked = src.filter((r) => st.on[r.id]);
    const b = live && st.data ? st.data.balance : { book: 2364512.4, unclearedDeposits: 159778, unclearedWithdrawals: 319816, bank: 2524550.4 };
    const tot = live && st.data ? st.data.totals : { deposit: 159778, withdrawal: 319816 };
    return {
      theme, f: st.f, set, banks: live ? (lk.banks || []).map((a) => ({ v: String(a.id), l: a.name })) : [{ v: '', l: 'THE SURAT PEOPLES CO OP BANK LTD.' }], rows, empty: rows.length === 0, emptyL: st.busy ? 'Loading…' : (st.f.show === 'cleared' ? 'No cleared entry in this period' : 'Every entry in this period is cleared'),
      allOn: rows.length > 0 && ticked.length === rows.length, togAll: () => { const on = {}; if (ticked.length !== rows.length) src.forEach((r) => { on[r.id] = true; }); this.setState({ on }); },
      applyCd: () => { const d = String(st.f.cd || '').trim(); if (d && !this.iso(d)) { this.setState({ note: 'Clearing date must be dd-mm-yyyy', err: true }); return; } const cd = { ...st.cd }; ticked.forEach((r) => { cd[r.id] = d; }); this.setState({ cd, note: ticked.length ? ticked.length + ' entries set — press Save (F2)' : 'Tick the entries first', err: !ticked.length }); },
      show: async () => { await this.guard(); this.load(); }, excel: () => this.exportExcel(), togAuto: () => this.setState({ auto: { ...st.auto, open: !st.auto.open } }),
      auto: (() => { const a = st.auto; const res = a.res; const C = { Matched: 'background: rgba(80,160,255,.12)', 'Already Reco': 'background: rgba(255,120,150,.14)', 'Not Found': '' };
        return { open: !!a.open, woc: !!a.woc, oam: !!a.oam, has: !!res, nMatched: res ? res.matched : 0,
          summary: res ? res.matched + ' matched · ' + res.already + ' already reco · ' + res.notFound + ' not found' : (a.lines ? a.lines.length + ' statement lines read' : ''),
          rows: res ? res.rows.map((m) => ({ row: m.row, dt: this.dmy(m.date), chq: m.chq || '', desc: m.desc || '', dr: m.dr ? inr(m.dr, 2) : '', cr: m.cr ? inr(m.cr, 2) : '', status: m.status, no: m.number || '', vdt: m.vDate ? this.dmy(m.vDate) : '', party: m.party || '', cd: m.status === 'Not Found' ? '' : m.clearedDate, bg: C[m.status] })) : [],
          togWoc: () => this.setState({ auto: { ...a, woc: !a.woc, res: null } }), togOam: () => this.setState({ auto: { ...a, oam: !a.oam, res: null } }),
          file: async (e) => { const fl = e.target.files && e.target.files[0]; if (!fl) return; try { const lines = await this.readStatement(fl); this.setState({ auto: { ...this.state.auto, lines, res: null }, note: lines.length + ' lines read from ' + fl.name, err: false }); } catch (er) { this.setState({ note: er.message || String(er), err: true }); } },
          match: () => this.autoMatch(),
          apply: () => { if (!res) return; const c = { ...this.state.cd }; let n = 0; res.rows.forEach((m) => { if (m.status === 'Matched') { c[m.voucherId] = m.clearedDate; n++; } }); this.setState({ cd: c, note: n + ' entries set from the statement — press Save (F2)', err: false }); } }; })(),
      save: () => this.save(), print: () => { try { window.print(); } catch (e) {} }, busy: !!st.busy, saveL: st.busy ? 'Saving…' : 'Save (F2)',
      count: rows.length + ' entries', slipTot: inr(ticked.reduce((a, r) => a + r.deposit - r.withdrawal, 0), 2), tot: { dep: inr(tot.deposit, 2), wd: inr(tot.withdrawal, 2) },
      toL: st.f.to || '—', bal: [{ c: 'kv', a: 'Bank Balance As Per Ledger As On ' + (st.f.to || ''), b: '₹ ' + inr(Math.abs(b.book), 2) + (b.book < 0 ? ' Cr' : ' Dr') }, { c: 'kv', a: 'Cheque Deposit But Not Cleared', b: '− ₹ ' + inr(b.unclearedDeposits, 2) }, { c: 'kv', a: 'Cheque Issued But Not Cleared', b: '+ ₹ ' + inr(b.unclearedWithdrawals, 2) }, { c: 'kv big', a: 'As Per Bank Statement Bank Balance As On ' + (st.f.to || ''), b: '₹ ' + inr(Math.abs(b.bank), 2) + (b.bank < 0 ? ' Cr' : ' Dr') }],
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted'
    };
  }
}

/* ----- view ----- */
class BankRecoView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <style>
        {"*{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased} .dark{--bg:#141414;--sb:#1B1B1B;--s1:#1E1E1E;--s2:#262626;--s3:#2E2E2E;--bd:#262626;--bd2:#383838;--t1:#EDEDED;--t2:#B5B5B5;--t3:#8F8F8F;--ib:#F5F5F5;--it:#171717;--pop:#1E1E1E;color-scheme:dark} .light{--bg:#F4F3F0;--sb:#ECEBE7;--s1:#EEEDE9;--s2:#E7E6E1;--s3:#DEDCD6;--bd:#E1DFD9;--bd2:#D2CFC8;--t1:#1C1B19;--t2:#4A4844;--t3:#625F59;--ib:#1C1B19;--it:#FFFFFF;--pop:#FAF9F7;color-scheme:light} .app{display:flex;height:100vh;overflow:hidden;background:var(--bg);color:var(--t1)} a{color:inherit;text-decoration:none} button,input,select,textarea{font:inherit;color:inherit} .sbw{flex:0 0 236px;height:100%;overflow-y:auto;background:var(--sb);border-right:1px solid var(--bd)} .main{flex:1 1 auto;min-width:0;height:100%;display:flex;flex-direction:column;overflow:hidden} .main>*{flex:none} .hdr{display:flex;align-items:center;gap:8px;min-height:56px;padding:10px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap} .bc{display:flex;align-items:center;gap:8px;font-size:17px;flex:1 1 auto;min-width:0;white-space:nowrap} .bc .m{color:var(--t3)} .bc a.m{cursor:pointer;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} .btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:0;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2);color:var(--t1)} .btn:hover{background:var(--s3)} .btn.pr{background:var(--ib);color:var(--it)} .btn.sm{height:30px;padding:0 10px;font-size:13px} .btn.gh{background:transparent}.btn.gh:hover{background:var(--s2)} .btn.no{background:rgba(239,68,68,.14);color:#F87171} .btn.ok{background:#16A34A;color:#fff} .inp{height:32px;border-radius:8px;border:1px solid transparent;background:var(--s2);padding:0 10px;font-size:14px;color:var(--t1);min-width:0} .inp::placeholder{color:var(--t3)} .muted{color:var(--t3)}.t2{color:var(--t2)} .tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:11.5px;font-weight:500;white-space:nowrap;background:var(--s2);color:var(--t2)} .t-green{background:rgba(34,197,94,.14);color:#4ADE80}.t-orange{background:rgba(249,115,22,.15);color:#FB923C}.t-red{background:rgba(239,68,68,.15);color:#F87171}.t-blue{background:rgba(59,130,246,.16);color:#60A5FA}.t-gray{background:var(--s2);color:var(--t2)}.t-purple{background:rgba(168,85,247,.16);color:#C084FC} .light .t-green{color:#15803D}.light .t-orange{color:#C2410C}.light .t-red{color:#B91C1C}.light .t-blue{color:#1D4ED8}.light .t-purple{color:#7E22CE} .tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--bd);overflow-x:auto;scrollbar-width:none} .tab{display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--t3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;white-space:nowrap} .tab:hover{color:var(--t1)} .tab.on{color:var(--t1);border-bottom-color:var(--t1)} .tab .n{font-size:12px;background:var(--s2);border-radius:6px;padding:0 6px;color:var(--t2);font-variant-numeric:tabular-nums} .dot{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.dot::before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--c,#8F8F8F)} .fbar{display:flex;align-items:center;gap:8px;padding:8px 20px;flex-wrap:wrap} .bulk{display:flex;align-items:center;gap:8px;padding:6px 20px;background:rgba(59,130,246,.10);border-top:1px solid rgba(59,130,246,.25);border-bottom:1px solid rgba(59,130,246,.25);flex-wrap:wrap;font-size:13.5px} .okbar{display:flex;align-items:center;gap:10px;margin:0 20px 8px;padding:8px 12px;border-radius:8px;background:rgba(34,197,94,.12);color:#4ADE80;font-size:13.5px} .light .okbar{color:#15803D} .okbar button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer} .reg{flex:1 1 auto!important;min-height:0;overflow:auto;margin:0 20px 12px;border:1px solid var(--bd);border-radius:10px} table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .reg>table.cft{min-height:100%} thead th{background:var(--s1);color:var(--t3);font-weight:400;text-align:left;padding:0 9px;white-space:nowrap;border-bottom:1px solid var(--bd)} td{padding:0 9px;border-bottom:1px solid var(--bd);white-space:nowrap} .r{text-align:right;font-variant-numeric:tabular-nums} .cbx{width:15px;height:15px;margin:0;accent-color:#3B82F6;vertical-align:middle;cursor:pointer} .reg tbody tr:nth-child(even)>td{background:rgba(255,255,255,.04)} .light .reg tbody tr:nth-child(even)>td{background:#EEEDE9} .reg tbody tr:hover>td{background:var(--s2)} .reg tbody tr.sel>td{background:rgba(59,130,246,.22)!important} .light .reg tbody tr.sel>td{background:#DBEAFE!important} .reg tbody tr.sel>td:first-child{box-shadow:inset 3px 0 0 #3B82F6} .cft tbody tr:not(.fillr):not(.more){cursor:pointer;user-select:none} .cft tbody tr.fillr>td{height:auto!important;padding:0!important;border:0!important;background:transparent!important} .cft tbody tr.more>td{height:40px!important;text-align:center;color:var(--t3);font-size:13px;background:transparent!important} .cft tfoot td{position:sticky;bottom:0;z-index:4;background:var(--s2);font-weight:600;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .cft td.lnk{color:var(--t1);font-weight:500;text-decoration:underline;text-decoration-color:var(--bd2);text-underline-offset:3px} .spin{display:inline-block;width:12px;height:12px;border:2px solid var(--bd2);border-top-color:#3B82F6;border-radius:50%;animation:sp .8s linear infinite;margin-right:8px;vertical-align:-2px} @keyframes sp{to{transform:rotate(360deg)}} .aiw{flex:none;height:100vh} @media (max-width:760px){.aiw{display:none}.sbw{display:none}} /* gen17: one table size across the app */ table{font-size:13.5px;line-height:18px} thead th{font-size:13px;padding-top:7px;padding-bottom:7px;height:34px} tbody tr>td{height:36px!important;padding-top:3px;padding-bottom:3px} tbody td .sub{font-size:11.5px;line-height:14px} tfoot td{height:38px} table .tag{height:20px;font-size:11.5px;padding:0 7px} table .btn.sm{height:26px;padding:0 9px;font-size:12.5px} table .cin,table .inp{height:28px;font-size:13.5px} .ent{flex:1 1 auto!important;min-height:0;display:flex;flex-direction:column;overflow:auto} .ent>*{flex:none} .sec{padding:10px 20px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:8px} .sh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sh h2{margin:0;font-size:15px;font-weight:600;white-space:nowrap} .props{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--bd);border-radius:12px;overflow:hidden} .pg{display:flex;flex-direction:column;padding:4px 0 6px;min-width:0} .pg+.pg{border-left:1px solid var(--bd)} .pgt{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--t3);padding:5px 14px 1px} .pr{display:grid;grid-template-columns:112px minmax(0,1fr) auto;align-items:center;gap:6px;padding:0 10px 0 14px;min-height:28px} .pr:hover{background:var(--s1)} .pr label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .pv{height:26px;border:1px solid transparent;border-radius:7px;background:transparent;padding:0 8px;font-size:13.5px;color:var(--t1);width:100%;min-width:0} .pv:hover{background:var(--s2)}.pv:focus{outline:0;border-color:#3B82F6;background:var(--bg)} .pv[readonly]{color:var(--t2)}.pv[readonly]:hover{background:transparent} .pv::placeholder{color:var(--t3)} select.pv{cursor:pointer} .pr .unit{font-size:12px;color:var(--t3);white-space:nowrap} .sec.items{flex:1 1 auto!important;min-height:250px} .tw{flex:1 1 auto;min-height:0;overflow:auto;border:1px solid var(--bd);border-radius:10px} .it thead th{position:sticky;top:0;z-index:2} .it tbody td{height:36px} .it tfoot td{position:sticky;bottom:0;background:var(--s2);font-weight:600;height:38px;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .it td.n{color:var(--t3);width:34px} .it td.nm{font-weight:500} .cin{height:28px;border:1px solid var(--bd2);border-radius:6px;background:transparent;padding:0 7px;font-size:13.5px;color:var(--t1);width:100%;min-width:64px} .cin:focus{outline:0;border-color:#3B82F6} .cin::placeholder{color:var(--t3)} .cols3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px} .box{border:1px solid var(--bd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0} .box h3{margin:0 0 3px;font-size:13px;font-weight:600} .kv{display:flex;justify-content:space-between;gap:12px;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums} .kv span:first-child{color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .kv span:last-child{white-space:nowrap} .kv.big{border-top:1px dashed var(--bd2);padding-top:6px;margin-top:3px}.kv.big span:first-child{color:var(--t1);font-weight:600}.kv.big span:last-child{font-size:18px;font-weight:600} .flg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px} .fl{display:flex;flex-direction:column;gap:1px;min-width:0} .fl label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .fl .inp{height:28px;font-size:13px;width:100%;padding:0 8px} .fl label{font-size:11.5px} .actbar{display:flex;align-items:center;gap:6px;padding:10px 20px;border-top:1px solid var(--bd);flex-wrap:wrap} .actbar .btn{height:32px} .actbar select.inp{width:110px;height:32px} @media (max-width:1180px){.props,.cols3{grid-template-columns:repeat(2,minmax(0,1fr))}.pg:nth-child(3){grid-column:1 / -1;border-left:0;border-top:1px solid var(--bd)}} /* gen19: breadcrumb parent is a clear link back */ .bc a.m{cursor:pointer;text-decoration:none;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px;transition:background .12s,color .12s} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} /* gen27: collapsible sidebar */ .sbw{transition:flex-basis .18s ease,width .18s ease} .sbw:has(.sbc){flex:0 0 64px!important;width:64px!important;max-width:64px!important;min-width:64px!important}"}
      </style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="breco" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                {"Bank & Cash"}
              </span>
              <span className="m">
                /
              </span>
              <span>
                Bank reconciliation
              </span>
            </div>
            <button className="btn" type="button" onClick={v.print}>
              Print
            </button>
            {' '}
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy}>
              {v.saveL}
            </button>
          </header>
          <div className="ent">
            <section className="sec">
              <div className="sh">
                <h2>
                  Bank entries
                </h2>
                <span className={v.noteCls} style={{"fontSize":"13px"}} role="status">
                  {v.note}
                </span>
              </div>
              <div style={{"display":"flex","gap":"10px","flexWrap":"wrap","alignItems":"end","marginBottom":"12px"}}>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","minWidth":"280px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Bank
                  </label>
                  <select className="inp" aria-label="Bank" value={v.f?.bankId} onChange={v.set?.bankId}>
                    {(v.banks || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Date range
                  </label>
                  <DateRange from={v.f?.from} to={v.f?.to} onRange={v.set?.range} />
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","width":"170px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Show
                  </label>
                  <select className="inp" aria-label="Show" value={v.f?.show} onChange={v.set?.show}>
                    <option value="pending">
                      UnCleared entry
                    </option>
                    <option value="cleared">
                      Cleared entry
                    </option>
                    <option value="all">
                      All entry
                    </option>
                    <option value="statement">
                      Reconciliation statement
                    </option>
                  </select>
                </div>
                <div style={{"display":"flex","flexDirection":"column","gap":"4px","width":"150px"}}>
                  <label className="muted" style={{"fontSize":"12.5px"}}>
                    Clearing date (F11)
                  </label>
                  <input className="inp" type="text" aria-label="Clearing date for ticked entries" value={v.f?.cd} onChange={v.set?.cd} placeholder="dd-mm-yyyy" />
                </div>
                <button className="btn" type="button" onClick={v.applyCd}>
                  Set on ticked
                </button>
                {' '}
                <button className="btn" type="button" onClick={v.show}>
                  Show (F5)
                </button>
                {' '}
                <button className="btn" type="button" onClick={v.excel}>
                  Excel
                </button>
                {' '}
                <button className="btn" type="button" onClick={v.togAuto}>
                  Auto reco from bank statement (Excel)
                </button>
              </div>
              {v.auto?.open ? (
                <>
                  <div className="box" style={{"marginBottom":"12px"}}>
                    <h3>
                      Bank statement auto reco
                    </h3>
                    <div className="muted" style={{"fontSize":"13px","marginBottom":"8px"}}>
                      Choose the bank statement Excel (columns Date, Cheque / Ref no., Withdrawal (Dr), Deposit (Cr), Narration). Each statement line is matched to this bank's entry of the same amount on the same side and the same cheque no.; the statement date becomes the clearing date. Nothing is saved until you press Save (F2).
                    </div>
                    <div style={{"display":"flex","gap":"14px","flexWrap":"wrap","alignItems":"center"}}>
                      <input type="file" accept=".xls,.xlsx,.csv" aria-label="Bank statement file" onChange={v.auto?.file} />
                      {' '}
                      <label style={{"fontSize":"13px"}}>
                        <input type="checkbox" checked={v.auto?.woc} onChange={v.auto?.togWoc} />
                        {" Without cheque no. reco match"}
                      </label>
                      {' '}
                      <label style={{"fontSize":"13px"}}>
                        <input type="checkbox" checked={v.auto?.oam} onChange={v.auto?.togOam} />
                        {" Only amount match"}
                      </label>
                      {' '}
                      <button className="btn" type="button" onClick={v.auto?.match}>
                        Match
                      </button>
                      {' '}
                      <button className="btn pr" type="button" onClick={v.auto?.apply}>
                        {"Apply "}{v.auto?.nMatched}{" matches"}
                      </button>
                      {' '}
                      <span className="muted" style={{"fontSize":"13px"}}>
                        {v.auto?.summary}
                      </span>
                    </div>
                    {v.auto?.has ? (
                      <>
                        <div className="tw" style={{"marginTop":"10px","maxHeight":"320px"}}>
                          <table className="it">
                            <thead>
                              <tr>
                                <th>
                                  #
                                </th>
                                <th>
                                  Stmt date
                                </th>
                                <th>
                                  Cheque / ref
                                </th>
                                <th>
                                  Narration
                                </th>
                                <th className="r">
                                  Withdrawal
                                </th>
                                <th className="r">
                                  Deposit
                                </th>
                                <th>
                                  Status
                                </th>
                                <th>
                                  Voucher no.
                                </th>
                                <th>
                                  Voucher date
                                </th>
                                <th>
                                  Party
                                </th>
                                <th>
                                  Clearing date
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {(v.auto?.rows || []).map((m, $index) => (
                                <Fragment key={$index}>
                                  <tr style={sx(m?.bg)}>
                                    <td>
                                      {m?.row}
                                    </td>
                                    <td className="t2">
                                      {m?.dt}
                                    </td>
                                    <td className="t2">
                                      {m?.chq}
                                    </td>
                                    <td>
                                      {m?.desc}
                                    </td>
                                    <td className="r">
                                      {m?.dr}
                                    </td>
                                    <td className="r">
                                      {m?.cr}
                                    </td>
                                    <td>
                                      {m?.status}
                                    </td>
                                    <td>
                                      {m?.no}
                                    </td>
                                    <td className="t2">
                                      {m?.vdt}
                                    </td>
                                    <td>
                                      {m?.party}
                                    </td>
                                    <td className="t2">
                                      {m?.cd}
                                    </td>
                                  </tr>
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : null}
                  </div>
                </>
              ) : null}
              <div className="tw">
                <table className="it">
                  <thead>
                    <tr>
                      <th>
                        <input type="checkbox" aria-label="Select all" checked={v.allOn} onChange={v.togAll} />
                      </th>
                      <th>
                        Date
                      </th>
                      <th>
                        Voucher no.
                      </th>
                      <th>
                        Description
                      </th>
                      <th>
                        Bank name
                      </th>
                      <th>
                        Cheque no.
                      </th>
                      <th>
                        Clearing date
                      </th>
                      <th>
                        Slip no.
                      </th>
                      <th>
                        Type
                      </th>
                      <th className="r">
                        Deposit
                      </th>
                      <th className="r">
                        Withdrawal
                      </th>
                      <th>
                        Remark
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v.rows || []).map((x, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td>
                            <input type="checkbox" aria-label="Select" checked={x?.on} onChange={x?.tog} />
                          </td>
                          <td className="t2">
                            {x?.dt}
                          </td>
                          <td>
                            {x?.no}
                          </td>
                          <td>
                            {x?.desc}
                          </td>
                          <td className="t2">
                            {x?.pb}
                          </td>
                          <td className="t2">
                            {x?.chq}
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Clearing date" value={x?.cd} onChange={x?.setCd} placeholder="dd-mm-yyyy" style={{"width":"104px"}} />
                          </td>
                          <td className="t2">
                            {x?.slip}
                          </td>
                          <td className="t2">
                            {x?.type}
                          </td>
                          <td className="r">
                            {x?.dep}
                          </td>
                          <td className="r">
                            {x?.wd}
                          </td>
                          <td className="t2">
                            {x?.rmk}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                    {v.empty ? (
                      <>
                        <tr>
                          <td colSpan="12" className="muted" style={{"textAlign":"center","padding":"18px"}}>
                            {v.emptyL}
                          </td>
                        </tr>
                      </>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      <td colSpan="8">
                        {v.count}{" · Slip total of ticked: ₹ "}{v.slipTot}
                      </td>
                      <td className="r">
                        {v.tot?.dep}
                      </td>
                      <td className="r">
                        {v.tot?.wd}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
            <section className="sec">
              <div className="cols3">
                <div className="box">
                  <h3>
                    {"Balance on "}{v.toL}
                  </h3>
                  {(v.bal || []).map((k, $index) => (
                    <Fragment key={$index}>
                      <div className={k?.c}>
                        <span>
                          {k?.a}
                        </span>
                        <span>
                          {k?.b}
                        </span>
                      </div>
                    </Fragment>
                  ))}
                </div>
                <div className="box">
                  <h3>
                    How it works
                  </h3>
                  <div className="muted" style={{"fontSize":"13px","lineHeight":"1.6"}}>
                    Tick the entries that appear in the bank statement, put the date the bank cleared them and press Save (F2). Balance as per bank = balance as per books − deposits not yet cleared + withdrawals not yet cleared, as on the To date. Nothing in the accounts changes.
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="pay" />
        </div>
      </div>
      </>
    );
  }
}

export default function BankReco(props) {
  const theme = useTheme();
  return <BankRecoView {...props} theme={theme} />;
}
