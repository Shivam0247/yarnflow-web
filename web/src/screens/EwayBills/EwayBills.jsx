/* eslint-disable */
// EwayBills — converted 1:1 from the YarnFlow design (EwayBills.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './EwayBills.css?raw';

/* ----- screen logic (same as the design) ----- */
// old FrmMultipleEwayBill ('Multiple Eway Bill Upload'), Type SAL: the toolbar (Help, Export Json, Auto Update From Excel,
// Type, Status, Select All, De-SelectAll, Find Pincode, Print, Close Eway Bill), the header of its saved layout
// (Layout/EinvoiceEwayBillForm) and its grid columns in their saved order
const STATES = [['01', 'Jammu & Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'],
  ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'],
  ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra & Nagar Haveli and Daman & Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'],
  ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman & Nicobar'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other Territory'], ['96', 'Other Country']];
const SUB_EINV = ['B2B', 'SEZWP', 'SEZWOP', 'EXPWP', 'EXPWOP', 'DEXP'];
const SUB_EWB = ['Supply', 'Import', 'Job Work', 'For Own Use', 'Job Work Returns', 'Others', 'SKD/CKD', 'Line Sales', 'Recipient Not Known', 'Exhibition Or Fairs'];
// [key, caption, kind (t text, i input, s state, tr transpoter, g godown, n number, c check, p print), width]
const COLS = [['chk', 'Select', 'c', 52], ['number', 'Bill No', 't'], ['date', 'Bill Date', 't'], ['bookName', 'Book', 't'], ['partyName', 'Party Name', 't'], ['partyMobile', 'Party Mobile No', 'i', 110],
  ['partyGstin', 'Party GST NO', 'i', 140], ['itemDetail', 'Item Detail', 't'], ['partyCity', 'Party City', 'i', 90], ['partyState', 'Party State', 's', 120], ['partyEmail', 'Party Email ID', 'i', 190],
  ['partyAddress', 'Party Address', 'i', 260], ['shipName', 'Ship To', 't'], ['shipAddress', 'Ship Add', 'i', 260], ['shipCity', 'Ship City', 'i', 90], ['shipState', 'Ship State', 's', 120],
  ['shipEmail', 'Ship Email', 'i', 190], ['transporterId', 'Transpoter', 'tr', 170], ['vehicleNo', 'Vehical No', 'i', 100], ['transporterGstin', 'Transpoter GST NO', 'i', 140],
  ['transporterAddress', 'Transpoter Add', 'i', 240], ['netAmount', 'Net Amount', 'n'], ['shipGstin', 'Ship GST NO', 'i', 140], ['weight', 'Weight', 'n'], ['godownId', 'Company Godown', 'g', 130],
  ['shipPin', 'Ship Pincode', 'i', 80], ['transporterPin', 'Transpoter PinCode', 'i', 80], ['shipKm', 'Ship KM', 'i', 60], ['ewbNo', 'EWAY BILL NO', 't'], ['irn', 'IRN NO', 't'], ['ackNo', 'ACK NO', 't'],
  ['ackDt', 'ACK DT', 't'], ['error', 'Error Message', 'e'], ['print', 'Print', 'p']];
