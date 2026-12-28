/* eslint-disable */
// Settings — converted 1:1 from the YarnFlow design (Settings.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, sx } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import Sidebar from '@/components/Sidebar/Sidebar';



/* ----- screen logic (same as the design) ----- */
const CO = [['name', 'Company Name'], ['shortName', 'Short Name'], ['legalName', 'Legal Name'], ['gstin', 'GST No.'], ['pan', 'PAN No.'], ['phone', 'Phone'], ['address1', 'Address 1'], ['address2', 'Address 2'], ['city', 'City'],
  ['state', 'State'], ['stateCode', 'State Code'], ['pincode', 'Pincode'], ['email', 'Email'], ['bankName', 'Bank Name'], ['bankAccountNo', 'Bank A/c No.'], ['ifsc', 'IFSC'], ['poApprovalLimit', 'PO approval limit'], ['ewbThreshold', 'E-way bill above (Rs)'],
  // the old ValuesMst 23 / 24: kg left at which a sauda line closes by itself after a dispatch / bill (0 = never; all companies of the business)
  ['saleAutoCloseQty', 'Sales Soda Auto Close Qty (kg)'], ['purAutoCloseQty', 'Purchase Soda Auto Close Qty (kg)'],
  // the old ValuesMst 50 "Sales Lock Qty?": kg a dispatch schedule may go over the Yarn order's pending (not for an admin); empty = never over
  ['saleLockQty', 'Sales Lock Qty (kg)']];
