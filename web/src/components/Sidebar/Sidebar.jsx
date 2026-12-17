/* eslint-disable */
// Sidebar — converted 1:1 from the YarnFlow design (Sidebar.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';

import CSS from './Sidebar.css?raw';

/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { open: null, col: null }; }
  componentDidMount() { const rd = () => { try { const v = window.localStorage.getItem('yf-sb-col'); const c = v === '1'; if (c !== this.state.col) this.setState({ col: c }); } catch (e) {} }; this._rd = rd; rd(); try { window.addEventListener('storage', rd); window.addEventListener('focus', rd); } catch (e) {} }
  componentWillUnmount() { try { window.removeEventListener('storage', this._rd); window.removeEventListener('focus', this._rd); } catch (e) {} }
  toggleTheme() {
    const t = (this.props.theme ?? 'dark') === 'light' ? 'dark' : 'light';
    try { window.localStorage.setItem('yf-theme', t); window.dispatchEvent(new Event('yf-theme')); } catch (e) {}
    // on the canvas each theme is its own board: jump to the matching dark / light board
    let f = ''; try { f = window.location.pathname.split('/').pop() || ''; } catch (e) {}
    const m = /^([A-Za-z]+?)(Light)?\.dc\.html$/.exec(f);
    if (m) { try { const a = document.createElement('a'); a.href = m[1] + (t === 'light' ? 'Light' : '') + '.dc.html'; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  }
  setCol(c, openGroup) { try { window.localStorage.setItem('yf-sb-col', c ? '1' : '0'); } catch (e) {} const st = { col: c }; if (openGroup) st.open = [openGroup]; this.setState(st); }
  renderVals() {
    const active = ({ soe: 'so', soa: 'so', poe: 'po', poa: 'po' })[this.props.active] || (this.props.active ?? 'dash');
    const sfx = (this.props.theme ?? 'dark') === 'light' ? 'Light' : '';
    const L = (f) => (f === '#' ? '#' : f + sfx + '.dc.html');
    const top = 'display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 8px; font-size: 14px; color: var(--t1, #EDEDED); text-decoration: none;';
    const on = ' background: var(--s3, #2C2C2C); font-weight: 500;';
    const sub = 'display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: 7px; font-size: 13px; color: var(--t2, #B5B5B5); text-decoration: none;';
    const subOn = ' background: var(--s3, #2C2C2C); color: var(--t1, #EDEDED); font-weight: 500;';
    // the old FrmMain &Transaction menu, every entry the company used, laid out by what is done: each line opens the
    // register (list) and its + makes a new entry straight away. [label, list page, new-entry page, active key, kind]
    // (kind: the Bank / Cash form the Payments screen opens on, or the Hold tab of an order register)
    const TX = [
      ['sales', 'Sales', [['Sales orders', 'SalesOrderList', 'SalesOrderEntry', 'so'], ['Order approval', 'SalesOrderList', '', 'soa', 'ordHold'], ['Sale bills', 'SaleBillList', 'Dispatch', 'disp'],
        ['Sale returns', 'SaleReturnList', 'SaleReturnEntry', 'sr'], ['General sale', 'GeneralSaleList', 'GeneralSaleEntry', 'gs'], ['Dispatch schedule', 'DispatchScheduleList', 'DispatchScheduleEntry', 'ds'], ['E-way bills', 'EwayBills', '', 'ewb']]],
      ['pur', 'Purchase', [['Purchase orders', 'PurchaseOrderList', 'PurchaseOrderEntry', 'po'], ['Order approval', 'PurchaseOrderList', '', 'poa', 'ordHold'], ['Purchase bills', 'PurchaseBillList', 'PurchaseBill', 'pb'],
        ['Purchase returns', 'PurchaseReturnList', 'PurchaseReturnEntry', 'pr'], ['General purchase', 'GeneralPurchaseList', 'GeneralPurchaseEntry', 'gp'], ['Import bills (Excel)', 'ImportBills', '', 'ib']]],
      ['bank', 'Bank & cash', [['Bank receipts', 'ReceiptRegister', 'Payments', 'rc', 'r'], ['Bank payments', 'PaymentRegister', 'Payments', 'py', 'p'], ['Receipt returns', 'ReceiptReturnRegister', 'Payments', 'rr', 'rr'],
        ['Cash receipt', 'Payments', '', '', 'cr'], ['Cash payment', 'Payments', '', '', 'cp'], ['Bank reconciliation', 'BankReco', '', 'breco'], ['Payment follow-up', 'PaymentFollowup', '', 'payfl']]],
      ['jv', 'Journal & notes', [['Debit notes', 'DebitNoteList', 'DebitNoteEntry', 'dn'], ['Credit notes', 'CreditNoteList', 'CreditNoteEntry', 'cn'], ['Journal vouchers', 'JournalVoucherList', 'JournalVoucherEntry', 'jvo'],
        ['Interest debit notes', 'AutoDebitNote', '', 'adn'], ['Pending bill adjustment', 'PendingAdjustment', '', 'padj']]]
    ];
    // the old Account Reports / Inventory Report menus, the reports the company used (old FormPermission and its saved
    // report layouts); a report not yet made the same as the old one is shown greyed
    const RX = [
      ['r-final', 'Final report', [['Trial balance', 'FinalReport', '', 'ftb', 'final:tb'], ['Profit & loss', 'FinalReport', '', 'fpl', 'final:pl'], ['Balance sheet', 'FinalReport', '', 'fbs', 'final:bs'], ['Other reports', 'FinalReports', '', 'finr']]],
      ['r-ledger', 'Account ledger', [['Ledger', 'Ledger', '', 'led'], ['Multiple ledger', 'LedgerReports', '', 'lmul', 'lrep:multiple'], ['Group wise ledger', 'LedgerReports', '', 'lgrp', 'lrep:group'], ['Account confirmation ledger', 'LedgerReports', '', 'lcon', 'lrep:confirm']]],
      ['r-reg', 'Registers', [['All register', 'Registers', '', 'rall', 'reg:all'], ['Sales purchase register', 'Registers', '', 'rsp', 'reg:salpur'], ['Journals register', 'Registers', '', 'rjv', 'reg:journal'], ['Bank register', 'Registers', '', 'rbank', 'reg:bank'], ['Cash register', 'Registers', '', 'rcash', 'reg:cash'], ['Interest calculation register', 'Registers', '', 'rint', 'reg:interest'], ['Bank CC/OD report', 'Registers', '', 'rccod', 'reg:ccod'], ['TDS/TCS register', 'Registers', '', 'rtds', 'reg:tds'], ['Monthly/yearly register', 'Registers', '', 'rmon', 'reg:monthly'], ['All GST register', 'Registers', '', 'rgst', 'reg:gst']]],
      ['r-out', 'Outstanding', [['Outstanding', 'OutstandingReport', '', 'osr'], ['Outstanding bill wise', 'Registers', '', 'obill', 'reg:osbill'], ['FIFO outstanding', 'Registers', '', 'ofifo', 'reg:osfifo'], ['FIFO monthly outstanding', 'Registers', '', 'ofifom', 'reg:osfifom'], ['Party wise summary', 'Registers', '', 'oparty', 'reg:osparty'], ['Aging wise outstanding', 'Registers', '', 'oaging', 'reg:osaging']]],
      ['r-stock', 'Stock', [['Stock ledger item wise', 'Registers', '', 'sled', 'reg:stkled'], ['Item group wise summary', 'Registers', '', 'sgrp', 'reg:stkgrp'], ['Trading stock', 'Registers', '', 'tstk', 'reg:trdstk'], ['Stock pivot', 'Registers', '', 'spiv', 'reg:stkpivot'], ['Purchase pending stock', 'PurchaseStock', '', 'pstk']]],
      ['r-other', 'Bank reco & MIS', [['Bank reconciliation', 'BankReco', '', 'breco'], ['MIS report', 'Registers', '', 'mis', 'reg:mis']]],
      ['r-inv', 'Order & dispatch', [['Sales order register', 'Registers', '', 'isor', 'reg:soreg'], ['Purchase order register', 'Registers', '', 'ipor', 'reg:poreg'], ['Order status report', 'OrderReport', '', 'ordr'], ['Dispatch register', 'Registers', '', 'idsp', 'reg:dispreg']]]
    ];
    const G = {
      acc: [['Outstanding & ageing', 'Outstanding', '', 'out'], ['Opening balances', 'Ledger', '', '']],
      inv: [['Stock & godowns', 'Stock', '', 'stock'], ['Purchase stock', 'PurchaseStock', '', 'pstk'], ['Order report', 'OrderReport', '', 'ordr'], ['Stock ledger', 'Stock', '', ''], ['Godown transfer', 'Stock', '', ''], ['Lot & grade changes', 'Stock', '', '']],
      util: [['Transaction lock', 'TransactionLock', '', 'tlock'], ['Year end process', 'YearEnd', '', 'yend']],
      rep: [['Account reports', 'Reports', '', 'rep'], ['Inventory reports', 'Reports', '', ''], ['GST & e-invoice', 'Reports', '', ''], ['E-way bill closure', 'Reports', '', '']]
    };
    const owner = {};
    Object.keys(G).forEach((g) => G[g].forEach((it) => { if (it[3]) owner[it[3]] = g; }));
    TX.concat(RX).forEach(([k, , items]) => items.forEach((it) => { if (it[3]) owner[it[3]] = k; }));
    owner.pay = 'bank';
    const masterKeys = ['mast', 'acc', 'grp', 'yarn', 'trn'];
    const openSet = this.state.open ?? (owner[active] ? [owner[active]] : []);
    const g = {};
    Object.keys(G).forEach((k) => {
      const isOpen = openSet.indexOf(k) >= 0;
      const hasActive = owner[active] === k;
      g[k] = {
        o: isOpen,
        s: top + ' width: 100%; border: 0; background: transparent; cursor: pointer; text-align: left; font-family: inherit;' + (hasActive && !isOpen ? on : ''),
        c: 'flex: none; color: var(--t3, #8F8F8F); transition: transform .15s;' + (isOpen ? ' transform: rotate(90deg);' : ''),
        t: () => { const cur = openSet.slice(); const i = cur.indexOf(k); if (i >= 0) cur.splice(i, 1); else cur.push(k); this.setState({ open: cur }); },
        items: G[k].map((it) => ({ l: it[0], h: L(it[1]), k: '', s: sub + (it[3] && it[3] === active ? subOn : '') }))
      };
    });
    const off = sub + ' opacity: .5; cursor: default;';
    const pick = (kind) => { if (kind && kind.indexOf('reg:') === 0) { const m = kind.slice(4); try { window.localStorage.setItem('yf-reg', m); window.dispatchEvent(new CustomEvent('yf-reg', { detail: m })); } catch (x) {} return; } if (kind && kind.indexOf('lrep:') === 0) { const m = kind.slice(5); try { window.localStorage.setItem('yf-lrep', m); window.dispatchEvent(new CustomEvent('yf-lrep', { detail: m })); } catch (x) {} return; } if (kind && kind.indexOf('final:') === 0) { const m = kind.slice(6); try { window.localStorage.setItem('yf-final', m); window.dispatchEvent(new CustomEvent('yf-final', { detail: m })); } catch (x) {} return; } if (kind === 'ordHold') { try { window.localStorage.setItem('yf-ord-tab', 'Hold'); window.dispatchEvent(new CustomEvent('yf-ord-tab')); } catch (x) {} } else if (kind) { try { window.localStorage.setItem('yf-pay-kind', kind); window.dispatchEvent(new CustomEvent('yf-pay-kind', { detail: kind })); } catch (x) {} } };
    const mk = (LIST) => LIST.map(([k, label, items]) => {
      const isOpen = openSet.indexOf(k) >= 0; const hasActive = owner[active] === k;
      return { l: label, o: isOpen, i_sales: k === 'sales', i_pur: k === 'pur', i_bank: k === 'bank', i_jv: k === 'jv',
        s: top + ' width: 100%; border: 0; background: transparent; cursor: pointer; text-align: left; font-family: inherit;' + (hasActive && !isOpen ? on : ''),
        c: 'flex: none; color: var(--t3, #8F8F8F); transition: transform .15s;' + (isOpen ? ' transform: rotate(90deg);' : ''),
        t: () => { const cur = openSet.slice(); const i = cur.indexOf(k); if (i >= 0) cur.splice(i, 1); else cur.push(k); this.setState({ open: cur }); },
        items: items.map(([l, page, nPage, key, kind]) => {
          // a line with no register of its own (Cash receipt …) opens its entry form on the form it is for
          const listKind = nPage ? (kind === 'ordHold' ? kind : '') : kind;
          return { l, h: page ? L(page) : '#', soon: !page, tt: page ? '' : 'Being made the same as the old software',
            s: (page ? sub + (key && key === this.props.active ? subOn : '') : off) + ' flex: 1; min-width: 0;',
            go: (e) => { if (!page) { e.preventDefault(); return; } pick(listKind); },
            nw: !!nPage, nh: nPage ? L(nPage) : '#', nt: 'New ' + l.replace(/s$/, '').toLowerCase(), ngo: () => pick(kind && kind !== 'ordHold' ? kind : '') };
        }) };
    });
    const tx = mk(TX);
    const rx = mk(RX).map((g) => ({ ...g, i_rep: true }));
    const n = {
      dash: top + (active === 'dash' ? on : ''), desk: top + (active === 'desk' ? on : ''), appr: top + (active === 'appr' ? on : ''),
      mast: top + (masterKeys.indexOf(active) >= 0 ? on : ''), set: top, help: top,
      wa: top + (active === 'wa' ? on : ''), mail: top + (active === 'mail' ? on : ''), waBadge: 'font-size: 11px; color: var(--t3, #8F8F8F)'
    };
    const h = { dash: L('Main'), desk: L('ManageDesk'), appr: L('Approvals'), mast: L('Masters'), wa: L('WhatsApp'), mail: L('Email') };
    const col = !!this.state.col;
    const cb = 'width: 40px; height: 40px; display: grid; place-items: center; border-radius: 10px; border: 0; padding: 0; background: transparent; color: var(--t2, #B5B5B5); cursor: pointer; text-decoration: none;';
    const cOn = ' background: var(--s3, #2C2C2C); color: var(--t1, #EDEDED);';
    const c = { btn: cb, dash: cb + (active === 'dash' ? cOn : ''), mast: cb + (masterKeys.indexOf(active) >= 0 ? cOn : ''), wa: cb + (active === 'wa' ? cOn : ''), mail: cb + (active === 'mail' ? cOn : '') };
    ['sales', 'pur', 'bank', 'jv', 'acc', 'inv', 'rep'].forEach((k) => { c[k] = cb + (owner[active] === k ? cOn : ''); c[k + 'Go'] = () => this.setCol(false, k); });
    const isLight = (this.props.theme ?? 'dark') === 'light';
    // company / FY / user — live from the session in the app, sample data on the design canvas
    const api = typeof window !== 'undefined' ? window.YF_API : null;
    const ses = api && api.session ? api.session : null;
    const user = ses ? api.user : { name: 'Avi Patel', email: 'admin@yarnflow.in', role: 'ADMIN', companies: [{ id: 1, name: 'Shree Umiya Yarn', city: 'Surat', financialYears: [{ id: 1, label: '26-27' }, { id: 2, label: '25-26' }] }, { id: 2, name: 'Umiya Trading Co.', city: 'Surat', financialYears: [{ id: 3, label: '26-27' }] }] };
    const cid = ses ? ses.companyId : (this.state.cid ?? 1);
    const fid = ses ? ses.fyId : (this.state.fid ?? 1);
    const comp = user.companies.find((x) => x.id === cid) || user.companies[0] || { name: '—', financialYears: [] };
    const fyOf = comp.financialYears.find((f) => f.id === fid) || comp.financialYears[0] || { label: '' };
    const item = 'display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 8px; border: 0; border-radius: 7px; background: transparent; color: var(--t1, #EDEDED); font: inherit; cursor: pointer; text-align: left;';
    const chip = 'height: 26px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--bd2, #383838); background: transparent; color: var(--t2, #B5B5B5); font: inherit; font-size: 12px; cursor: pointer;';
    const chipOn = ' background: var(--ib, #F5F5F5); color: var(--it, #171717); border-color: transparent; font-weight: 500;';
    const reload = () => { try { window.location.assign('/'); } catch (e) {} };
    const org = {
      open: !!this.state.orgOpen,
      toggle: () => this.setState({ orgOpen: !this.state.orgOpen }),
      name: comp.name,
      sub: user.name.split(' ')[0] + ' ' + (user.name.split(' ')[1] || '') .trim() + ' · FY ' + fyOf.label,
      user: user.name, email: user.email, role: String(user.role).charAt(0) + String(user.role).slice(1).toLowerCase(),
      ini: user.name.split(' ').map((w) => w.charAt(0)).join('').slice(0, 2).toUpperCase(),
      companies: user.companies.map((x) => ({ name: x.name, city: x.city || '', on: x.id === comp.id, s: item + (x.id === comp.id ? ' background: var(--s3, #2E2E2E); font-weight: 500;' : ''),
        pick: () => { if (api && ses) { api.switchCompany(x.id); reload(); } else this.setState({ cid: x.id, fid: x.financialYears[0].id, orgOpen: false }); } })),
      fys: comp.financialYears.map((f) => ({ label: 'FY ' + f.label, s: chip + (f.id === fyOf.id ? chipOn : ''),
        pick: () => { if (api && ses) { api.switchCompany(comp.id, f.id); reload(); } else this.setState({ fid: f.id, orgOpen: false }); } })),
      signOut: () => { if (api && ses) api.logout(); else this.setState({ orgOpen: false }); }
    };
    return { org, g, tx, rx, n, h, c, waN: '', col, exp: !col, collapse: () => this.setCol(true), expand: () => this.setCol(false), isLight, isDark: !isLight, themeLabel: isLight ? 'Dark mode' : 'Light mode', toggleTheme: () => this.toggleTheme() };
  }
}

/* ----- view ----- */
class SidebarView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      {v.col ? (
        <>
          <nav className="sbc" aria-label="Main (collapsed)" style={{"width":"100%","minHeight":"100%","boxSizing":"border-box","background":"var(--sb, #1B1B1B)","color":"var(--t1, #EDEDED)","padding":"10px 0 12px","display":"flex","flexDirection":"column","alignItems":"center","gap":"4px","fontFamily":"Inter, system-ui, sans-serif"}}>
            <button type="button" onClick={v.expand} title="Expand menu" aria-label="Expand menu" style={{"width":"40px","height":"40px","border":"0","padding":"0","borderRadius":"10px","background":"linear-gradient(135deg, #F59E0B, #EA580C)","display":"grid","placeItems":"center","cursor":"pointer","marginBottom":"10px"}}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M5.5 6.5c4.5.5 9 4.5 10.5 12" />
                <path d="M3.4 10.5c4 0 7.8 3.2 8.8 10" />
                <path d="M9.5 3.3c3.5 2 6.6 6 7.6 11.6" />
              </svg>
            </button>
            {' '}
            <DcLink href={v.h?.dash} title="Dashboard" aria-label="Dashboard" style={sx(v.c?.dash)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="7" height="9" x="3" y="3" rx="1" />
                <rect width="7" height="5" x="14" y="3" rx="1" />
                <rect width="7" height="9" x="14" y="12" rx="1" />
                <rect width="7" height="5" x="3" y="16" rx="1" />
              </svg>
            </DcLink>
            {' '}
            <span style={{"width":"24px","height":"1px","background":"var(--bd2, #383838)","margin":"6px 0"}} />
            {' '}
            <button type="button" onClick={v.c?.salesGo} title="Sales" aria-label="Sales" style={sx(v.c?.sales)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="8" cy="21" r="1" />
                <circle cx="19" cy="21" r="1" />
                <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.purGo} title="Purchase" aria-label="Purchase" style={sx(v.c?.pur)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.bankGo} title="Bank & Cash" aria-label="Bank & Cash" style={sx(v.c?.bank)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 21h18" />
                <path d="M3 10h18" />
                <path d="m12 3 9 7H3Z" />
                <path d="M6 10v8" />
                <path d="M10 10v8" />
                <path d="M14 10v8" />
                <path d="M18 10v8" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.jvGo} title="Journal & Notes" aria-label="Journal & Notes" style={sx(v.c?.jv)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                <path d="M9 15h6" />
                <path d="M12 12v6" />
              </svg>
            </button>
            {' '}
            <span style={{"width":"24px","height":"1px","background":"var(--bd2, #383838)","margin":"6px 0"}} />
            {' '}
            <button type="button" onClick={v.c?.accGo} title="Accounts" aria-label="Accounts" style={sx(v.c?.acc)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.invGo} title="Inventory" aria-label="Inventory" style={sx(v.c?.inv)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m7.5 4.27 9 5.15" />
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.repGo} title="Reports & GST" aria-label="Reports & GST" style={sx(v.c?.rep)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 3v18h18" />
                <path d="M18 17V9" />
                <path d="M13 17V5" />
                <path d="M8 17v-3" />
              </svg>
            </button>
            {' '}
            <span style={{"width":"24px","height":"1px","background":"var(--bd2, #383838)","margin":"6px 0"}} />
            {' '}
            <DcLink href={v.h?.wa} title="WhatsApp" aria-label="WhatsApp" style={sx(v.c?.wa)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
                <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
              </svg>
            </DcLink>
            {' '}
            <DcLink href={v.h?.mail} title="Email" aria-label="Email" style={sx(v.c?.mail)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="20" height="16" x="2" y="4" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
            </DcLink>
            {' '}
            <DcLink href={v.h?.mast} title="Masters" aria-label="Masters" style={sx(v.c?.mast)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="7" height="7" x="3" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="14" rx="1" />
                <rect width="7" height="7" x="3" y="14" rx="1" />
              </svg>
            </DcLink>
            <div style={{"flex":"1","minHeight":"20px"}} />
            <button type="button" onClick={v.toggleTheme} title={v.themeLabel} aria-label="Switch between dark and light mode" style={sx(v.c?.btn)}>
              {v.isDark ? (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                </>
              ) : null}
              {v.isLight ? (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                  </svg>
                </>
              ) : null}
            </button>
            {' '}
            <button type="button" onClick={v.expand} title="Expand menu" aria-label="Expand menu" style={sx(v.c?.btn)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <path d="M21 19V5" />
                <path d="m11 6 6 6-6 6" />
                <path d="M17 12H3" />
              </svg>
            </button>
          </nav>
        </>
      ) : null}
      {' '}
      {v.exp ? (
        <>
          <nav aria-label="Main" style={{"width":"100%","minHeight":"100%","boxSizing":"border-box","background":"var(--sb, #1B1B1B)","color":"var(--t1, #EDEDED)","padding":"10px 10px 12px","display":"flex","flexDirection":"column","gap":"2px","fontFamily":"Inter, system-ui, sans-serif","fontSize":"14px","lineHeight":"20px"}}>
            <button type="button" onClick={v.org?.toggle} aria-expanded={v.org?.open} title="Switch company or financial year" style={{"display":"flex","alignItems":"center","gap":"10px","width":"100%","padding":"6px","borderRadius":"10px","background":"transparent","border":"0","cursor":"pointer","textAlign":"left","font":"inherit","color":"inherit","marginBottom":"6px"}}>
              <span style={{"width":"36px","height":"36px","borderRadius":"9px","background":"linear-gradient(135deg, #F59E0B, #EA580C)","display":"grid","placeItems":"center","flex":"none"}}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M5.5 6.5c4.5.5 9 4.5 10.5 12" />
                  <path d="M3.4 10.5c4 0 7.8 3.2 8.8 10" />
                  <path d="M9.5 3.3c3.5 2 6.6 6 7.6 11.6" />
                </svg>
              </span>
              {' '}
              <span style={{"flex":"1","minWidth":"0"}}>
                <span style={{"display":"block","fontSize":"15px","fontWeight":"600","whiteSpace":"nowrap","overflow":"hidden","textOverflow":"ellipsis"}}>
                  {v.org?.name}
                </span>
                <span style={{"display":"block","fontSize":"12px","color":"var(--t2, #B5B5B5)"}}>
                  {v.org?.sub}
                </span>
              </span>
              {' '}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{"color":"var(--t3, #8F8F8F)"}}>
                <path d="m7 15 5 5 5-5" />
                <path d="m7 9 5-5 5 5" />
              </svg>
            </button>
            {' '}
            {v.org?.open ? (
              <>
                <div role="menu" style={{"margin":"0 0 8px","padding":"6px","borderRadius":"10px","border":"1px solid var(--bd2, #383838)","background":"var(--s1, #1E1E1E)","boxShadow":"0 12px 30px rgba(0,0,0,.25)","fontSize":"13px"}}>
                  <div style={{"padding":"6px 8px 4px","fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)"}}>
                    COMPANY
                  </div>
                  {(v.org?.companies || []).map((co, $index) => (
                    <Fragment key={$index}>
                      <button type="button" role="menuitemradio" aria-checked={co?.on} onClick={co?.pick} style={sx(co?.s)}>
                        <span style={{"flex":"1","minWidth":"0","overflow":"hidden","textOverflow":"ellipsis","whiteSpace":"nowrap"}}>
                          {co?.name}
                        </span>
                        <span style={{"fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                          {co?.city}
                        </span>
                        {co?.on ? (
                          <>
                            <span style={{"color":"#3B82F6"}}>
                              ✓
                            </span>
                          </>
                        ) : null}
                      </button>
                    </Fragment>
                  ))}
                  <div style={{"padding":"10px 8px 4px","fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)"}}>
                    FINANCIAL YEAR
                  </div>
                  <div style={{"display":"flex","flexWrap":"wrap","gap":"4px","padding":"0 4px 4px"}}>
                    {(v.org?.fys || []).map((f, $index) => (
                      <Fragment key={$index}>
                        <button type="button" onClick={f?.pick} style={sx(f?.s)}>
                          {f?.label}
                        </button>
                      </Fragment>
                    ))}
                  </div>
                  <div style={{"height":"1px","background":"var(--bd, #262626)","margin":"6px 0"}} />
                  <div style={{"display":"flex","alignItems":"center","gap":"8px","padding":"6px 8px"}}>
                    <span style={{"width":"26px","height":"26px","borderRadius":"50%","background":"var(--s3, #2E2E2E)","display":"grid","placeItems":"center","fontSize":"12px","fontWeight":"600","flex":"none"}}>
                      {v.org?.ini}
                    </span>
                    <span style={{"flex":"1","minWidth":"0"}}>
                      <span style={{"display":"block","fontWeight":"500"}}>
                        {v.org?.user}
                      </span>
                      <span style={{"display":"block","fontSize":"11.5px","color":"var(--t3, #8F8F8F)"}}>
                        {v.org?.email}
                      </span>
                    </span>
                    <span style={{"fontSize":"11px","padding":"1px 7px","borderRadius":"6px","background":"var(--s2, #262626)","color":"var(--t2, #B5B5B5)"}}>
                      {v.org?.role}
                    </span>
                  </div>
                  <button type="button" onClick={v.org?.signOut} style={{"display":"flex","alignItems":"center","gap":"8px","width":"100%","height":"32px","padding":"0 8px","border":"0","borderRadius":"7px","background":"transparent","color":"#F87171","font":"inherit","cursor":"pointer","textAlign":"left"}}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <path d="m16 17 5-5-5-5" />
                      <path d="M21 12H9" />
                    </svg>
                    Sign out
                  </button>
                </div>
              </>
            ) : null}
            {' '}
            <label style={{"display":"flex","alignItems":"center","gap":"8px","height":"34px","padding":"0 10px","borderRadius":"8px","background":"var(--s2, #262626)","color":"var(--t3, #8F8F8F)","marginBottom":"8px"}}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              {' '}
              <input type="search" aria-label="Search menus and records" placeholder="Search menu or record" style={{"flex":"1","minWidth":"0","border":"0","outline":"0","background":"transparent","font":"inherit","fontSize":"13px","color":"var(--t1, #EDEDED)"}} />
            </label>
            {' '}
            <DcLink href={v.h?.dash} style={sx(v.n?.dash)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <rect width="7" height="9" x="3" y="3" rx="1" />
                <rect width="7" height="5" x="14" y="3" rx="1" />
                <rect width="7" height="9" x="14" y="12" rx="1" />
                <rect width="7" height="5" x="3" y="16" rx="1" />
              </svg>
              Dashboard
            </DcLink>
            {' '}
            <DcLink href={v.h?.desk} style={sx(v.n?.desk)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M3 3h18v4H3z" />
                <path d="M3 11h18" />
                <path d="M3 15h18" />
                <path d="M3 19h18" />
                <path d="M9 7v14" />
              </svg>
              Manage Desk
            </DcLink>
            <div style={{"fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px"}}>
              TRANSACTIONS
            </div>
            {(v.tx || []).map((g, $index) => (
              <Fragment key={$index}>
                <button type="button" style={sx(g?.s)} onClick={g?.t} aria-expanded={g?.o}>
                  {g?.i_sales ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                        <circle cx="8" cy="21" r="1" />
                        <circle cx="19" cy="21" r="1" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_pur ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_bank ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M3 21h18" />
                        <path d="M3 10h18" />
                        <path d="m12 3 9 7H3Z" />
                        <path d="M6 10v8" />
                        <path d="M10 10v8" />
                        <path d="M14 10v8" />
                        <path d="M18 10v8" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_jv ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                        <path d="M9 15h6" />
                        <path d="M12 12v6" />
                      </svg>
                    </>
                  ) : null}
                  <span style={{"flex":"1"}}>
                    {g?.l}
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(g?.c)}>
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
                {' '}
                {g?.o ? (
                  <>
                    <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                      {(g?.items || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <div style={{"display":"flex","alignItems":"center","gap":"2px"}}>
                            <DcLink href={x?.h} style={sx(x?.s)} onClick={x?.go} title={x?.tt}>
                              <span style={{"flex":"1","overflow":"hidden","textOverflow":"ellipsis","whiteSpace":"nowrap"}}>
                                {x?.l}
                              </span>
                              {x?.soon ? (
                                <>
                                  <span style={{"fontSize":"10.5px","color":"var(--t3, #8F8F8F)"}}>
                                    soon
                                  </span>
                                </>
                              ) : null}
                            </DcLink>
                            {x?.nw ? (
                              <>
                                <DcLink href={x?.nh} onClick={x?.ngo} title={x?.nt} aria-label={x?.nt} style={{"flex":"none","width":"26px","height":"26px","display":"grid","placeItems":"center","borderRadius":"6px","color":"var(--t3, #8F8F8F)","textDecoration":"none","fontSize":"16px","lineHeight":"1"}}>
                                  +
                                </DcLink>
                              </>
                            ) : null}
                          </div>
                        </Fragment>
                      ))}
                    </div>
                  </>
                ) : null}
              </Fragment>
            ))}
            <div style={{"fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px"}}>
              REPORTS
            </div>
            {(v.rx || []).map((g, $index) => (
              <Fragment key={$index}>
                <button type="button" style={sx(g?.s)} onClick={g?.t} aria-expanded={g?.o}>
                  {g?.i_sales ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                        <circle cx="8" cy="21" r="1" />
                        <circle cx="19" cy="21" r="1" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_pur ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_bank ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M3 21h18" />
                        <path d="M3 10h18" />
                        <path d="m12 3 9 7H3Z" />
                        <path d="M6 10v8" />
                        <path d="M10 10v8" />
                        <path d="M14 10v8" />
                        <path d="M18 10v8" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_jv ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                        <path d="M9 15h6" />
                        <path d="M12 12v6" />
                      </svg>
                    </>
                  ) : null}
                  {g?.i_rep ? (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                        <path d="M3 3v18h18" />
                        <path d="M18 17V9" />
                        <path d="M13 17V5" />
                        <path d="M8 17v-3" />
                      </svg>
                    </>
                  ) : null}
                  <span style={{"flex":"1"}}>
                    {g?.l}
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(g?.c)}>
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
                {' '}
                {g?.o ? (
                  <>
                    <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                      {(g?.items || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <div style={{"display":"flex","alignItems":"center","gap":"2px"}}>
                            <DcLink href={x?.h} style={sx(x?.s)} onClick={x?.go} title={x?.tt}>
                              <span style={{"flex":"1","overflow":"hidden","textOverflow":"ellipsis","whiteSpace":"nowrap"}}>
                                {x?.l}
                              </span>
                              {x?.soon ? (
                                <>
                                  <span style={{"fontSize":"10.5px","color":"var(--t3, #8F8F8F)"}}>
                                    soon
                                  </span>
                                </>
                              ) : null}
                            </DcLink>
                            {x?.nw ? (
                              <>
                                <DcLink href={x?.nh} onClick={x?.ngo} title={x?.nt} aria-label={x?.nt} style={{"flex":"none","width":"26px","height":"26px","display":"grid","placeItems":"center","borderRadius":"6px","color":"var(--t3, #8F8F8F)","textDecoration":"none","fontSize":"16px","lineHeight":"1"}}>
                                  +
                                </DcLink>
                              </>
                            ) : null}
                          </div>
                        </Fragment>
                      ))}
                    </div>
                  </>
                ) : null}
              </Fragment>
            ))}
            <div style={{"fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px"}}>
              MORE
            </div>
            <button type="button" style={sx(v.g?.acc?.s)} onClick={v.g?.acc?.t} aria-expanded={v.g?.acc?.o}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              <span style={{"flex":"1"}}>
                Accounts
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(v.g?.acc?.c)}>
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
            {' '}
            {v.g?.acc?.o ? (
              <>
                <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                  {(v.g?.acc?.items || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <DcLink href={x?.h} style={sx(x?.s)}>
                        <span style={{"flex":"1"}}>
                          {x?.l}
                        </span>
                        <span style={{"fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                          {x?.k}
                        </span>
                      </DcLink>
                    </Fragment>
                  ))}
                </div>
              </>
            ) : null}
            {' '}
            <button type="button" style={sx(v.g?.inv?.s)} onClick={v.g?.inv?.t} aria-expanded={v.g?.inv?.o}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="m7.5 4.27 9 5.15" />
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
              <span style={{"flex":"1"}}>
                Inventory
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(v.g?.inv?.c)}>
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
            {' '}
            {v.g?.inv?.o ? (
              <>
                <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                  {(v.g?.inv?.items || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <DcLink href={x?.h} style={sx(x?.s)}>
                        <span style={{"flex":"1"}}>
                          {x?.l}
                        </span>
                        <span style={{"fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                          {x?.k}
                        </span>
                      </DcLink>
                    </Fragment>
                  ))}
                </div>
              </>
            ) : null}
            {' '}
            <button type="button" style={sx(v.g?.rep?.s)} onClick={v.g?.rep?.t} aria-expanded={v.g?.rep?.o}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M3 3v18h18" />
                <path d="M18 17V9" />
                <path d="M13 17V5" />
                <path d="M8 17v-3" />
              </svg>
              <span style={{"flex":"1"}}>
                {"Reports & GST"}
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(v.g?.rep?.c)}>
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
            {' '}
            {v.g?.rep?.o ? (
              <>
                <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                  {(v.g?.rep?.items || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <DcLink href={x?.h} style={sx(x?.s)}>
                        <span style={{"flex":"1"}}>
                          {x?.l}
                        </span>
                        <span style={{"fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                          {x?.k}
                        </span>
                      </DcLink>
                    </Fragment>
                  ))}
                </div>
              </>
            ) : null}
            {' '}
            <button type="button" style={sx(v.g?.util?.s)} onClick={v.g?.util?.t} aria-expanded={v.g?.util?.o}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <rect width="18" height="11" x="3" y="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span style={{"flex":"1"}}>
                Utility
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(v.g?.util?.c)}>
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
            {' '}
            {v.g?.util?.o ? (
              <>
                <div style={{"margin":"2px 0 6px 18px","paddingLeft":"10px","borderLeft":"1px solid var(--bd2, #383838)","display":"flex","flexDirection":"column","gap":"1px"}}>
                  {(v.g?.util?.items || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <DcLink href={x?.h} style={sx(x?.s)}>
                        <span style={{"flex":"1"}}>
                          {x?.l}
                        </span>
                        <span style={{"fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                          {x?.k}
                        </span>
                      </DcLink>
                    </Fragment>
                  ))}
                </div>
              </>
            ) : null}
            <div style={{"fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px"}}>
              MESSAGES
            </div>
            <DcLink href={v.h?.wa} style={sx(v.n?.wa)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
                <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
              </svg>
              <span style={{"flex":"1"}}>
                WhatsApp
              </span>
              <span style={sx(v.n?.waBadge)}>
                {v.waN}
              </span>
            </DcLink>
            {' '}
            <DcLink href={v.h?.mail} style={sx(v.n?.mail)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <rect width="20" height="16" x="2" y="4" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span style={{"flex":"1"}}>
                Email
              </span>
            </DcLink>
            {' '}
            <DcLink href={v.h?.mast} style={sx(v.n?.mast)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <rect width="7" height="7" x="3" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="3" rx="1" />
                <rect width="7" height="7" x="14" y="14" rx="1" />
                <rect width="7" height="7" x="3" y="14" rx="1" />
              </svg>
              Masters
              <span style={{"marginLeft":"auto","fontSize":"11px","color":"var(--t3, #8F8F8F)"}}>
                38
              </span>
            </DcLink>
            <div style={{"flex":"1","minHeight":"20px"}} />
            <button type="button" onClick={v.toggleTheme} title="Switch between dark and light mode" style={sx(`${v.n?.set ?? ""} width: 100%; border: 0; background: transparent; cursor: pointer; text-align: left; font: inherit`)}>
              {v.isDark ? (
                <>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                </>
              ) : null}
              {v.isLight ? (
                <>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                  </svg>
                </>
              ) : null}
              {v.themeLabel}
            </button>
            {' '}
            <DcLink href="#" style={sx(v.n?.set)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M20 7h-9" />
                <path d="M14 17H5" />
                <circle cx="17" cy="17" r="3" />
                <circle cx="7" cy="7" r="3" />
              </svg>
              {"Tools & Settings"}
            </DcLink>
            {' '}
            <DcLink href="#" style={sx(v.n?.help)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <path d="M12 17h.01" />
              </svg>
              {"Help & Support"}
            </DcLink>
            {' '}
            <button type="button" onClick={v.collapse} title="Collapse menu" style={{"display":"flex","alignItems":"center","gap":"10px","height":"36px","padding":"0 10px","borderRadius":"8px","background":"transparent","border":"0","color":"var(--t1, #EDEDED)","font":"inherit","cursor":"pointer","textAlign":"left"}}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" style={{"color":"var(--t2, #B5B5B5)"}}>
                <path d="M3 19V5" />
                <path d="m13 6-6 6 6 6" />
                <path d="M7 12h14" />
              </svg>
              Collapse
            </button>
          </nav>
        </>
      ) : null}
      </>
    );
  }
}

export default function Sidebar(props) {
  const theme = useTheme();
  return <SidebarView {...props} theme={theme} />;
}
