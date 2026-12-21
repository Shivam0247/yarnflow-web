/* eslint-disable */
// Sidebar — converted 1:1 from the YarnFlow design (Sidebar.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';

import CSS from './Sidebar.css?raw';

/* ----- screen logic (same as the design) ----- */
class Component extends DCLogic {
  constructor(p) { super(p); let o = null, ss = null; try { o = JSON.parse(window.localStorage.getItem('yf-sb-open') || 'null'); ss = JSON.parse(window.localStorage.getItem('yf-sb-secs') || 'null'); } catch (e) {} this.state = { open: Array.isArray(o) ? o : null, secShut: Array.isArray(ss) ? ss : [], col: null }; }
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
          ['General Purchase', 'GeneralPurchaseList', 'GeneralPurchaseEntry', 'gp', '', 51], ['General Purchase Return', 'GeneralPurchaseReturnList', 'GeneralPurchaseReturnEntry', 'gpr', '', 92], ['Purchase Bill Import (Excel Base)', 'ImportBills', '', 'ib', '', 286]]],
        ['sales', 'Sale', [['Sale Bill', 'SaleBillList', 'Dispatch', 'disp', '', 18], ['Sale Return Bill', 'SaleReturnList', 'SaleReturnEntry', 'sr', '', 19],
          ['General Sale', 'GeneralSaleList', 'GeneralSaleEntry', 'gs', '', 52], ['General Sale Return', 'GeneralSaleReturnList', 'GeneralSaleReturnEntry', 'gsr', '', 526], ['Dispatch Schedule (Trading)', 'DispatchScheduleList', 'DispatchScheduleEntry', 'ds', '', 288]]],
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
        ['r-stock', 'Stock Ledger', [['Stock Ledger Item Wise', 'Registers', '', 'sledi', 'reg:stkled', 301], ['Item Group Wise Summary', 'Registers', '', 'sgrp', 'reg:stkgrp', 302], ['Tradding Stock', 'PurchaseStockList', '', 'tstk', '', 590], ['Stock Pivot', 'Registers', '', 'spiv', 'reg:stkpivot', 137]]],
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
    // menu icons: one drawing per menu and sub-menu, as path data (lucide shapes; circles and boxes drawn as paths)
    const Cc = (x, y, r) => 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0';
    const Rr = (x, y, w, h, r) => { r = r === undefined ? 2 : r; return 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + (r ? 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r : '') + 'v' + (h - 2 * r) + (r ? 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r : '') + 'h' + -(w - 2 * r) + (r ? 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r : '') + 'v' + -(h - 2 * r) + (r ? 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r : '') + 'z'; };
    const FILE = 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4';
    const CAL = 'M8 2v4M16 2v4' + Rr(3, 4, 18, 18) + 'M3 10h18';
    const BLD = 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18ZM6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4';
    const USERS = 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' + Cc(9, 7, 4) + 'M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75';
    const PKG = 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73ZM12 22V12M3.3 7l8.7 5 8.7-5M7.5 4.27l9 5.15';
    const TAG = 'M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.41l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z' + Cc(7.5, 7.5, 0.5);
    const SCALE = 'M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2';
    const LIST = 'M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13';
    const RECEIPT = 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1ZM16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11';
    const BANK = 'M10 18v-7M11.12 2.2a2 2 0 0 1 1.76 0l7.87 3.9A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.25-.93zM14 18v-7M18 18v-7M3 22h18M6 18v-7';
    const CLIPL = Rr(8, 2, 8, 4, 1) + 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01';
    const CLIPC = Rr(8, 2, 8, 4, 1) + 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 14l2 2 4-4';
    const SHEET = Rr(3, 3, 18, 18) + 'M3 9h18M3 15h18M9 9v12M15 9v12';
    const CLOCKA = Cc(12, 13, 8) + 'M12 9v4l2 2M5 3 2 6M22 6l-3-3';
    const TREND = 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6';
    const IN = 'M17 7 7 17M17 17H7V7', OUT = 'M7 7h10v10M7 17 17 7';
    const UNDO = 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11';
    const FLAG = 'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.33 2q2 0 3.67-.8a1 1 0 0 1 1.6.8v11a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a8 8 0 0 0-4 1';
    const NOTE = 'M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4M2 6h4M2 10h4M2 14h4M2 18h4M21.38 5.63a1 1 0 0 0-3-3l-5 5a2 2 0 0 0-.5.86l-.84 2.87a.5.5 0 0 0 .62.62l2.87-.84a2 2 0 0 0 .86-.5z';
    const BOOKO = 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z';
    const BARS = 'M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3';
    const GRID4 = Rr(3, 3, 7, 7, 1) + Rr(14, 3, 7, 7, 1) + Rr(14, 14, 7, 7, 1) + Rr(3, 14, 7, 7, 1);
    const IC = {
      // sections
      file: FILE, mast: GRID4, tx: 'M17 3 21 7 17 11M21 7H9M7 21 3 17 7 13M3 17h12', rep: BARS, inv: PKG, tools: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
      // File
      'Create Company': Rr(3, 3, 18, 18) + 'M12 8v8M8 12h8', 'Open Company': BLD, 'Change Financial Year': CAL, 'User Managment': 'M2 21v-2a4 4 0 0 1 4-4h4' + Cc(9, 7, 4) + Cc(18, 16, 3) + 'M18 11v2M18 19v2M13 16h2M21 16h2', Exit: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
      // Master
      'Accounts Details': USERS, 'Items Details': PKG, 'Branch Details': 'M6 3v12' + Cc(18, 6, 3) + Cc(6, 18, 3) + 'M18 9a9 9 0 0 1-9 9', 'Book Master': 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
      'Inventory  Master': 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83ZM2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
      'Narration Master': 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5',
      'Party Master': 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' + Cc(12, 7, 4), 'Delivery Party Master': 'M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0' + Cc(12, 10, 3),
      'Transport Master': 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14' + Cc(17, 18, 2) + Cc(7, 18, 2),
      'Group Master': 'M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1ZM20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1ZM3 5a2 2 0 0 0 2 2h3M3 3v13a2 2 0 0 0 2 2h3',
      'Broker Master': 'M11 17l2 2a1 1 0 1 0 3-3M14 14l2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4M21 3l1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8',
      'Party Group Master': USERS, 'Collection Person Master': Cc(8, 8, 6) + 'M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82', 'TDS/TCS Master': 'M19 5 5 19' + Cc(6.5, 6.5, 2.5) + Cc(17.5, 17.5, 2.5),
      'Block Party': Cc(12, 12, 10) + 'M4.9 4.9l14.2 14.2', 'Party Opening Master': SCALE, 'Vehical Master': 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6' + Cc(7, 17, 2) + Cc(17, 17, 2),
      'Area Master': 'M14.1 5.9 9.9 3.1a2 2 0 0 0-1.8 0L3.6 5.3A1 1 0 0 0 3 6.2v13.5a1 1 0 0 0 1.4.9l4.7-2.4a2 2 0 0 1 1.8 0l4.2 2.8a2 2 0 0 0 1.8 0l4.5-2.2a1 1 0 0 0 .6-.9V4.3a1 1 0 0 0-1.4-.9l-4.7 2.4a2 2 0 0 1-1.8 0ZM15 5.8v15M9 3.2v15',
      'City Master': BLD, 'State Master': FLAG, 'Country Master': Cc(12, 12, 10) + 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20', 'Item Opening Master': 'M21 8v13H3V8M1 3h22v5H1zM10 12h4',
      'Sales Person Master': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' + Cc(9, 7, 4) + 'M16 11l2 2 4-4', 'Proprietor / Partner Ration Master': 'M21 12c.55 0 1-.45.97-1a10 10 0 0 0-9-9c-.55-.04-1 .41-1 .96v8a1 1 0 0 0 1 1ZM21.2 15.9A10 10 0 1 1 8 2.8',
      'Company Godown': 'M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35ZM6 18h12M6 14h12' + Rr(6, 10, 12, 12, 0),
      'Item Master': PKG, 'Item Group Master': 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83ZM2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12',
      'Item Main Group Master': GRID4, 'HSN Master': 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18', 'Unit Master': 'M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0ZM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2',
      'Design Master': 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z' + Cc(13.5, 6.5, 0.5) + Cc(17.5, 10.5, 0.5) + Cc(6.5, 12.5, 0.5) + Cc(8.5, 7.5, 0.5),
      'Brand Master': 'M15.48 12.89 17 21.47a.5.5 0 0 1-.81.47l-3.6-2.7a1 1 0 0 0-1.19 0l-3.6 2.7a.5.5 0 0 1-.81-.47l1.51-8.58' + Cc(12, 8, 6),
      'Branch Master': BLD, 'Cost Center Master': Cc(12, 12, 10) + Cc(12, 12, 6) + Cc(12, 12, 2), 'Merge Master': Cc(18, 18, 3) + Cc(6, 6, 3) + 'M6 21V9a9 9 0 0 0 9 9', 'Lot Master': TAG,
      'Twist Master': 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
      'Grade Master': 'M11.53 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .3-.9l5.16-.76a2.12 2.12 0 0 0 1.6-1.16z',
      // Transaction
      Order: CLIPL, Purchase: Cc(8, 21, 1) + Cc(19, 21, 1) + 'M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12', Sale: TAG, Bank: BANK,
      Cash: Rr(2, 6, 20, 12) + Cc(12, 12, 2) + 'M6 12h.01M18 12h.01', 'On Account': 'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4',
      'Journal Entries': NOTE, 'Adjustment Module': 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
      'Pending Bill Adjustment': 'M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2',
      'Sales Order Entry': CLIPL, 'Sales Order Apporval': CLIPC, 'Purchase Order Entry': CLIPL, 'Purchase Order Apporval': CLIPC,
      'Purchase Bill': RECEIPT, 'Purchase Return Bill': UNDO, 'General Purchase': FILE + 'M10 9H8M16 13H8M16 17H8', 'General Purchase Return': FILE + 'M9 15l-2-2 2-2M7 13h6a2 2 0 0 0 0-4h-1', 'Purchase Bill Import (Excel Base)': 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
      'Sale Bill': RECEIPT, 'Sale Return Bill': UNDO, 'General Sale': FILE + 'M10 9H8M16 13H8M16 17H8', 'General Sale Return': FILE + 'M9 15l-2-2 2-2M7 13h6a2 2 0 0 0 0-4h-1', 'Dispatch Schedule (Trading)': 'M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5M16 2v4M8 2v4M3 10h5M17.5 17.5 16 16.3V14' + Cc(16, 16, 6),
      'Bank Receipt': IN, 'Bank Receipt Return': UNDO, 'Bank Receipt Reco Opening': FLAG, 'Bank Payment': OUT, 'Bank Payment Return': 'M15 14l5-5-5-5M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13', 'Bank Payment Reco Opening': FLAG,
      'Bank Auto Reco (Excel)': SHEET, 'Payment Followup Entry': 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
      'Cash Receipt': IN, 'Cash Payment': OUT, 'Debit Note': Cc(12, 12, 10) + 'M8 12h8', 'Credit Note': Cc(12, 12, 10) + 'M8 12h8M12 8v8', 'Journal Voucher': NOTE,
      'Auto DebitNote (Interest)': Rr(4, 2, 16, 20) + 'M8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01',
      // Account Reports
      'Final Report': SCALE, 'Account Ledger': BOOKO, Registers: LIST, 'GST Register': RECEIPT, Outstanding: CLOCKA, 'Stock Ledger': PKG,
      'Bank Reconsilation': 'M18 6 7 17l-5-5M22 10l-7.5 7.5L13 16', MISReport: BARS,
      'Trail Balance': SCALE, 'Profit & Loss': TREND, 'Balance Sheet': SHEET, Ledger: BOOKO, 'Multiple Ledger': 'M2 6h4M2 10h4M2 14h4M2 18h4' + Rr(4, 2, 16, 20) + 'M16 2v20',
      'Group Wise Ledger': USERS, 'Account Confirmation Ledger': 'M16 2v4M8 2v4' + Rr(3, 4, 18, 18) + 'M9 16l2 2 4-4',
      'All Register': LIST, 'Sales Purchase Register': 'M16 3h5v5M8 3H3v5M12 22v-8.3a4 4 0 0 0-1.17-2.83L3 3M15 9l6-6', 'Journals Register': NOTE, 'Bank Register': BANK, 'Cash Register': Rr(2, 6, 20, 12) + Cc(12, 12, 2),
      'Interest Calucaulation Register': 'M19 5 5 19' + Cc(6.5, 6.5, 2.5) + Cc(17.5, 17.5, 2.5), 'Bank CC/OD Report': Rr(2, 5, 20, 14) + 'M2 10h20', 'Tds/Tcs Register': 'M19 5 5 19' + Cc(6.5, 6.5, 2.5) + Cc(17.5, 17.5, 2.5), 'Monthly/Yearly Register': CAL,
      'All GST Register': RECEIPT, 'OutStanding Bill Wise': RECEIPT, 'FIFO Outstanding': 'M3 6h18M7 12h10M10 18h4', 'FIFO Monthly Outstanding': CAL, 'Party Wise Summary': USERS, 'Aging Wise Outstanding': CLOCKA,
      'Stock Ledger Item Wise': PKG, 'Item Group Wise Summary': GRID4, 'Tradding Stock': TREND, 'Stock Pivot': Rr(3, 3, 18, 18) + 'M3 9h18M9 21V9',
      'Order Report': CLIPL, 'Trading Report': TREND, 'Purchase Order Register': CLIPL, 'Sales Order Register': CLIPC, 'Purchase Pending Stock': 'M21 8v13H3V8M1 3h22v5H1zM10 12h4',
      // Tools
      Setting: Cc(12, 12, 3) + 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
      'Transaction Lock': Rr(3, 11, 18, 11) + 'M7 11V7a5 5 0 0 1 10 0v4', 'SMS Template': Rr(5, 2, 14, 20) + 'M12 18h.01', 'Year End Process': CAL + 'M9 16l2 2 4-4'
    };
    const ico = (l, dflt) => IC[l] || IC[dflt] || LIST;
    // a section folds as a whole (FILE, MASTER, TRANSACTION …); which are folded is kept across screens
    const secShut = this.state.secShut || [];
    const secTgl = (k) => () => { const cur = secShut.indexOf(k) >= 0 ? secShut.filter((x) => x !== k) : secShut.concat([k]); try { window.localStorage.setItem('yf-sb-secs', JSON.stringify(cur)); } catch (e) {} this.setState({ secShut: cur }); };
    const secs = SECS.map(([title, ic, groups]) => ({
      t: title.replace('&', '').toUpperCase(), ip: ico(ic), so: secShut.indexOf(ic) < 0, st: secTgl(ic),
      sc: 'flex: none; color: var(--t3, #8F8F8F); transition: transform .15s;' + (secShut.indexOf(ic) < 0 ? ' transform: rotate(90deg);' : ''),
      groups: groups.filter((gr) => gr[2] ? gr[2].some((it) => canSee(it[5])) : canSee(gr[5])).map((gr) => {
        const [k, label, items] = gr; const isOpen = openSet.indexOf(k) >= 0; const hasActive = owner[active] === k;
        const icons = { ip: ico(label, ic) };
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
            return { l, ip: ico(l, k), h: LH(page), soon: false, tt: '',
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
                <button type="button" onClick={sec?.st} aria-expanded={sec?.so} style={{"display":"flex","alignItems":"center","gap":"8px","width":"100%","border":"0","background":"transparent","cursor":"pointer","fontFamily":"inherit","fontSize":"11px","fontWeight":"600","letterSpacing":".06em","color":"var(--t3, #8F8F8F)","padding":"14px 10px 4px","textAlign":"left"}}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                    <path d={sec?.ip} />
                  </svg>
                  <span style={{"flex":"1"}}>
                    {sec?.t}
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true" style={sx(sec?.sc)}>
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
                {' '}
                {sec?.so ? (
                  <>
                    {(sec?.groups || []).map((g, $index) => (
                      <Fragment key={$index}>
                        {g?.leaf ? (
                          <>
                            <DcLink href={g?.h} style={sx(g?.s)} onClick={g?.go}>
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d={g?.ip} />
                              </svg>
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
                              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t2, #B5B5B5)"}}>
                                <path d={g?.ip} />
                              </svg>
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
                                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{"flex":"none","color":"var(--t3, #8F8F8F)"}}>
                                            <path d={x?.ip} />
                                          </svg>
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
                  </>
                ) : null}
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