const RC = [['show', 'Show'], ['add', 'Add'], ['edit', 'Edit'], ['delete', 'Delete'], ['print', 'Print'], ['approve', 'Approve']];
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { tab: 'co', co: {}, newCo: { name: '', fyLabel: '' }, users: [], uid: null, uf: null, rights: null, q: '', fys: [], fyNew: '', note: '', err: false }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  componentDidMount() {
    let t = ''; try { t = window.localStorage.getItem('yf-set-tab') || ''; } catch (e) {}
    this._key = (e) => { if (e.key === 'F2' && this.state.tab === 'users') { e.preventDefault(); this.saveUser(); } };
    // the menu (File → Create Company / User Managment, Tools → Setting) opens its tab, also when this screen is open
    this._tab = (e) => { const v = (e && e.detail) || ''; if (v && v !== this.state.tab) this.go(v); };
    try { window.addEventListener('keydown', this._key); window.addEventListener('yf-set-tab', this._tab); } catch (e) {}
    this.go(t || 'co');
  }
  componentWillUnmount() { try { window.removeEventListener('keydown', this._key); window.removeEventListener('yf-set-tab', this._tab); } catch (e) {} }
  say(note, err) { this.setState({ note, err: !!err }); }
  async go(tab) {
    try { window.localStorage.setItem('yf-set-tab', tab); } catch (e) {}
    this.setState({ tab, note: '' }); const api = this.api(); if (!api) return;
    try {
      if (tab === 'co') { const c = await api.get('/company'); const co = {}; CO.forEach(([k]) => { co[k] = c[k] == null ? '' : String(c[k]); }); this.setState({ co }); }
      if (tab === 'users') this.setState({ users: await api.get('/users') });
      if (tab === 'fy') { const c = await api.get('/company/financial-years').catch(() => null); this.setState({ fys: (c && (c.rows || c)) || ((api.user.companies.find((x) => x.id === api.session.companyId) || {}).financialYears || []) }); }
    } catch (e) { this.say(api.message(e), true); }
  }
  async saveCo() {
    const api = this.api(); if (!api) return; const st = this.state;
    try {
      if (st.tab === 'new') { const nc = st.newCo; if (!nc.name.trim()) return this.say('Enter the company name', true);
        const body = { ...nc, fyLabel: nc.fyLabel || ((api.user.companies.find((x) => x.id === api.session.companyId) || { financialYears: [{ label: '' }] }).financialYears[0] || {}).label };
        Object.keys(body).forEach((k) => { if (body[k] === '') delete body[k]; });
        const r = await api.post('/companies', body); this.say('Company created: ' + r.name + ' — sign out and in again to open it'); return; }
      const body = {}; Object.keys(st.co).forEach((k) => { if (st.co[k] !== '') body[k] = st.co[k]; else if (k !== 'name') body[k] = null; });
      ['poApprovalLimit', 'ewbThreshold'].forEach((k) => { if (body[k] != null) body[k] = Number(body[k]); else delete body[k]; });
      ['saleAutoCloseQty', 'purAutoCloseQty'].forEach((k) => { body[k] = body[k] == null ? 0 : Number(body[k]); });
      if (body.saleLockQty != null) body.saleLockQty = Number(body.saleLockQty);
      await api.patch('/company', body); this.say('Save Successfully...');
    } catch (e) { this.say(api.message(e), true); }
  }
  async pickUser(u) {
    const api = this.api(); if (!api) return;
    const uf = u ? { id: u.id, name: u.name, email: u.email, mobile: u.mobile || '', role: u.role, active: !!u.isActive, pw: '', companyIds: (u.companyIds || []).slice() }
      : { id: null, name: '', email: '', mobile: '', role: 'ACCOUNTANT', active: true, pw: '', companyIds: [api.session.companyId] };
    this.setState({ uid: u ? u.id : 'new', uf, rights: null, q: '', note: '' });
    try { const r = u ? await api.get('/users/' + u.id + '/rights') : { set: false, forms: (await api.get('/users/' + this.state.users[0].id + '/rights')).forms.map((f) => ({ ...f, show: false, add: false, edit: false, delete: false, print: false, approve: false })) };
      this.setState({ rights: r }); } catch (e) { this.say(api.message(e), true); }
  }
  async saveUser() {
    const api = this.api(); const st = this.state; const uf = st.uf; if (!api || !uf) return;
    if (!uf.name.trim()) return this.say('Please Enter User Name', true);
    if (!uf.id && uf.pw.length < 8) return this.say('Password must be at least 8 characters', true);
    try {
      const body = { name: uf.name.trim(), email: uf.email.trim(), mobile: uf.mobile.trim() || null, role: uf.role, isActive: uf.active, companyIds: uf.companyIds };
      if (uf.pw) body.password = uf.pw;
      const u = uf.id ? await api.patch('/users/' + uf.id, body) : await api.post('/users', body);
      if (st.rights) await api.put('/users/' + u.id + '/rights', { forms: st.rights.forms.map((f) => ({ id: f.id, show: f.show, add: f.add, edit: f.edit, delete: f.delete, print: f.print, approve: f.approve })) });
      const users = await api.get('/users'); this.setState({ users }); await this.pickUser(users.find((x) => x.id === u.id)); this.say('Save Successfully...');
    } catch (e) { this.say(api.message(e), true); }
  }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const api = this.api();
    const T = [['co', 'Company Master'], ['new', 'Create Company'], ['users', 'User Managment'], ['fy', 'Financial Year']];
    const isCo = st.tab === 'co' || st.tab === 'new';
    const coSrc = st.tab === 'new' ? st.newCo : st.co;
    const coList = st.tab === 'new' ? [['name', 'Company Name'], ['shortName', 'Short Name'], ['legalName', 'Legal Name'], ['gstin', 'GST No.'], ['pan', 'PAN No.'], ['address1', 'Address 1'], ['city', 'City'], ['state', 'State'], ['stateCode', 'State Code'], ['pincode', 'Pincode'], ['phone', 'Phone'], ['email', 'Email'], ['fyLabel', 'First year (e.g. 26-27)']] : CO;
    const uf = st.uf; const R = st.rights;
    const q = String(st.q || '').toLowerCase();
    const allCos = api ? api.user.companies : [{ id: 1, name: 'SHREE UMIYA YARN PVT.LTD' }];
    const setUf = (k, v) => this.setState({ uf: { ...this.state.uf, [k]: v } });
    const setF = (id, k) => () => this.setState({ rights: { ...this.state.rights, forms: this.state.rights.forms.map((f) => f.id === id ? { ...f, [k]: !f[k] } : f) } });
    const vis = R ? R.forms.filter((f) => !q || (f.name + ' ' + f.type).toLowerCase().indexOf(q) >= 0) : [];
    return {
      theme, tabTitle: (T.find((t) => t[0] === st.tab) || T[0])[1],
      tabs: T.map(([k, l]) => ({ l, cls: st.tab === k ? 'btn pr' : 'btn', go: () => this.go(k) })),
      isCo, isUsers: st.tab === 'users', isFy: st.tab === 'fy',
      coHint: st.tab === 'new' ? 'A new company of this group, with its first financial year; masters are shared with the group.' : 'The company you are working in — name, address, GST and bank details used on every print.',
      coBtn: st.tab === 'new' ? 'Create Company' : 'Save',
      coFields: coList.map(([k, l]) => ({ l, v: coSrc[k] || '', on: (e) => { const v = e.target.value; if (this.state.tab === 'new') this.setState({ newCo: { ...this.state.newCo, [k]: v } }); else this.setState({ co: { ...this.state.co, [k]: v } }); } })),
      coSave: () => this.saveCo(),
      users: st.users.map((u) => ({ name: u.name, sub: u.email + (u.lastLoginAt ? ' · last in ' + this.dmy(u.lastLoginAt) : ''), tag: u.isActive ? (u.role === 'ADMIN' ? 'Admin' : 'Active') : 'Off', tagCls: u.isActive ? 'tag t-green' : 'tag', st: 'cursor: pointer;' + (st.uid === u.id ? ' background: var(--s3, #2C2C2C)' : ''), pick: () => this.pickUser(u) })),
      newUser: () => this.pickUser(null), hasU: !!uf,
      uf: uf ? { title: uf.id ? 'User: ' + uf.name : 'New user', name: uf.name, email: uf.email, mobile: uf.mobile, role: uf.role, active: uf.active, pw: uf.pw, pwL: uf.id ? 'New password (blank = keep)' : 'Password',
        setName: (e) => setUf('name', e.target.value), setEmail: (e) => setUf('email', e.target.value), setMobile: (e) => setUf('mobile', e.target.value), setRole: (e) => setUf('role', e.target.value), setPw: (e) => setUf('pw', e.target.value), togActive: () => setUf('active', !uf.active),
        cos: allCos.map((c) => ({ name: c.name, on: uf.companyIds.indexOf(c.id) >= 0, tog: () => setUf('companyIds', uf.companyIds.indexOf(c.id) >= 0 ? uf.companyIds.filter((x) => x !== c.id) : uf.companyIds.concat(c.id)) })),
        rightsHint: uf.role === 'ADMIN' ? 'An admin has every right' : R && !R.set ? 'No rights set yet — the user works by role until saved' : 'Old FormPermission: Show / Add / Edit / Delete / Print / Approve per menu',
        copyList: st.users.filter((u) => u.id !== uf.id).map((u) => ({ v: String(u.id), l: u.name })),
        copyFrom: async (e) => { const id = e.target.value; if (!id || !api) return; try { const r = await api.get('/users/' + id + '/rights'); this.setState({ rights: { ...r, set: true } }); this.say('Rights copied — press Save'); } catch (er) { this.say(api.message(er), true); } },
        q: st.q, setQ: (e) => this.setState({ q: e.target.value }),
        cols: RC.map(([k, l]) => ({ l, all: () => { if (!R) return; const on = !vis.every((f) => f[k]); const ids = new Set(vis.map((f) => f.id)); this.setState({ rights: { ...R, forms: R.forms.map((f) => ids.has(f.id) ? { ...f, [k]: on } : f) } }); } })),
        forms: vis.map((f) => ({ name: f.name, type: f.type, boxes: RC.map(([k, l]) => ({ l: l + ' ' + f.name, on: !!f[k], tog: setF(f.id, k) })) })),
        save: () => this.saveUser(), cancel: () => this.setState({ uf: null, uid: null, rights: null }) } : {},
      fys: (st.fys || []).map((y) => ({ label: y.label, from: this.dmy(y.startDate), to: this.dmy(y.endDate), st: y.isLocked ? 'Year end done (locked)' : 'Open', cls: y.isLocked ? 'tag' : 'tag t-green' })),
      fyNew: st.fyNew, setFyNew: (e) => this.setState({ fyNew: e.target.value }),
      addFy: async () => { if (!api) return; try { await api.post('/company/financial-years', { label: st.fyNew.trim() }); this.say('Financial year ' + st.fyNew + ' added — sign out and in again to open it'); this.setState({ fyNew: '' }); this.go('fy'); } catch (e) { this.say(api.message(e), true); } },
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted'
    };
  }
}

