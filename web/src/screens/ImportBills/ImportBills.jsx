/* eslint-disable */
// ImportBills — converted 1:1 from the YarnFlow design (ImportBills.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './ImportBills.css?raw';

/* ----- screen logic (same as the design) ----- */
/** Import Excel Data (old FrmImportExcelData, opened as Purchase → Import bills · Excel: Select Type = Purchase Bill
 *  Import). Book Name → Select File → Get Data: the mill's invoice rows with Yes_No — YES (red) when the bill is already
 *  in; Save makes the NO rows into purchase bills, one per invoice, waiting for approval in Purchase Bill. */
const COLS = ['Agent_Name', 'Int_Ref_Excise_Invoice_No', 'Challan_ref', 'Challan_date', 'Order_ref', 'Order_Date', 'Customer_Name', 'Billing_document', 'LR_No',
  'Transporter_Name', 'Vehicle_No', 'Material_Name', 'Batch_Ref', 'Grade', 'Cops', 'No_Of_Packs', 'Quantity', 'Rate', 'Net_Amount', 'Sales_Person',
  'Broker_Name', 'Item_Name', 'Cr_Days', 'Brand', 'Order_Rate'];
const NEED = ['Int_Ref_Excise_Invoice_No', 'Challan_date', 'Order_ref', 'Grade', 'Quantity', 'Rate'];
const NUM = { Cops: 0, No_Of_Packs: 0, Quantity: 3, Rate: 2, Net_Amount: 2, Cr_Days: 0, Order_Rate: 2 };
const DATES = { Challan_date: 1, Order_Date: 1 };
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { type: 'Purchase Bill Import', bookId: '', books: [], file: null, rows: null, busy: false, note: '', err: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  async componentDidMount() {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups();
      const books = (lk.books || []).filter((b) => b.voucherType === 'PURCHASE_BILL');
      const def = books.find((b) => b.isDefault) || books[0];
      this.setState({ books, bookId: def ? String(def.id) : '' });
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
    setTimeout(() => { const el = document.getElementById('ib-type'); if (el) el.focus(); }, 60);
    this.onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); this.close(); } };
    window.addEventListener('keydown', this.onKey);
  }
  componentWillUnmount() { window.removeEventListener('keydown', this.onKey); }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  close() { this.go('PurchaseBillList.dc.html'); }
  fail(msg) { this.setState({ busy: false, note: msg, err: true }); try { window.alert(msg); } catch (e) {} }
  /** a cell as the sheet gives it: dates as YYYY-MM-DD, numbers as numbers, text trimmed */
  cell(v) {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) { const z = (x) => String(x).padStart(2, '0'); return v.getFullYear() + '-' + z(v.getMonth() + 1) + '-' + z(v.getDate()); }
    if (typeof v === 'number') return v;
    const s = String(v).trim(); return s === '' ? null : s;
  }
  async readFile(file) {
    const XLSX = await import('@e965/xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) throw new Error('No sheet found in the Excel file');
    const raw = XLSX.utils.sheet_to_json(ws, { defval: null, raw: true });
    // the sheet's own headings, matched to the old columns whatever their case and spaces
    const key = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, '_');
    const want = new Map(COLS.map((c) => [key(c), c]));
    const rows = [];
    for (const r of raw) {
      const o = {}; let any = false;
      for (const [k, v] of Object.entries(r)) { const c = want.get(key(k)); if (!c) continue; const x = this.cell(v); o[c] = x; if (x !== null) any = true; }
      if (any) rows.push(o); // old RemoveEmptyRows
    }
    const heads = new Set(Object.keys(raw[0] || {}).map((h) => want.get(key(h))).filter(Boolean));
    const miss = NEED.filter((c) => !heads.has(c));
    if (miss.length) throw new Error('Column ' + miss.join(', ') + ' Not Found In Excel Sheet.\nPlease use Get Blank Excel for the columns.');
    return rows;
  }
  async getData() {
    const api = this.api(); const st = this.state; if (!api || st.busy) return;
    if (!st.bookId) return this.fail('Please Select Book');
    if (!st.file) return this.fail('Please Select File');
    this.setState({ busy: true, note: 'Getting Excel Data......', err: false, rows: null });
    try {
      const rows = await this.readFile(st.file);
      if (!rows.length) return this.fail('No Data Found In Excel Sheet');
      const r = await api.post('/import/purchase-bills/check', { rows });
      const yes = r.rows.filter((x) => x.Yes_No === 'YES').length;
      this.setState({ busy: false, rows: r.rows, note: r.rows.length + ' rows · ' + (r.rows.length - yes) + ' to import' + (yes ? ' · ' + yes + ' already in (red)' : ''), err: false });
      setTimeout(() => { const el = document.getElementById('ib-save'); if (el && !el.disabled) el.focus(); }, 60);
    } catch (e) { this.fail(e && e.message && !e.status ? e.message : api.message(e)); }
  }
  async save() {
    const api = this.api(); const st = this.state; if (!api || st.busy) return;
    if (!st.rows || !st.rows.length) return this.fail('Please Get Data First');
    if (!st.rows.some((r) => r.Yes_No === 'NO')) return this.fail('No New Bill Found To Import');
    if (!window.confirm('Are You Sure Want To Import Data ?')) return;
    this.setState({ busy: true, note: 'Saving......', err: false });
    try {
      const r = await api.post('/import/purchase-bills', { bookId: Number(st.bookId), rows: st.rows });
      api.invalidate && api.invalidate();
      try { window.alert(r.message); } catch (e) {}
      // as the old form: the grid is cleared after the import
      this.setState({ busy: false, rows: null, note: r.message + '\n' + r.bills.length + ' bill(s) waiting for approval: ' + r.bills.map((b) => b.number + ' (Inv ' + b.invNo + ')').join(', ') + '\nOpen them in Purchase Bill and save to approve.', err: false });
    } catch (e) { this.fail(api.message(e)); }
  }
  /** Get Blank Excel: the old blank sheet with the column headings */
  async blank() {
    try {
      const XLSX = await import('@e965/xlsx');
      const ws = XLSX.utils.aoa_to_sheet([COLS]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const d = new Date(); const z = (x) => String(x).padStart(2, '0');
      XLSX.writeFile(wb, 'Blank_PurImportExcelData_' + d.getFullYear() + '_' + z(d.getMonth() + 1) + '_' + z(d.getDate()) + '_' + z(d.getHours()) + '_' + z(d.getMinutes()) + '_' + z(d.getSeconds()) + '.xlsx');
    } catch (e) { this.fail(String(e && e.message || e)); }
  }
  /** Excel: the grid as it is, Yes_No included */
  async exportX() {
    const rows = this.state.rows; if (!rows || !rows.length) return;
    try {
      const XLSX = await import('@e965/xlsx');
      const ws = XLSX.utils.json_to_sheet(rows.map((r) => Object.fromEntries(COLS.concat(['Yes_No']).map((c) => [c, r[c] ?? null]))), { header: COLS.concat(['Yes_No']) });
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Table');
      const d = new Date(); const z = (x) => String(x).padStart(2, '0');
      XLSX.writeFile(wb, z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear() + '_' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.xlsx');
    } catch (e) { this.fail(String(e && e.message || e)); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark';
    const rows = st.rows || [];
    const fmt = (c, v) => {
      if (v === null || v === undefined || v === '') return '';
      if (DATES[c]) { const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v); }
      if (c in NUM && typeof v === 'number') return v.toLocaleString('en-IN', { minimumFractionDigits: NUM[c], maximumFractionDigits: NUM[c] });
      return String(v);
    };
    const all = COLS.concat(['Yes_No']);
    const sum = (k) => rows.reduce((a, r) => a + (Number(String(r[k] ?? '').replace(/,/g, '')) || 0), 0);
    const newN = rows.filter((r) => r.Yes_No === 'NO').length;
    return {
      theme, type: st.type, bookId: st.bookId, books: st.books.map((b) => ({ id: String(b.id), name: b.name })),
      // old: Select Type → Book Name → Select File
      enterMap: '{"ib-type":"ib-book","ib-book":"ib-file"}',
      setType: (e) => this.setState({ type: e.target.value }), setBook: (e) => this.setState({ bookId: e.target.value }),
      fileName: st.file ? st.file.name : '', noFile: !st.file || !!st.busy,
      pickFile: () => { const el = document.getElementById('ib-input'); if (el) { el.value = ''; el.click(); } },
      fileChosen: (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; this.setState({ file: f, rows: null, note: '', err: false }); setTimeout(() => { const g = document.getElementById('ib-get'); if (g) g.focus(); }, 60); },
      getData: () => this.getData(), save: () => this.save(), blank: () => this.blank(), exportX: () => this.exportX(), close: () => this.close(),
      pendingList: () => { try { window.localStorage.setItem('yf-pb-tab', 'Approval'); } catch (e) {} this.go('PurchaseBillList.dc.html'); },
      hasNote: !!st.note, note: st.note, noteCls: st.err ? 'note err' : 'note',
      cols: all.map((c) => ({ l: c, cls: c in NUM ? 'r' : '' })),
      rows: rows.map((r, i) => ({ n: i + 1, cls: r.Yes_No === 'YES' ? 'yes' : '', cells: all.map((c) => ({ v: fmt(c, r[c]), cls: c in NUM ? 'r' : '' })) })),
      hasRows: rows.length > 0, noRows: !rows.length, emptyText: st.busy ? 'Getting Excel Data......' : 'Select Book Name and the Excel file, then Get Data',
      count: rows.length ? rows.length + ' rows' : '',
      totQty: sum('Quantity').toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
      totBox: sum('No_Of_Packs').toLocaleString('en-IN', { maximumFractionDigits: 0 }),
      noSave: !newN || !!st.busy, saveLabel: st.busy ? 'Working…' : newN ? 'Save (' + newN + ' rows)' : 'Save'
    };
  }
}

/* ----- view ----- */
class ImportBillsView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap}>
        <div className="sbw">
          <Sidebar active="ib" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                Purchase
              </span>
              <span className="m">
                /
              </span>
              <span>
                Import Excel Data
              </span>
            </div>
            <button className="btn" type="button" onClick={v.pendingList} data-enter="skip">
              Pending approval bills
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.close} data-enter="skip">
              Close
            </button>
          </header>
          <div className="form">
            <div className="fld">
              <label htmlFor="ib-type">
                Select Type
              </label>
              <select id="ib-type" className="inp" style={{"width":"220px"}} value={v.type} onChange={v.setType}>
                <option value="Purchase Bill Import">
                  Purchase Bill Import
                </option>
              </select>
            </div>
            <div className="fld">
              <label htmlFor="ib-book">
                Book Name
              </label>
              <select id="ib-book" className="inp" style={{"width":"300px"}} value={v.bookId} onChange={v.setBook}>
                {(v.books || []).map((b, $index) => (
                  <Fragment key={$index}>
                    <option value={b?.id}>
                      {b?.name}
                    </option>
                  </Fragment>
                ))}
              </select>
            </div>
            <div className="fld" style={{"flex":"1 1 320px"}}>
              <label htmlFor="ib-path">
                File Path
              </label>
              <input id="ib-path" className="inp" type="text" readOnly value={v.fileName} placeholder="Select an Excel file (.xlsx / .xls)" onDoubleClick={v.pickFile} />
            </div>
            <button id="ib-file" className="btn" type="button" onClick={v.pickFile}>
              Select File
            </button>
            {' '}
            <input id="ib-input" type="file" accept=".xlsx,.xls" style={{"display":"none"}} onChange={v.fileChosen} />
            {' '}
            <button id="ib-get" className="btn pr" type="button" onClick={v.getData} disabled={v.noFile}>
              Get Data
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.blank} data-enter="skip">
              Get Blank Excel
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.exportX} disabled={v.noRows} data-enter="skip">
              Excel
            </button>
          </div>
          {v.hasNote ? (
            <>
              <div className={v.noteCls} role="status">
                {v.note}
              </div>
            </>
          ) : null}
          <div className="grid">
            <div className="gt">
              <span>
                Final Data
              </span>
              <span>
                {v.count}
              </span>
              <span className="legend">
                <i />
                Bill already in (not imported)
              </span>
            </div>
            <div className="gw">
              {v.hasRows ? (
                <>
                  <table className="fd" data-noresize="1">
                    <thead>
                      <tr>
                        <th className="r">
                          #
                        </th>
                        {(v.cols || []).map((c, $index) => (
                          <Fragment key={$index}>
                            <th className={c?.cls}>
                              {c?.l}
                            </th>
                          </Fragment>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(v.rows || []).map((r, $index) => (
                        <Fragment key={$index}>
                          <tr className={r?.cls}>
                            <td className="ix">
                              {r?.n}
                            </td>
                            {(r?.cells || []).map((x, $index) => (
                              <Fragment key={$index}>
                                <td className={x?.cls}>
                                  {x?.v}
                                </td>
                              </Fragment>
                            ))}
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : null}
              {' '}
              {v.noRows ? (
                <>
                  <div className="empty">
                    {v.emptyText}
                  </div>
                </>
              ) : null}
            </div>
          </div>
          <div className="foot">
            <div className="tot">
              <label>
                Total Qty
              </label>
              <b>
                {v.totQty}
              </b>
            </div>
            <div className="tot">
              <label>
                Total Box
              </label>
              <b>
                {v.totBox}
              </b>
            </div>
            <span className="sp" />
            {' '}
            <button id="ib-save" className="btn pr" type="button" data-save="1" onClick={v.save} disabled={v.noSave}>
              {v.saveLabel}
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.close} data-enter="skip">
              Close
            </button>
          </div>
        </div>
        <div className="aiw">
          <Assistant page="ib" />
        </div>
      </div>
      </>
    );
  }
}

export default function ImportBills(props) {
  const theme = useTheme();
  return <ImportBillsView {...props} theme={theme} />;
}
