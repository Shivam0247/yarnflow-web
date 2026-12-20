/* eslint-disable */
// Sidebar — converted 1:1 from the YarnFlow design (Sidebar.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';

import CSS from './Sidebar.css?raw';

/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); let o = null; try { o = JSON.parse(window.localStorage.getItem('yf-sb-open') || 'null'); } catch (e) {} this.state = { open: Array.isArray(o) ? o : null, col: null }; }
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
  setCol(c, openGroup) { try { window.localStorage.setItem('yf-sb-col', c ? '1' : '0'); } catch (e) {} const st = { col: c }; if (openGroup) { const cur = (this.state.open || []).filter((x) => x !== openGroup).concat([openGroup]); st.open = cur; try { window.localStorage.setItem('yf-sb-open', JSON.stringify(cur)); } catch (e) {} } this.setState(st); }
  renderVals() {
    const active = ({ soe: 'so', soa: 'so', poe: 'po', poa: 'po' })[this.props.active] || (this.props.active ?? 'dash');
    const sfx = (this.props.theme ?? 'dark') === 'light' ? 'Light' : '';
    const L = (f) => (f === '#' ? '#' : f + sfx + '.dc.html');
    const top = 'display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 8px; font-size: 14px; color: var(--t1, #EDEDED); text-decoration: none;';
    const on = ' background: var(--s3, #2C2C2C); font-weight: 500;';
    const sub = 'display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: 7px; font-size: 13px; color: var(--t2, #B5B5B5); text-decoration: none;';
    const subOn = ' background: var(--s3, #2C2C2C); color: var(--t1, #EDEDED); font-weight: 500;';
    // the old FrmMain main menu, caption for caption and in the old order (&File, &Master, &Transaction, Account &Reports,
    // Inventor&y Report, Tool&s), keeping every entry the company used. A group is [key, caption, items] or, for an old
    // menu that opens a form straight away, [key, caption, null, page, kind, form code, active key].
    // An item is [caption, page (register / list), new-entry page, active key, kind, form code] (kind: what the page opens on).
    const SECS = [
      ['&File', 'file', [
        ['f-new', 'Create Company', null, 'Settings', 'set:new', 54, ''], ['f-open', 'Open Company', null, '', 'act:org', 55, ''], ['f-fy', 'Change Financial Year', null, '', 'act:org', 0, ''],
        ['f-user', 'User Managment', null, 'Settings', 'set:users', 56, 'set'], ['f-exit', 'Exit', null, '', 'act:exit', 57, '']]],
      ['&Master', 'mast', [
        ['m-acc', 'Accounts Details', [['Party Master', 'AccountMaster', '', 'acc', 'acc:All', 1], ['Delivery Party Master', 'AccountMaster', '', '', 'acc:Delivery parties', 59], ['Transport Master', 'TransporterMaster', '', 'trn', '', 60],
          ['Group Master', 'GroupMaster', '', 'grp', '', 61], ['Broker Master', 'MasterForm#brokers', '', '', '', 10], ['Party Group Master', 'MasterForm#party-groups', '', '', '', 11], ['Collection Person Master', 'MasterForm#collectors', '', '', '', 27],
          ['TDS/TCS Master', 'MasterForm#tds', '', '', '', 62], ['Block Party', 'MasterForm#block', '', '', '', 63], ['Party Opening Master', 'MasterForm#opening', '', '', '', 64], ['Vehical Master', 'MasterForm#vehicles', '', '', '', 65],
          ['Area Master', 'MasterForm#areas', '', '', '', 277], ['City Master', 'MasterForm#cities', '', '', '', 278], ['State Master', 'MasterForm#states', '', '', '', 279], ['Country Master', 'MasterForm#countries', '', '', '', 280],
          ['Item Opening Master', 'MasterForm#item-opening', '', '', '', 281], ['Sales Person Master', 'MasterForm#salesmen', '', '', '', 343], ['Proprietor / Partner Ration Master', 'MasterForm#partner-ratio', '', '', '', 360], ['Company Godown', 'MasterForm#company-godowns', '', '', '', 468]]],
        ['m-item', 'Items Details', [['Item Master', 'YarnMaster', '', 'yarn', '', 2], ['Item Group Master', 'MasterForm#item-groups', '', '', '', 5], ['Item Main Group Master', 'MasterForm#item-main-groups', '', '', '', 14],
          ['HSN Master', 'MasterForm#tax-slabs', '', '', '', 67], ['Unit Master', 'MasterForm#units', '', '', '', 6], ['Design Master', 'MasterForm#designs', '', '', '', 282], ['Brand Master', 'MasterForm#brands', '', '', '', 283]]],
        ['m-branch', 'Branch Details', [['Branch Master', 'MasterForm#branches', '', '', '', 41], ['Cost Center Master', 'MasterForm#cost-centers', '', '', '', 42]]],
        ['m-book', 'Book Master', null, 'MasterForm#books', '', 50, ''],
        ['m-inv', 'Inventory  Master', [['Merge Master', 'MasterForm#merges', '', '', '', 72], ['Lot Master', 'MasterForm#lots', '', '', '', 73], ['Twist Master', 'MasterForm#twists', '', '', '', 75], ['Grade Master', 'MasterForm#grades', '', '', '', 76]]],
        ['m-narr', 'Narration Master', null, 'MasterForm#narrations', '', 12, '']]],
      ['&Transaction', 'tx', [
        ['ord', 'Order', [['Sales Order Entry', 'SalesOrderList', 'SalesOrderEntry', 'so', '', 86], ['Sales Order Apporval', 'SalesOrderList', '', 'soa', 'ordHold', 87],
          ['Purchase Order Entry', 'PurchaseOrderList', 'PurchaseOrderEntry', 'po', '', 88], ['Purchase Order Apporval', 'PurchaseOrderList', '', 'poa', 'ordHold', 89]]],
        ['pur', 'Purchase', [['Purchase Bill', 'PurchaseBillList', 'PurchaseBill', 'pb', '', 16], ['Purchase Return Bill', 'PurchaseReturnList', 'PurchaseReturnEntry', 'pr', '', 17],
          ['General Purchase', 'GeneralPurchaseList', 'GeneralPurchaseEntry', 'gp', '', 51], ['Purchase Bill Import (Excel Base)', 'ImportBills', '', 'ib', '', 286]]],
        ['sales', 'Sale', [['Sale Bill', 'SaleBillList', 'Dispatch', 'disp', '', 18], ['Sale Return Bill', 'SaleReturnList', 'SaleReturnEntry', 'sr', '', 19],
          ['General Sale', 'GeneralSaleList', 'GeneralSaleEntry', 'gs', '', 52], ['Dispatch Schedule (Trading)', 'DispatchScheduleList', 'DispatchScheduleEntry', 'ds', '', 288]]],
        ['bank', 'Bank', [['Bank Receipt', 'ReceiptRegister', 'Payments', 'rc', 'r', 20], ['Bank Receipt Return', 'ReceiptReturnRegister', 'Payments', 'rr', 'rr', 22], ['Bank Receipt Reco Opening', 'Payments', '', '', 'ropn', 256],
          ['Bank Payment', 'PaymentRegister', 'Payments', 'py', 'p', 21], ['Bank Payment Return', 'Payments', '', '', 'pr', 23], ['Bank Payment Reco Opening', 'Payments', '', '', 'popn', 255],
          ['Bank Auto Reco (Excel)', 'BankReco', '', '', 'recoauto', 313], ['Payment Followup Entry', 'PaymentFollowup', '', 'payfl', '', 620]]],
        ['cash', 'Cash', [['Cash Receipt', 'Payments', '', '', 'cr', 24], ['Cash Payment', 'Payments', '', '', 'cp', 25]]],
        ['onacc', 'On Account', [['Bank Receipt', 'Payments', '', '', 'ron', 290], ['Bank Payment', 'Payments', '', '', 'pon', 291], ['Cash Receipt', 'Payments', '', '', 'cron', 292], ['Cash Payment', 'Payments', '', '', 'cpon', 293]]],
        ['jv', 'Journal Entries', [['Debit Note', 'DebitNoteList', 'DebitNoteEntry', 'dn', '', 28], ['Credit Note', 'CreditNoteList', 'CreditNoteEntry', 'cn', '', 29],
          ['Journal Voucher', 'JournalVoucherList', 'JournalVoucherEntry', 'jvo', '', 26], ['Auto DebitNote (Interest)', 'AutoDebitNote', '', 'adn', '', 322]]],
        ['t-adjm', 'Adjustment Module', null, 'AdjustmentModule', '', 294, 'adjm'],
        ['t-padj', 'Pending Bill Adjustment', null, 'PendingAdjustment', '', 453, 'padj']]],
      ['Account &Reports', 'rep', [
        ['r-final', 'Final Report', [['Trail Balance', 'FinalReport', '', 'ftb', 'final:tb', 110], ['Profit & Loss', 'FinalReport', '', 'fpl', 'final:pl', 111], ['Balance Sheet', 'FinalReport', '', 'fbs', 'final:bs', 112]]],
        ['r-ledger', 'Account Ledger', [['Ledger', 'Ledger', '', 'led', '', 114], ['Multiple Ledger', 'LedgerReports', '', 'lmul', 'lrep:multiple', 115], ['Group Wise Ledger', 'LedgerReports', '', 'lgrp', 'lrep:group', 116], ['Account Confirmation Ledger', 'LedgerReports', '', 'lcon', 'lrep:confirm', 117]]],
        ['r-reg', 'Registers', [['All Register', 'Registers', '', 'rall', 'reg:all', 300], ['Sales Purchase Register', 'Registers', '', 'rsp', 'reg:salpur', 119], ['Journals Register', 'Registers', '', 'rjv', 'reg:journal', 120], ['Bank Register', 'Registers', '', 'rbank', 'reg:bank', 121],
          ['Cash Register', 'Registers', '', 'rcash', 'reg:cash', 122], ['Interest Calucaulation Register', 'Registers', '', 'rint', 'reg:interest', 124], ['Bank CC/OD Report', 'Registers', '', 'rccod', 'reg:ccod', 125], ['Tds/Tcs Register', 'Registers', '', 'rtds', 'reg:tds', 126], ['Monthly/Yearly Register', 'Registers', '', 'rmon', 'reg:monthly', 362]]],
        ['r-gst', 'GST Register', [['All GST Register', 'Registers', '', 'rgst', 'reg:gst', 267]]],
        ['r-out', 'Outstanding', [['Outstanding', 'OutstandingReport', '', 'osr', '', 129], ['OutStanding Bill Wise', 'Registers', '', 'obill', 'reg:osbill', 130], ['FIFO Outstanding', 'Registers', '', 'ofifo', 'reg:osfifo', 131], ['FIFO Monthly Outstanding', 'Registers', '', 'ofifom', 'reg:osfifom', 259], ['Party Wise Summary', 'Registers', '', 'oparty', 'reg:osparty', 262], ['Aging Wise Outstanding', 'Registers', '', 'oaging', 'reg:osaging', 275]]],
        ['r-stock', 'Stock Ledger', [['Stock Ledger Item Wise', 'Registers', '', 'sledi', 'reg:stkled', 301], ['Item Group Wise Summary', 'Registers', '', 'sgrp', 'reg:stkgrp', 302], ['Tradding Stock', 'Registers', '', 'tstk', 'reg:trdstk', 590], ['Stock Pivot', 'Registers', '', 'spiv', 'reg:stkpivot', 137]]],
        ['r-breco', 'Bank Reconsilation', null, 'BankReco', '', 134, 'breco'],
        ['r-mis', 'MISReport', null, 'Registers', 'reg:mis', 138, 'mis']]],
      ['Inventor&y Report', 'inv', [
        ['ir-ord', 'Order Report', [['Purchase Order Register', 'Registers', '', 'ipor', 'reg:poreg', 264], ['Sales Order Register', 'Registers', '', 'isor', 'reg:soreg', 215]]],
        ['ir-trd', 'Trading Report', [['Purchase Pending Stock', 'PurchaseStock', '', 'pstk', '', 312]]]]],
      ['Tool&s', 'tools', [
        ['o-set', 'Setting', null, 'Settings', 'set:co', 0, ''], ['o-lock', 'Transaction Lock', null, 'TransactionLock', '', 0, 'tlock'], ['o-sms', 'SMS Template', null, 'WhatsApp', '', 339, ''],
        ['o-yend', 'Year End Process', null, 'YearEnd', '', 361, 'yend']]]
    ];
    // old user rights (FormPermission Show): a user with rights set sees only the menus given
    const rts = (() => { try { const a = window.YF_API; return a && a.session && a.user ? a.user.rights || null : null; } catch (e) { return null; } })();
    const canSee = (code) => !code || !rts || String(rts[code] || '').indexOf('S') >= 0;
    const owner = {};
    SECS.forEach(([, , groups]) => groups.forEach((gr) => { if (gr[2]) gr[2].forEach((it) => { if (it[3]) owner[it[3]] = gr[0]; }); else if (gr[6]) owner[gr[6]] = gr[0]; }));
    owner.pay = 'bank'; owner.soe = 'ord'; owner.poe = 'ord'; owner.disp = 'sales';
    const masterKeys = ['mast', 'acc', 'grp', 'yarn', 'trn'];
    // groups stay open as left (kept across screens); the group of the screen in use is always open
    const openSet = (this.state.open ?? []).concat(owner[active] && !(this.state.shut || []).includes(owner[active]) && !(this.state.open || []).includes(owner[active]) ? [owner[active]] : []);
    const off = sub + ' opacity: .5; cursor: default;';
    const LH = (page) => { if (!page) return '#'; const i = page.indexOf('#'); return i < 0 ? L(page) : L(page.slice(0, i)) + page.slice(i); };
    const pick = (kind) => {
      const put = (k, v, ev) => { try { window.localStorage.setItem(k, v); window.dispatchEvent(new CustomEvent(ev || k, { detail: v })); } catch (x) {} };
      if (!kind) return;
      if (kind === 'recoauto') return put('yf-reco-auto', '1');
      if (kind === 'act:org') { this.setState({ orgOpen: true }); return; }
      if (kind === 'act:exit') { try { const a = window.YF_API; if (a && a.session) a.logout(); } catch (x) {} return; }
      const pre = kind.slice(0, kind.indexOf(':') + 1); const m = kind.slice(pre.length);
      if (pre === 'reg:') return put('yf-reg', m); if (pre === 'lrep:') return put('yf-lrep', m); if (pre === 'final:') return put('yf-final', m);
      if (pre === 'set:') return put('yf-set-tab', m); if (pre === 'acc:') return put('yf-acc-type', m);
      if (kind === 'ordHold') return put('yf-ord-tab', 'Hold');
      put('yf-pay-kind', kind);
    };
    const tgl = (k) => () => { const cur = openSet.slice(); const i = cur.indexOf(k); const shut = (this.state.shut || []).filter((x) => x !== k); if (i >= 0) { cur.splice(i, 1); shut.push(k); } else cur.push(k); try { window.localStorage.setItem('yf-sb-open', JSON.stringify(cur)); } catch (e) {} this.setState({ open: cur, shut }); };
    const grpS = (hasActive, isOpen) => top + ' width: 100%; border: 0; background: transparent; cursor: pointer; text-align: left; font-family: inherit;' + (hasActive && !isOpen ? on : '');
    const secs = SECS.map(([title, ic, groups]) => ({
      t: title.replace('&', '').toUpperCase(),
      groups: groups.filter((gr) => gr[2] ? gr[2].some((it) => canSee(it[5])) : canSee(gr[5])).map((gr) => {
        const [k, label, items] = gr; const isOpen = openSet.indexOf(k) >= 0; const hasActive = owner[active] === k;
        const icons = { i_file: ic === 'file', i_mast: ic === 'mast', i_tx: ic === 'tx', i_rep: ic === 'rep', i_inv: ic === 'inv', i_tools: ic === 'tools' };
        if (!items) {
          const [, , , page, kind, , key] = gr;
          return { ...icons, leaf: true, grp: false, l: label, h: LH(page), s: top + (key && key === this.props.active ? on : ''), go: (e) => { if (!page && e) e.preventDefault(); pick(kind); }, o: false, c: '', t: () => {}, items: [] };
        }
        return { ...icons, leaf: false, grp: true, l: label, o: isOpen, h: '#', go: () => {}, s: grpS(hasActive, isOpen),
          c: 'flex: none; color: var(--t3, #8F8F8F); transition: transform .15s;' + (isOpen ? ' transform: rotate(90deg);' : ''), t: tgl(k),
          items: items.filter((it) => canSee(it[5])).map(([l, page, nPage, key, kind]) => {
            const act = kind && kind.indexOf('act:') === 0;
            // the list keeps its own view; a line with no register of its own opens its entry form on the form it is for
            const listKind = nPage ? (kind === 'ordHold' ? kind : '') : kind;
            return { l, h: LH(page), soon: false, tt: '',
              s: (page || act ? sub + (key && key === this.props.active ? subOn : '') : off) + ' flex: 1; min-width: 0;' + (act ? ' cursor: pointer;' : ''),
              go: (e) => { if (!page) { e.preventDefault(); } pick(listKind); },
              nw: !!nPage, nh: nPage ? L(nPage) : '#', nt: 'New ' + l.toLowerCase(), ngo: () => pick(kind && kind !== 'ordHold' ? kind : '') };
          }) };
      })
    })).filter((x) => x.groups.length > 0);
    const n = {
      dash: top + (active === 'dash' ? on : ''), desk: top + (active === 'desk' ? on : ''), appr: top + (active === 'appr' ? on : ''),
      mast: top + (masterKeys.indexOf(active) >= 0 ? on : ''), set: top + (active === 'set' ? on : ''), help: top,
      wa: top + (active === 'wa' ? on : ''), ewb: top + (active === 'ewb' ? on : ''), mail: top + (active === 'mail' ? on : ''), waBadge: 'font-size: 11px; color: var(--t3, #8F8F8F)'
    };
    const h = { ewb: L('EwayBills'), dash: L('Main'), desk: L('ManageDesk'), appr: L('Approvals'), mast: L('Masters'), wa: L('WhatsApp'), mail: L('Email'), set: L('Settings') };
    const col = !!this.state.col;
    const cb = 'width: 40px; height: 40px; display: grid; place-items: center; border-radius: 10px; border: 0; padding: 0; background: transparent; color: var(--t2, #B5B5B5); cursor: pointer; text-decoration: none;';
    const cOn = ' background: var(--s3, #2C2C2C); color: var(--t1, #EDEDED);';
    const c = { btn: cb, dash: cb + (active === 'dash' ? cOn : ''), mast: cb + (masterKeys.indexOf(active) >= 0 ? cOn : ''), wa: cb + (active === 'wa' ? cOn : ''), mail: cb + (active === 'mail' ? cOn : '') };
    ['sales', 'pur', 'bank', 'jv'].forEach((k) => { c[k] = cb + (owner[active] === k ? cOn : ''); c[k + 'Go'] = () => this.setCol(false, k); });
    // the rail's report buttons open the old report groups
    [['acc', 'r-ledger'], ['inv', 'r-stock'], ['rep', 'r-reg']].forEach(([k, grp]) => { c[k] = cb + (owner[active] === grp ? cOn : ''); c[k + 'Go'] = () => this.setCol(false, grp); });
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
    return { org, secs, n, h, c, waN: '', col, exp: !col, collapse: () => this.setCol(true), expand: () => this.setCol(false), isLight, isDark: !isLight, themeLabel: isLight ? 'Dark mode' : 'Light mode', toggleTheme: () => this.toggleTheme() };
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
            <button type="button" onClick={v.c?.salesGo} title="Sale" aria-label="Sale" style={sx(v.c?.sales)}>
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
            <button type="button" onClick={v.c?.bankGo} title="Bank" aria-label="Bank" style={sx(v.c?.bank)}>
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
            <button type="button" onClick={v.c?.jvGo} title="Journal Entries" aria-label="Journal Entries" style={sx(v.c?.jv)}>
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
            <button type="button" onClick={v.c?.accGo} title="Account Ledger" aria-label="Account Ledger" style={sx(v.c?.acc)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.invGo} title="Stock" aria-label="Stock" style={sx(v.c?.inv)}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m7.5 4.27 9 5.15" />
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
            </button>
            {' '}
            <button type="button" onClick={v.c?.repGo} title="Registers" aria-label="Registers" style={sx(v.c?.rep)}>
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
            {' '}
            <DcLink href={v.h?.ewb} style={sx(v.n?.ewb)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                <path d="m9 15 2 2 4-4" />
              </svg>
              E-Invoice
            </DcLink>
            {' '}
            <DcLink href={v.h?.wa} style={sx(v.n?.wa)}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
                <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
              </svg>
              <span style={{"flex":"1"}}>
                Whats App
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
            {(v.secs || []).map((sec, $index) => (
              <Fragment key={$index}>
                <div style={{"fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px"}}>
                  {sec?.t}
                </div>
                {(sec?.groups || []).map((g, $index) => (
                  <Fragment key={$index}>
                    {g?.leaf ? (
                      <>
                        <DcLink href={g?.h} style={sx(g?.s)} onClick={g?.go}>
                          {g?.i_file ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                                <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_mast ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <rect width="7" height="7" x="3" y="3" rx="1" />
                                <rect width="7" height="7" x="14" y="3" rx="1" />
                                <rect width="7" height="7" x="14" y="14" rx="1" />
                                <rect width="7" height="7" x="3" y="14" rx="1" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_tx ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M17 3 21 7 17 11" />
                                <path d="M21 7H9" />
                                <path d="M7 21 3 17 7 13" />
                                <path d="M3 17h12" />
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
                          {g?.i_inv ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M21 8 12 3 3 8v8l9 5 9-5Z" />
                                <path d="m3 8 9 5 9-5" />
                                <path d="M12 13v8" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_tools ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                              </svg>
                            </>
                          ) : null}
                          <span style={{"flex":"1"}}>
                            {g?.l}
                          </span>
                        </DcLink>
                      </>
                    ) : null}
                    {' '}
                    {g?.grp ? (
                      <>
                        <button type="button" style={sx(g?.s)} onClick={g?.t} aria-expanded={g?.o}>
                          {g?.i_file ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                                <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_mast ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <rect width="7" height="7" x="3" y="3" rx="1" />
                                <rect width="7" height="7" x="14" y="3" rx="1" />
                                <rect width="7" height="7" x="14" y="14" rx="1" />
                                <rect width="7" height="7" x="3" y="14" rx="1" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_tx ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M17 3 21 7 17 11" />
                                <path d="M21 7H9" />
                                <path d="M7 21 3 17 7 13" />
                                <path d="M3 17h12" />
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
                          {g?.i_inv ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M21 8 12 3 3 8v8l9 5 9-5Z" />
                                <path d="m3 8 9 5 9-5" />
                                <path d="M12 13v8" />
                              </svg>
                            </>
                          ) : null}
                          {g?.i_tools ? (
                            <>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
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
                      </>
                    ) : null}
                  </Fragment>
                ))}
              </Fragment>
            ))}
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