/* ----- view ----- */
class SettingsView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <style>
        {"*{box-sizing:border-box} body{margin:0;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased} .dark{--bg:#141414;--sb:#1B1B1B;--s1:#1E1E1E;--s2:#262626;--s3:#2E2E2E;--bd:#262626;--bd2:#383838;--t1:#EDEDED;--t2:#B5B5B5;--t3:#8F8F8F;--ib:#F5F5F5;--it:#171717;--pop:#1E1E1E;color-scheme:dark} .light{--bg:#F4F3F0;--sb:#ECEBE7;--s1:#EEEDE9;--s2:#E7E6E1;--s3:#DEDCD6;--bd:#E1DFD9;--bd2:#D2CFC8;--t1:#1C1B19;--t2:#4A4844;--t3:#625F59;--ib:#1C1B19;--it:#FFFFFF;--pop:#FAF9F7;color-scheme:light} .app{display:flex;height:100vh;overflow:hidden;background:var(--bg);color:var(--t1)} a{color:inherit;text-decoration:none} button,input,select,textarea{font:inherit;color:inherit} .sbw{flex:0 0 236px;height:100%;overflow-y:auto;background:var(--sb);border-right:1px solid var(--bd)} .main{flex:1 1 auto;min-width:0;height:100%;display:flex;flex-direction:column;overflow:hidden} .main>*{flex:none} .hdr{display:flex;align-items:center;gap:8px;min-height:56px;padding:10px 20px;border-bottom:1px solid var(--bd);flex-wrap:wrap} .bc{display:flex;align-items:center;gap:8px;font-size:17px;flex:1 1 auto;min-width:0;white-space:nowrap} .bc .m{color:var(--t3)} .bc a.m{cursor:pointer;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} .btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:8px;border:0;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2);color:var(--t1)} .btn:hover{background:var(--s3)} .btn.pr{background:var(--ib);color:var(--it)} .btn.sm{height:30px;padding:0 10px;font-size:13px} .btn.gh{background:transparent}.btn.gh:hover{background:var(--s2)} .btn.no{background:rgba(239,68,68,.14);color:#F87171} .btn.ok{background:#16A34A;color:#fff} .inp{height:32px;border-radius:8px;border:1px solid transparent;background:var(--s2);padding:0 10px;font-size:14px;color:var(--t1);min-width:0} .inp::placeholder{color:var(--t3)} .muted{color:var(--t3)}.t2{color:var(--t2)} .tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;font-size:11.5px;font-weight:500;white-space:nowrap;background:var(--s2);color:var(--t2)} .t-green{background:rgba(34,197,94,.14);color:#4ADE80}.t-orange{background:rgba(249,115,22,.15);color:#FB923C}.t-red{background:rgba(239,68,68,.15);color:#F87171}.t-blue{background:rgba(59,130,246,.16);color:#60A5FA}.t-gray{background:var(--s2);color:var(--t2)}.t-purple{background:rgba(168,85,247,.16);color:#C084FC} .light .t-green{color:#15803D}.light .t-orange{color:#C2410C}.light .t-red{color:#B91C1C}.light .t-blue{color:#1D4ED8}.light .t-purple{color:#7E22CE} .tabs{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--bd);overflow-x:auto;scrollbar-width:none} .tab{display:flex;align-items:center;gap:8px;padding:9px 10px;color:var(--t3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;white-space:nowrap} .tab:hover{color:var(--t1)} .tab.on{color:var(--t1);border-bottom-color:var(--t1)} .tab .n{font-size:12px;background:var(--s2);border-radius:6px;padding:0 6px;color:var(--t2);font-variant-numeric:tabular-nums} .dot{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.dot::before{content:\"\";width:8px;height:8px;border-radius:50%;background:var(--c,#8F8F8F)} .fbar{display:flex;align-items:center;gap:8px;padding:8px 20px;flex-wrap:wrap} .bulk{display:flex;align-items:center;gap:8px;padding:6px 20px;background:rgba(59,130,246,.10);border-top:1px solid rgba(59,130,246,.25);border-bottom:1px solid rgba(59,130,246,.25);flex-wrap:wrap;font-size:13.5px} .okbar{display:flex;align-items:center;gap:10px;margin:0 20px 8px;padding:8px 12px;border-radius:8px;background:rgba(34,197,94,.12);color:#4ADE80;font-size:13.5px} .light .okbar{color:#15803D} .okbar button{margin-left:auto;border:0;background:transparent;color:inherit;cursor:pointer} .reg{flex:1 1 auto!important;min-height:0;overflow:auto;margin:0 20px 12px;border:1px solid var(--bd);border-radius:10px} table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0} .reg>table.cft{min-height:100%} thead th{background:var(--s1);color:var(--t3);font-weight:400;text-align:left;padding:0 9px;white-space:nowrap;border-bottom:1px solid var(--bd)} td{padding:0 9px;border-bottom:1px solid var(--bd);white-space:nowrap} .r{text-align:right;font-variant-numeric:tabular-nums} .cbx{width:15px;height:15px;margin:0;accent-color:#3B82F6;vertical-align:middle;cursor:pointer} .reg tbody tr:nth-child(even)>td{background:rgba(255,255,255,.04)} .light .reg tbody tr:nth-child(even)>td{background:#EEEDE9} .reg tbody tr:hover>td{background:var(--s2)} .reg tbody tr.sel>td{background:rgba(59,130,246,.22)!important} .light .reg tbody tr.sel>td{background:#DBEAFE!important} .reg tbody tr.sel>td:first-child{box-shadow:inset 3px 0 0 #3B82F6} .cft tbody tr:not(.fillr):not(.more){cursor:pointer;user-select:none} .cft tbody tr.fillr>td{height:auto!important;padding:0!important;border:0!important;background:transparent!important} .cft tbody tr.more>td{height:40px!important;text-align:center;color:var(--t3);font-size:13px;background:transparent!important} .cft tfoot td{position:sticky;bottom:0;z-index:4;background:var(--s2);font-weight:600;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .cft td.lnk{color:var(--t1);font-weight:500;text-decoration:underline;text-decoration-color:var(--bd2);text-underline-offset:3px} .spin{display:inline-block;width:12px;height:12px;border:2px solid var(--bd2);border-top-color:#3B82F6;border-radius:50%;animation:sp .8s linear infinite;margin-right:8px;vertical-align:-2px} @keyframes sp{to{transform:rotate(360deg)}} .aiw{flex:none;height:100vh} @media (max-width:760px){.aiw{display:none}.sbw{display:none}} /* gen17: one table size across the app */ table{font-size:13.5px;line-height:18px} thead th{font-size:13px;padding-top:7px;padding-bottom:7px;height:34px} tbody tr>td{height:36px!important;padding-top:3px;padding-bottom:3px} tbody td .sub{font-size:11.5px;line-height:14px} tfoot td{height:38px} table .tag{height:20px;font-size:11.5px;padding:0 7px} table .btn.sm{height:26px;padding:0 9px;font-size:12.5px} table .cin,table .inp{height:28px;font-size:13.5px} .ent{flex:1 1 auto!important;min-height:0;display:flex;flex-direction:column;overflow:auto} .ent>*{flex:none} .sec{padding:10px 20px;border-bottom:1px solid var(--bd);display:flex;flex-direction:column;gap:8px} .sh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sh h2{margin:0;font-size:15px;font-weight:600;white-space:nowrap} .props{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--bd);border-radius:12px;overflow:hidden} .pg{display:flex;flex-direction:column;padding:4px 0 6px;min-width:0} .pg+.pg{border-left:1px solid var(--bd)} .pgt{font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--t3);padding:5px 14px 1px} .pr{display:grid;grid-template-columns:112px minmax(0,1fr) auto;align-items:center;gap:6px;padding:0 10px 0 14px;min-height:28px} .pr:hover{background:var(--s1)} .pr label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .pv{height:26px;border:1px solid transparent;border-radius:7px;background:transparent;padding:0 8px;font-size:13.5px;color:var(--t1);width:100%;min-width:0} .pv:hover{background:var(--s2)}.pv:focus{outline:0;border-color:#3B82F6;background:var(--bg)} .pv[readonly]{color:var(--t2)}.pv[readonly]:hover{background:transparent} .pv::placeholder{color:var(--t3)} select.pv{cursor:pointer} .pr .unit{font-size:12px;color:var(--t3);white-space:nowrap} .sec.items{flex:1 1 auto!important;min-height:250px} .tw{flex:1 1 auto;min-height:0;overflow:auto;border:1px solid var(--bd);border-radius:10px} .it thead th{position:sticky;top:0;z-index:2} .it tbody td{height:36px} .it tfoot td{position:sticky;bottom:0;background:var(--s2);font-weight:600;height:38px;border-top:1px solid var(--bd2);border-bottom:0;white-space:nowrap} .it td.n{color:var(--t3);width:34px} .it td.nm{font-weight:500} .cin{height:28px;border:1px solid var(--bd2);border-radius:6px;background:transparent;padding:0 7px;font-size:13.5px;color:var(--t1);width:100%;min-width:64px} .cin:focus{outline:0;border-color:#3B82F6} .cin::placeholder{color:var(--t3)} .cols3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px} .box{border:1px solid var(--bd);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:3px;min-width:0} .box h3{margin:0 0 3px;font-size:13px;font-weight:600} .kv{display:flex;justify-content:space-between;gap:12px;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums} .kv span:first-child{color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0} .kv span:last-child{white-space:nowrap} .kv.big{border-top:1px dashed var(--bd2);padding-top:6px;margin-top:3px}.kv.big span:first-child{color:var(--t1);font-weight:600}.kv.big span:last-child{font-size:18px;font-weight:600} .flg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px} .fl{display:flex;flex-direction:column;gap:1px;min-width:0} .fl label{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .fl .inp{height:28px;font-size:13px;width:100%;padding:0 8px} .fl label{font-size:11.5px} .actbar{display:flex;align-items:center;gap:6px;padding:10px 20px;border-top:1px solid var(--bd);flex-wrap:wrap} .actbar .btn{height:32px} .actbar select.inp{width:110px;height:32px} @media (max-width:1180px){.props,.cols3{grid-template-columns:repeat(2,minmax(0,1fr))}.pg:nth-child(3){grid-column:1 / -1;border-left:0;border-top:1px solid var(--bd)}} /* gen19: breadcrumb parent is a clear link back */ .bc a.m{cursor:pointer;text-decoration:none;border-radius:6px;padding:3px 6px;margin:0 -2px 0 -6px;transition:background .12s,color .12s} .bc a.m:hover{color:var(--t1);background:var(--s2);text-decoration:underline;text-underline-offset:3px} /* gen27: collapsible sidebar */ .sbw{transition:flex-basis .18s ease,width .18s ease} .sbw:has(.sbc){flex:0 0 64px!important;width:64px!important;max-width:64px!important;min-width:64px!important}"}
      </style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="set" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span className="m">
                File
              </span>
              <span className="m">
                /
              </span>
              <span>
                {v.tabTitle}
              </span>
            </div>
            {(v.tabs || []).map((t, $index) => (
              <Fragment key={$index}>
                <button className={t?.cls} type="button" onClick={t?.go}>
                  {t?.l}
                </button>
              </Fragment>
            ))}
          </header>
          <div className="ent">
            <section className="sec">
              <div className="sh">
                <h2>
                  {v.tabTitle}
                </h2>
                <span className={v.noteCls} style={{"fontSize":"13px"}} role="status">
                  {v.note}
                </span>
              </div>
              {v.isCo ? (
                <>
                  <div>
                    <div className="muted" style={{"fontSize":"13px","marginBottom":"10px"}}>
                      {v.coHint}
                    </div>
                    <div style={{"display":"grid","gridTemplateColumns":"repeat(3, minmax(0, 1fr))","gap":"10px"}}>
                      {(v.coFields || []).map((f, $index) => (
                        <Fragment key={$index}>
                          <label style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}} className="muted">
                            {f?.l}
                            <input className="inp" type="text" aria-label={f?.l} value={f?.v} onChange={f?.on} />
                          </label>
                        </Fragment>
                      ))}
                    </div>
                    <div style={{"display":"flex","gap":"8px","marginTop":"12px"}}>
                      <button className="btn pr" type="button" onClick={v.coSave}>
                        {v.coBtn}
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
              {' '}
              {v.isUsers ? (
                <>
                  <div style={{"display":"grid","gridTemplateColumns":"300px 1fr","gap":"16px","alignItems":"start"}}>
                    <div className="box">
                      <h3>
                        Users
                      </h3>
                      <div className="tw" style={{"maxHeight":"640px"}}>
                        <table className="it" style={{"width":"100%"}}>
                          <tbody>
                            {(v.users || []).map((u, $index) => (
                              <Fragment key={$index}>
                                <tr style={sx(u?.st)} onClick={u?.pick}>
                                  <td>
                                    {u?.name}
                                    <div className="muted" style={{"fontSize":"12px"}}>
                                      {u?.sub}
                                    </div>
                                  </td>
                                  <td className="r">
                                    <span className={u?.tagCls}>
                                      {u?.tag}
                                    </span>
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <button className="btn" type="button" onClick={v.newUser} style={{"marginTop":"8px"}}>
                        New user
                      </button>
                    </div>
                    {v.hasU ? (
                      <>
                        <div className="box">
                          <h3>
                            {v.uf?.title}
                          </h3>
                          <div style={{"display":"grid","gridTemplateColumns":"repeat(3, minmax(0, 1fr))","gap":"10px"}}>
                            <label className="muted" style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                              User name
                              <input className="inp" type="text" aria-label="User name" value={v.uf?.name} onChange={v.uf?.setName} />
                            </label>
                            {' '}
                            <label className="muted" style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                              Login (email)
                              <input className="inp" type="text" aria-label="Login" value={v.uf?.email} onChange={v.uf?.setEmail} />
                            </label>
                            {' '}
                            <label className="muted" style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                              Mobile
                              <input className="inp" type="text" aria-label="Mobile" value={v.uf?.mobile} onChange={v.uf?.setMobile} />
                            </label>
                            {' '}
                            <label className="muted" style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                              Role
                              <select className="inp" aria-label="Role" value={v.uf?.role} onChange={v.uf?.setRole}>
                                <option value="ADMIN">
                                  Admin (all rights)
                                </option>
                                <option value="ACCOUNTANT">
                                  User
                                </option>
                                <option value="SALES">
                                  Sales
                                </option>
                                <option value="PURCHASE">
                                  Purchase
                                </option>
                                <option value="VIEWER">
                                  View only
                                </option>
                              </select>
                            </label>
                            {' '}
                            <label className="muted" style={{"display":"flex","flexDirection":"column","gap":"4px","fontSize":"12.5px"}}>
                              {v.uf?.pwL}
                              <input className="inp" type="password" aria-label="New password" value={v.uf?.pw} onChange={v.uf?.setPw} autoComplete="new-password" />
                            </label>
                            {' '}
                            <label style={{"display":"flex","alignItems":"center","gap":"8px","fontSize":"13px","marginTop":"20px"}}>
                              <input type="checkbox" checked={v.uf?.active} onChange={v.uf?.togActive} />
                              {" Active (can sign in)"}
                            </label>
                          </div>
                          <div style={{"fontWeight":"600","margin":"14px 0 6px"}}>
                            Companies
                          </div>
                          <div style={{"display":"flex","flexWrap":"wrap","gap":"6px 14px"}}>
                            {(v.uf?.cos || []).map((c, $index) => (
                              <Fragment key={$index}>
                                <label style={{"fontSize":"13px","display":"flex","gap":"6px","alignItems":"center"}}>
                                  <input type="checkbox" checked={c?.on} onChange={c?.tog} />
                                  {c?.name}
                                </label>
                              </Fragment>
                            ))}
                          </div>
                          <div style={{"display":"flex","alignItems":"center","gap":"10px","margin":"14px 0 6px"}}>
                            <b>
                              Menu rights
                            </b>
                            <span className="muted" style={{"fontSize":"12.5px"}}>
                              {v.uf?.rightsHint}
                            </span>
                            <div style={{"flex":"1"}} />
                            <select className="inp" aria-label="Copy rights from" value="" onChange={v.uf?.copyFrom} style={{"maxWidth":"220px"}}>
                              <option value="">
                                Copy rights from…
                              </option>
                              {(v.uf?.copyList || []).map((o, $index) => (
                                <Fragment key={$index}>
                                  <option value={o?.v}>
                                    {o?.l}
                                  </option>
                                </Fragment>
                              ))}
                            </select>
                            {' '}
                            <input className="inp" type="text" aria-label="Search menu" placeholder="Search menu" value={v.uf?.q} onChange={v.uf?.setQ} style={{"width":"180px"}} />
                          </div>
                          <div className="tw" style={{"maxHeight":"420px"}}>
                            <table className="it" style={{"width":"100%"}}>
                              <thead>
                                <tr>
                                  <th>
                                    Menu
                                  </th>
                                  <th>
                                    Type
                                  </th>
                                  {(v.uf?.cols || []).map((c, $index) => (
                                    <Fragment key={$index}>
                                      <th style={{"textAlign":"center","cursor":"pointer"}} onClick={c?.all} title="Tick / untick the column">
                                        {c?.l}
                                      </th>
                                    </Fragment>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(v.uf?.forms || []).map((f, $index) => (
                                  <Fragment key={$index}>
                                    <tr>
                                      <td>
                                        {f?.name}
                                      </td>
                                      <td className="t2">
                                        {f?.type}
                                      </td>
                                      {(f?.boxes || []).map((b, $index) => (
                                        <Fragment key={$index}>
                                          <td style={{"textAlign":"center"}}>
                                            <input type="checkbox" aria-label={b?.l} checked={b?.on} onChange={b?.tog} />
                                          </td>
                                        </Fragment>
                                      ))}
                                    </tr>
                                  </Fragment>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div style={{"display":"flex","gap":"8px","marginTop":"12px"}}>
                            <button className="btn pr" type="button" onClick={v.uf?.save}>
                              Save (F2)
                            </button>
                            <button className="btn" type="button" onClick={v.uf?.cancel}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      </>
                    ) : null}
                  </div>
                </>
              ) : null}
              {' '}
              {v.isFy ? (
                <>
                  <div>
                    <div className="tw">
                      <table className="it" style={{"width":"100%"}}>
                        <thead>
                          <tr>
                            <th>
                              Year
                            </th>
                            <th>
                              From
                            </th>
                            <th>
                              To
                            </th>
                            <th>
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {(v.fys || []).map((y, $index) => (
                            <Fragment key={$index}>
                              <tr>
                                <td>
                                  {y?.label}
                                </td>
                                <td>
                                  {y?.from}
                                </td>
                                <td>
                                  {y?.to}
                                </td>
                                <td>
                                  <span className={y?.cls}>
                                    {y?.st}
                                  </span>
                                </td>
                              </tr>
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div style={{"display":"flex","gap":"8px","marginTop":"12px","alignItems":"center"}}>
                      <input className="inp" type="text" aria-label="New year" placeholder="27-28" value={v.fyNew} onChange={v.setFyNew} style={{"width":"100px"}} />
                      <button className="btn pr" type="button" onClick={v.addFy}>
                        Add financial year
                      </button>
                      <span className="muted" style={{"fontSize":"13px"}}>
                        A year is closed by Utility → Year End Process.
                      </span>
                    </div>
                  </div>
                </>
              ) : null}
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

export default function Settings(props) {
  const theme = useTheme();
  return <SettingsView {...props} theme={theme} />;
}