const EDITABLE = COLS.filter((c) => ['i', 's', 'tr', 'g'].includes(c[2])).map((c) => c[0]).concat(['delAddress']);
class Component extends DCLogic {
  constructor(p) { super(p); const t = this.today(); this.state = { from: t, to: t, mode: 'EINVOICE', status: 'All', delAdd: false, rows: [], tick: {}, ed: {}, errs: {}, open: {}, note: '', err: false, busy: false, fromPin: '',
    p: { subType: 'B2B', transactionType: '1', transMode: '1', docType: 'INV', vehicleType: 'R', withEwb: true, viaTransporter: false, supply: 'O' }, files: null, dlg: {}, cd: { date: t, remark: '' }, us: {} }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  today() { const d = new Date(); const z = (x) => String(x).padStart(2, '0'); return z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear(); }
  iso(v) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(v || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  dmy(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  say(note, err) { this.setState({ note, err: !!err }); }
  componentDidMount() { const api = this.api(); if (!api) return; api.lookups().then((lk) => this.setState({ lk })).catch(() => {}); api.get('/eway-screen/settings').then((s) => this.setState({ fromPin: s.pincode, cfg: s })).catch(() => {}); }
  params() { const st = this.state; return { from: this.iso(st.from), to: this.iso(st.to), status: st.status, mode: st.mode, subType: st.mode === 'EINVOICE' ? st.p.subType : '', viaTransporter: st.p.viaTransporter ? 'true' : '' }; }
  /** old btnShowData (SimpleButton1_Click) */
  async show() {
    const api = this.api(); if (!api) return;
    const q = this.params(); if (!q.from || !q.to) return this.say('Please Enter Proper Date', true);
    this.setState({ busy: true });
    try { const r = await api.get('/eway-screen/list', q); this.setState({ rows: r.rows, fromPin: r.fromPin, tick: {}, ed: {}, errs: {}, busy: false, note: r.rows.length ? '' : 'No bill for these dates', err: false }); }
    catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  ticked() { const st = this.state; return st.rows.filter((r) => st.tick[r.id]); }
  val(r, k) { const e = this.state.ed[r.id]; return e && k in e ? e[k] : r[k]; }
  setCell(r, k, v) { const ed = { ...this.state.ed, [r.id]: { ...(this.state.ed[r.id] || {}), [k]: v } }; const tick = { ...this.state.tick, [r.id]: true }; this.setState({ ed, tick }); }
  /** old BtnUpdate_Click */
  async update() {
    const api = this.api(); const sel = this.ticked(); if (!sel.length) return this.say('Please Select Bill', true);
    const rows = sel.map((r) => { const o = { id: r.id, fromPin: r.fromPin || '' }; EDITABLE.forEach((k) => { if (k === 'delAddress') return; const v = this.val(r, k); if (k === 'transporterId') o[k] = v ? Number(v) : null; else if (k === 'godownId') o[k] = v ? String(v) : null; else if (k === 'shipKm') o[k] = Number(v) || 0; else o[k] = v === null || v === undefined ? '' : String(v); }); return o; });
    this.setState({ busy: true });
    try { const r = await api.post('/eway-screen/update-master', { rows }); this.setState({ busy: false }); await this.show(); this.say(r.message); }
    catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  body(kind) { const st = this.state; return { kind, ids: this.ticked().map((r) => r.id), ...st.p, transactionType: Number(st.p.transactionType), transMode: Number(st.p.transMode) }; }
  /** the Export Json menu: the JSON file to upload on the portal */
  async exportJson(kind) {
    const api = this.api(); this.setState({ open: {} }); if (!this.ticked().length) return this.say('Please Select Bill', true);
    try {
      const r = await api.post('/eway-screen/export-json', this.body(kind));
      const errs = {}; r.errors.forEach((x) => { errs[x.id] = x.error; }); this.setState({ errs });
      if (r.count) { const d = new Date(); const z = (x) => String(x).padStart(2, '0'); this.download(JSON.stringify(r.json, null, 1), { ewaybill: 'EwayBill', einvoice: 'Einvoice', 'einvoice-ewb': 'EinvoiceEwayBill' }[kind] + '_' + z(d.getDate()) + z(d.getMonth() + 1) + d.getFullYear() + '_' + z(d.getHours()) + z(d.getMinutes()) + '.json'); }
      this.say(r.count + ' bill(s) exported' + (r.errors.length ? ' · ' + r.errors.length + ' with errors — Please Check Error Message.' : ''), !!r.errors.length);
    } catch (e) { this.say(api.message(e), true); }
  }
  download(text, name) { try { const b = new Blob([text], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  /** the buttons: E-Invoice Json / E-Invoice Eway Bill Json / Upload Eway Bill — filed live (TaxPro) */
  async file(kind) {
    const api = this.api(); if (!this.ticked().length) return this.say('Please Select Bill', true);
    if (this.state.files && this.state.files.length && kind !== 'einvoice') {
      if (window.confirm('Want To Update Eway Bill(based on einvoice) No Into Database Based On Selected Excel Sheet?')) { await this.importFiles(this.state.files); return; }
    }
    this.setState({ busy: true });
    try {
      const res = await api.post('/eway-screen/file', this.body(kind));
      const errs = {}; res.filter((x) => !x.ok).forEach((x) => { errs[x.id] = x.error; });
      const ok = res.filter((x) => x.ok).length;
      this.setState({ busy: false }); await this.show(); this.setState({ errs });
      this.say(ok + ' bill(s) done' + (Object.keys(errs).length ? ' · ' + Object.keys(errs).length + ' not done — Please Check Error Message.' : ''), !!Object.keys(errs).length);
    } catch (e) { this.setState({ busy: false }); this.say(api.message(e), true); }
  }
  /** Auto Update From Excel / Manualy Update Eway Bill / Einvoice No In DB: the portal's Excel read here, the numbers
   *  written on the bills of that Doc No / Doc Date */
  async importFiles(files) {
    const api = this.api(); if (!files || !files.length) return;
    const XLSX = await import('@e965/xlsx');
    const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const KEYS = { docNo: ['docno', 'documentno', 'documentnumber', 'docnumber', 'invoiceno', 'invoicenumber', 'billno'], docDate: ['docdate', 'documentdate', 'invoicedate', 'billdate', 'docdt'],
      ewbNo: ['ewbno', 'ewaybillno', 'ewbnumber', 'ewaybillnumber', 'ewbnum'], ewbDate: ['ewbdate', 'ewaybilldate', 'ewbdt'], irn: ['irn', 'irnno', 'irnnumber'],
      ackNo: ['ackno', 'acknumber', 'acknowledgementno', 'acknowledgementnumber'], ackDate: ['ackdate', 'ackdt', 'acknowledgementdate'] };
    const cell = (v) => (v instanceof Date ? String(v.getDate()).padStart(2, '0') + '/' + String(v.getMonth() + 1).padStart(2, '0') + '/' + v.getFullYear() + ' ' + String(v.getHours()).padStart(2, '0') + ':' + String(v.getMinutes()).padStart(2, '0') : v === null || v === undefined ? '' : String(v).trim());
    const rows = [];
    for (const f of files) {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      for (const name of wb.SheetNames) {
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, raw: true });
        const hi = aoa.slice(0, 15).findIndex((r) => (r || []).some((h) => KEYS.docNo.includes(norm(h))));
        if (hi < 0) continue;
        const col = {}; (aoa[hi] || []).forEach((h, i) => { const k = Object.keys(KEYS).find((x) => KEYS[x].includes(norm(h))); if (k && col[k] === undefined) col[k] = i; });
        aoa.slice(hi + 1).forEach((r) => { if (!r) return; const o = {}; Object.keys(col).forEach((k) => { o[k] = cell(r[col[k]]); }); if (o.docNo) rows.push(o); });
      }
    }
    if (!rows.length) return this.say('No Doc.No / EWB No columns found in the sheet', true);
    try { const r = await api.post('/eway-screen/import-numbers', { rows }); await this.show(); this.say(r.message + ' (' + r.updated + ')' + (r.missing.length ? ' · not found: ' + r.missing.slice(0, 8).join(', ') + (r.missing.length > 8 ? ' …' : '') : ''), !r.updated); }
    catch (e) { this.say(api.message(e), true); }
  }
  pickXl() { this.setState({ open: {} }); const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.xls,.xlsx'; i.onchange = () => { if (window.confirm(this.state.mode === 'EINVOICE' ? 'Are You Sure Want To Update Einvoice No From Excel ?' : 'Are You Sure Want To Update Eway Bill No From Excel ?')) this.importFiles([...i.files]); }; i.click(); }
  async exportXl() {
    const XLSX = await import('@e965/xlsx'); const cols = COLS.filter((c) => !['c', 'e', 'p'].includes(c[2]));
    const L = this.L();
    const aoa = [cols.map((c) => c[1])].concat(this.state.rows.map((r) => cols.map((c) => { const v = this.val(r, c[0]); if (c[2] === 'tr') return (L.trAt.get(String(v)) || {}).name || ''; if (c[2] === 'g') return (L.gdAt.get(String(v)) || {}).name || ''; if (c[0] === 'date') return this.dmy(v); if (c[0] === 'ackDt') return this.dmy(r.ackDate); return v ?? ''; })));
    const ws = XLSX.utils.aoa_to_sheet(aoa); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Sheet1'); XLSX.writeFile(wb, 'Export_EinvoiceDetails.xlsx');
  }
  L() { const lk = this.state.lk || {}; if (this._lk === lk) return this._L; const tr = lk.transporters || []; const gd = lk.godownPersons || []; this._lk = lk;
    this._L = { tr, gd, trAt: new Map(tr.map((x) => [String(x.id), x])), gdAt: new Map(gd.map((x) => [String(x.id), x])) }; return this._L; }
  async closeOk() {
    const api = this.api(); const d = this.iso(this.state.cd.date); if (!d) return this.say('Please Enter Proper Date', true);
    try { const r = await api.post('/eway-screen/close', { ids: this.ticked().map((x) => x.id), date: d, remark: this.state.cd.remark }); this.setState({ dlg: {} }); await this.show(); this.say(r.closed + ' eway bill(s) closed'); }
    catch (e) { this.say(api.message(e), true); }
  }
  async userOk() {
    const api = this.api(); const u = this.state.us;
    try { const r = await api.put('/eway-screen/settings', { apiUser: u.user || '', apiPassword: u.pwd || undefined }); this.setState({ cfg: r, dlg: {}, us: {} }); this.say('Api user saved'); }
    catch (e) { this.say(api.message(e), true); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const sfx = theme === 'light' ? 'Light' : ''; const L = this.L();
    const inr = (x) => { const v = Number(x) || 0; const s0 = Math.abs(v).toFixed(2); let [i, fr] = s0.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + '.' + fr; };
    const isEinv = st.mode === 'EINVOICE';
    const cols = COLS.map((c) => (c[0] === 'shipAddress' && st.delAdd ? ['delAddress', 'Ship Delivery Address', 'i', 260] : c));
    const stOpts = [{ v: '', t: '' }].concat(STATES.map(([v, t]) => ({ v, t })));
    const trOpts = [{ v: '', t: '' }].concat(L.tr.map((x) => ({ v: String(x.id), t: x.name })));
    const gdOpts = [{ v: '', t: '' }].concat(L.gd.map((x) => ({ v: String(x.id), t: x.name })));
    const rows = st.rows.map((r) => {
      const on = !!st.tick[r.id]; const er = st.errs[r.id] || '';
      const cells = cols.map(([k, l, t, w]) => {
        const ws = w ? 'width: ' + w + 'px' : '';
        if (t === 'c') return { chk: true, v: on, on: () => this.setState({ tick: { ...this.state.tick, [r.id]: !on } }), c: '' };
        if (t === 'p') return { lnk: true, on: (e) => { e.preventDefault(); try { window.open('/print/sale-bills/' + r.id, '_blank'); } catch (x) {} }, c: '' };
        if (t === 'e') return { txt: true, v: er, c: 'err' };
        const v = this.val(r, k);
        const set = (e) => this.setCell(r, k, e.target.value);
        if (t === 's') return { sel: true, l, v: v ? String(v).padStart(2, '0') : '', opts: stOpts, on: set, w: ws };
        if (t === 'tr') return { sel: true, l, v: v ? String(v) : '', opts: trOpts.length > 1 ? trOpts : [{ v: v ? String(v) : '', t: r.transporterName || '' }], on: set, w: ws };
        if (t === 'g') return { sel: true, l, v: v ? String(v) : '', opts: gdOpts.length > 1 ? gdOpts : [{ v: v ? String(v) : '', t: r.godownName || '' }], on: set, w: ws };
        if (t === 'i') return { inp: true, l, v: v === null || v === undefined ? '' : String(v), on: set, w: ws };
        const shown = k === 'date' ? this.dmy(v) : k === 'ackDt' ? this.dmy(r.ackDate) : t === 'n' ? (k === 'weight' ? (Number(v) || 0).toFixed(3) : inr(v)) : v === null || v === undefined ? '' : String(v);
        return { txt: true, v: shown, c: t === 'n' ? 'r' : '' };
      });
      return { rc: r.cancelled ? 'cx' : er ? 'er' : on ? 'on' : '', cells };
    });
    const sel = this.ticked();
    const P = st.p; const setP = {}; Object.keys(P).forEach((k) => { setP[k] = (e) => this.setState({ p: { ...this.state.p, [k]: e.target.value } }); });
    const tog = (k) => (k === 'open' ? null : null);
    const menu = {}; ['help', 'exp', 'xl'].forEach((k) => { menu[k] = () => this.setState({ open: this.state.open[k] ? {} : { [k]: true } }); });
    const xlItems = (isEinv ? ['Update Einvoice No', 'Update Einvoice Base Eway Bill No', 'Update Einvoice No (Gov)', 'Update Einvoice Base Eway Bill No (Gov)'] : ['Update Eway Bill No', 'Update Eway Bill No (Gov)']).map((l) => ({ l, go: () => this.pickXl() }));
    const cfg = st.cfg || {};
    return {
      theme, billsHref: 'SaleBillList' + sfx + '.dc.html', open: st.open, menu, xlItems, mode: st.mode, status: st.status, isEinv, isEwb: !isEinv, showEinvEwb: isEinv && !!P.withEwb, busy: !!st.busy,
      setMode: (e) => { const m = e.target.value; this.setState({ mode: m, p: { ...this.state.p, subType: m === 'EINVOICE' ? 'B2B' : 'Supply' }, rows: [], tick: {} }); },
      setStatus: (e) => { this.setState({ status: e.target.value }); setTimeout(() => this.show(), 0); },
      from: st.from, to: st.to, setFrom: (v) => this.setState({ from: v }), setTo: (v) => this.setState({ to: v }),
      p: P, setP, subTypes: isEinv ? SUB_EINV : SUB_EWB, supIn: P.supply === 'I', supOut: P.supply !== 'I',
      setSupIn: () => this.setState({ p: { ...P, supply: 'I' } }), setSupOut: () => this.setState({ p: { ...P, supply: 'O' } }),
      togWithEwb: () => this.setState({ p: { ...P, withEwb: !P.withEwb } }), togVia: () => this.setState({ p: { ...P, viaTransporter: !P.viaTransporter } }),
      delAdd: st.delAdd, togDelAdd: () => this.setState({ delAdd: !st.delAdd }),
      pickFiles: (e) => this.setState({ files: e.target.files && e.target.files.length ? [...e.target.files] : null }),
      act: {
        show: () => this.show(), update: () => this.update(), fileEinv: () => this.file('einvoice'), fileEinvEwb: () => this.file('einvoice-ewb'), fileEwb: () => this.file('ewaybill'),
        expEwb: () => this.exportJson('ewaybill'), expEinv: () => this.exportJson('einvoice'), expEinvEwb: () => this.exportJson('einvoice-ewb'), exportXl: () => this.exportXl(),
        selAll: () => { const t = {}; st.rows.forEach((r) => { t[r.id] = true; }); this.setState({ tick: t }); }, deSel: () => this.setState({ tick: {} }),
        findPin: () => { try { window.open('https://einvoice1.gst.gov.in/Others/GetPinCodeDistance', '_blank'); } catch (e) {} },
        print: () => { if (!sel.length) return this.say('Please Select Entry', true); sel.slice(0, 20).forEach((r) => { try { window.open('/print/sale-bills/' + r.id, '_blank'); } catch (e) {} }); },
        closeEwb: () => { if (!sel.length) return this.say('Please Select Entry', true); this.setState({ dlg: { close: true }, cd: { date: this.today(), remark: '' } }); },
        clearFiles: () => { this.setState({ files: null }); try { document.querySelectorAll('input[type=file][aria-label="Eway bill / Einvoice no excel"]').forEach((i) => { i.value = ''; }); } catch (e) {} },
        helpEinv: () => { this.setState({ open: {} }); try { window.open('https://einvoice1.gst.gov.in', '_blank'); } catch (e) {} },
        helpEwb: () => { this.setState({ open: {} }); try { window.open('https://ewaybillgst.gov.in/login.aspx', '_blank'); } catch (e) {} },
        apiUser: () => this.setState({ open: {}, dlg: { user: true }, us: { user: cfg.apiUser || '', pwd: '' } })
      },
      heads: cols.map((c) => ({ l: c[1], c: c[2] === 'n' ? 'r' : '', w: '' })), rows,
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'tag t-red' : 'muted',
      fromPin: st.fromPin || '', rowN: String(st.rows.length), selN: String(sel.length), totAmt: inr(st.rows.reduce((a, r) => a + (Number(r.netAmount) || 0), 0)),
      dlg: st.dlg, cd: { date: st.cd.date, remark: st.cd.remark, setDate: (v) => this.setState({ cd: { ...this.state.cd, date: v } }), setRemark: (e) => this.setState({ cd: { ...this.state.cd, remark: e.target.value } }), ok: () => this.closeOk(), close: () => this.setState({ dlg: {} }) },
      us: { user: st.us.user || '', pwd: st.us.pwd || '', ph: cfg.hasPassword ? '(saved — type to change)' : '', info: 'GSTIN ' + (cfg.gstin || '—') + ' · TaxPro ' + (cfg.taxproReady ? 'set up on the server' + (cfg.sandbox ? ' (sandbox)' : '') : 'not set up on the server yet — Export Json works without it'),
        setUser: (e) => this.setState({ us: { ...this.state.us, user: e.target.value } }), setPwd: (e) => this.setState({ us: { ...this.state.us, pwd: e.target.value } }), ok: () => this.userOk(), close: () => this.setState({ dlg: {} }) }
    };
  }
}

/* ----- view ----- */
class EwayBillsView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="ewb" />
        </div>
        <div className="main" style={{"height":"100vh"}}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.billsHref}>
                Sale bills
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                Multiple Eway Bill Upload
              </span>
            </div>
          </header>
          <div className="tb" role="toolbar" aria-label="Tools">
            <div className="dd">
              <button className="btn sm" type="button" onClick={v.menu?.help}>
                Help ▾
              </button>
              {v.open?.help ? (
                <>
                  <div className="menu">
                    <button type="button" onClick={v.act?.helpEinv}>
                      How to Create Einvoice Api User?
                    </button>
                    <button type="button" onClick={v.act?.helpEwb}>
                      How to Create Eway Bill User?
                    </button>
                    <button type="button" onClick={v.act?.apiUser}>
                      Einvoice / Eway Bill Api User…
                    </button>
                  </div>
                </>
              ) : null}
            </div>
            <div className="dd">
              <button className="btn sm" type="button" onClick={v.menu?.exp}>
                Export Json ▾
              </button>
              {v.open?.exp ? (
                <>
                  <div className="menu">
                    <button type="button" onClick={v.act?.expEwb}>
                      Export Eway Bill Json
                    </button>
                    <button type="button" onClick={v.act?.expEinv}>
                      Export Einvoice Json
                    </button>
                    <button type="button" onClick={v.act?.expEinvEwb}>
                      Export Einvoice Base Eway Bill Json
                    </button>
                  </div>
                </>
              ) : null}
            </div>
            <div className="dd">
              <button className="btn sm" type="button" onClick={v.menu?.xl}>
                Auto Update From Excel ▾
              </button>
              {v.open?.xl ? (
                <>
                  <div className="menu">
                    {(v.xlItems || []).map((m, $index) => (
                      <Fragment key={$index}>
                        <button type="button" onClick={m?.go}>
                          {m?.l}
                        </button>
                      </Fragment>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <label>
              {"Type "}
              <select className="inp" aria-label="Type" value={v.mode} onChange={v.setMode}>
                <option value="EINVOICE">
                  EINVOICE
                </option>
                <option value="EWAYBILL">
                  EWAYBILL
                </option>
              </select>
            </label>
            {' '}
            <label>
              <select className="inp" aria-label="Status" value={v.status} onChange={v.setStatus}>
                <option value="Pending">
                  Pending
                </option>
                <option value="Clear">
                  Clear
                </option>
                <option value="All">
                  All
                </option>
              </select>
            </label>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.selAll}>
              Select All
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.deSel}>
              De-SelectAll
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.findPin}>
              Find Pincode
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.print}>
              Print
            </button>
            {' '}
            <button className="btn sm" type="button" onClick={v.act?.closeEwb}>
              Close Eway Bill
            </button>
          </div>
          <div className="lay">
            <div className="f">
              <span>
                From Date
              </span>
              <DateField fid="e-from" cls="inp" value={v.from} onChange={v.setFrom} aria="From Date" />
            </div>
            <div className="f">
              <span>
                To Date
              </span>
              <DateField fid="e-to" cls="inp" value={v.to} onChange={v.setTo} aria="To Date" />
            </div>
            <div className="f">
              <span>
                Sub Type
              </span>
              <select className="inp" aria-label="Sub Type" value={v.p?.subType} onChange={v.setP?.subType}>
                {(v.subTypes || []).map((o, $index) => (
                  <Fragment key={$index}>
                    <option value={o}>
                      {o}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            <div className="f">
              <span>
                Transaction
              </span>
              <select className="inp" aria-label="Transaction" value={v.p?.transactionType} onChange={v.setP?.transactionType}>
                <option value="1">
                  Regular
                </option>
                <option value="2">
                  Bill To - Ship To
                </option>
                <option value="3">
                  Bill From - Dispatch From
                </option>
                <option value="4">
                  Combination Of 2 And 3
                </option>
              </select>
            </div>
            <div className="f">
              <span>
                Tran Mode
              </span>
              <select className="inp" aria-label="Tran Mode" value={v.p?.transMode} onChange={v.setP?.transMode}>
                <option value="1">
                  Road
                </option>
                <option value="2">
                  Rail
                </option>
                <option value="3">
                  Air
                </option>
                <option value="4">
                  Ship
                </option>
              </select>
            </div>
            <div>
              {v.isEinv ? (
                <>
                  <button className="btn pr bt" type="button" onClick={v.act?.fileEinv} disabled={v.busy}>
                    E-Invoice Json
                  </button>
                </>
              ) : null}
            </div>
            <div>
              <button className="btn bt" type="button" onClick={v.act?.show} disabled={v.busy}>
                Show Data
              </button>
            </div>
            <div className="f">
              <span>
                Supply Type
              </span>
              <div className="rg">
                <label>
                  <input type="radio" name="sup" checked={v.supIn} onChange={v.setSupIn} />
                  {" Inward"}
                </label>
                <label>
                  <input type="radio" name="sup" checked={v.supOut} onChange={v.setSupOut} />
                  {" Outward"}
                </label>
              </div>
            </div>
            <div className="f">
              <span>
                Doc Type
              </span>
              <select className="inp" aria-label="Doc Type" value={v.p?.docType} onChange={v.setP?.docType}>
                <option value="INV">
                  Tax Invoice
                </option>
                <option value="BIL">
                  Bill Of Supply
                </option>
                <option value="BOE">
                  Bill Of Entry
                </option>
                <option value="CHL">
                  Delivery Challan
                </option>
                <option value="CNT">
                  Credit Note
                </option>
                <option value="OTH">
                  Others
                </option>
              </select>
            </div>
            <div className="f">
              <span>
                Vehical Type
              </span>
              <select className="inp" aria-label="Vehical Type" value={v.p?.vehicleType} onChange={v.setP?.vehicleType}>
                <option value="R">
                  Regular
                </option>
                <option value="O">
                  ODC
                </option>
              </select>
            </div>
            <div />
            <div>
              {v.isEinv ? (
                <>
                  <label className="f">
                    <input type="checkbox" checked={v.p?.withEwb} onChange={v.togWithEwb} />
                    {" Make Eway Bill With Einvoice"}
                  </label>
                </>
              ) : null}
            </div>
            <div />
            <div />
            <div className="f">
              <label>
                <input type="checkbox" checked={v.delAdd} onChange={v.togDelAdd} />
                {" Del Add"}
              </label>
            </div>
            <div className="f" style={{"gridColumn":"span 2"}}>
              <label>
                <input type="checkbox" checked={v.p?.viaTransporter} onChange={v.togVia} />
                {" Transpoter Add"}
              </label>
            </div>
            <div>
              {v.showEinvEwb ? (
                <>
                  <button className="btn pr bt" type="button" onClick={v.act?.fileEinvEwb} disabled={v.busy}>
                    E-Invoice Eway Bill Json
                  </button>
                </>
              ) : null}
            </div>
            <div className="f">
              <span>
                Type
              </span>
              <select className="inp" aria-label="Transaction type" value="SAL">
                <option value="SAL">
                  SAL
                </option>
              </select>
            </div>
            <div>
              <button className="btn bt" type="button" onClick={v.act?.update} disabled={v.busy}>
                Update Master Info
              </button>
            </div>
            <div className="f" style={{"gridColumn":"span 3"}}>
              <span>
                Manualy Update Eway Bill / Einvoice No In DB
              </span>
              <input className="inp" type="file" multiple accept=".xls,.xlsx" aria-label="Eway bill / Einvoice no excel" onChange={v.pickFiles} />
              <button className="btn sm" type="button" onClick={v.act?.clearFiles}>
                Clear
              </button>
            </div>
            <div style={{"display":"flex","gap":"6px"}}>
              {v.isEwb ? (
                <>
                  <button className="btn pr bt" type="button" onClick={v.act?.fileEwb} disabled={v.busy}>
                    Upload Eway Bill
                  </button>
                </>
              ) : null}
              <button className="btn sm" type="button" onClick={v.act?.exportXl} title="Export to Excel" aria-label="Export to Excel">
                ⇩ xls
              </button>
            </div>
          </div>
          {v.hasNote ? (
            <>
              <div className={`note2 ${v.noteCls ?? ""}`} role="status">
                {v.note}
              </div>
            </>
          ) : null}
          <div className="eg">
            <table>
              <thead>
                <tr>
                  {(v.heads || []).map((h, $index) => (
                    <Fragment key={$index}>
                      <th className={h?.c} style={sx(h?.w)}>
                        {h?.l}
                      </th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(v.rows || []).map((x, $index) => (
                  <Fragment key={$index}>
                    <tr className={x?.rc}>
                      {(x?.cells || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <td className={c?.c}>
                            {c?.chk ? (
                              <>
                                <input type="checkbox" aria-label="Select" checked={c?.v} onChange={c?.on} />
                              </>
                            ) : null}
                            {c?.txt ? (
                              <>
                                {c?.v}
                              </>
                            ) : null}
                            {c?.inp ? (
                              <>
                                <input className="ci" type="text" aria-label={c?.l} value={c?.v} onChange={c?.on} style={sx(c?.w)} />
                              </>
                            ) : null}
                            {c?.sel ? (
                              <>
                                <select className="ci" aria-label={c?.l} value={c?.v} onChange={c?.on} style={sx(c?.w)}>
                                  {(c?.opts || []).map((o, $index) => (
                                    <Fragment key={$index}>
                                      <option value={o?.v}>
                                        {o?.t}
                                      </option>
                                    </Fragment>
                                  ))}
                                </select>
                              </>
                            ) : null}
                            {c?.lnk ? (
                              <>
                                <DcLink className="link" href="#" onClick={c?.on}>
                                  Print
                                </DcLink>
                              </>
                            ) : null}
                          </td>
                        </Fragment>
                      ))}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sbar">
            <span>
              Pincode:-{v.fromPin}
            </span>
            <span>
              {"Bills "}
              <b>
                {v.rowN}
              </b>
            </span>
            <span>
              {"Selected "}
              <b>
                {v.selN}
              </b>
            </span>
            <span>
              {"Net Amount "}
              <b>
                {"₹ "}{v.totAmt}
              </b>
            </span>
          </div>
        </div>
        {v.dlg?.close ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Close Eway Bill">
                <b>
                  Close Eway Bill
                </b>
                <div className="f">
                  <span>
                    Close Date
                  </span>
                  <DateField fid="e-cd" cls="inp" value={v.cd?.date} onChange={v.cd?.setDate} aria="Close Date" />
                </div>
                <div className="f">
                  <span>
                    Remark
                  </span>
                  <input className="inp" type="text" aria-label="Remark" value={v.cd?.remark} onChange={v.cd?.setRemark} style={{"flex":"1"}} />
                </div>
                <div className="act">
                  <button className="btn pr" type="button" onClick={v.cd?.ok}>
                    Ok
                  </button>
                  <button className="btn" type="button" onClick={v.cd?.close}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {' '}
        {v.dlg?.user ? (
          <>
            <div className="dlgw">
              <div className="dlg2" role="dialog" aria-label="Einvoice / Eway Bill Api User">
                <b>
                  Einvoice / Eway Bill Api User
                </b>
                <span className="muted" style={{"fontSize":"12px"}}>
                  {v.us?.info}
                </span>
                <div className="f">
                  <span>
                    User Name
                  </span>
                  <input className="inp" type="text" aria-label="Api user name" value={v.us?.user} onChange={v.us?.setUser} style={{"flex":"1"}} />
                </div>
                <div className="f">
                  <span>
                    Password
                  </span>
                  <input className="inp" type="password" aria-label="Api password" value={v.us?.pwd} placeholder={v.us?.ph} onChange={v.us?.setPwd} style={{"flex":"1"}} />
                </div>
                <div className="act">
                  <button className="btn pr" type="button" onClick={v.us?.ok}>
                    Save
                  </button>
                  <button className="btn" type="button" onClick={v.us?.close}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        <div className="aiw">
          <Assistant page="ewb" />
        </div>
      </div>
      </>
    );
  }
}

export default function EwayBills(props) {
  const theme = useTheme();
  return <EwayBillsView {...props} theme={theme} />;
}
