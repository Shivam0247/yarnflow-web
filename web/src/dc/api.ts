/**
 * YF_API — the live data layer for every screen.
 *
 * Screen logic (written in the design files) checks `window.YF_API`:
 *   present → load / save through the backend
 *   absent  → use the design's sample data (the design canvas)
 * so the same screen code runs in the design and in the app.
 */
export interface Fy { id: number; label: string; startDate: string; endDate: string; isLocked: boolean }
export interface Company { masterCompanyId?: number | null; id: number; name: string; shortName: string | null; gstin: string | null; city: string | null; stateCode: string; financialYears: Fy[] }
export interface User { id: number; name: string; email: string; role: string; companies: Company[] }
interface Session { token: string; user: User; companyId: number; fyId: number; choosing?: boolean }

const KEY = 'yf-session';
const listeners = new Set<() => void>();
let session: Session | null = load();
let navigate: ((to: string) => void) | null = null;
const cache = new Map<string, Promise<unknown>>();

function load(): Session | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
function save(s: Session | null) {
  session = s;
  cache.clear();
  try {
    if (s) window.localStorage.setItem(KEY, JSON.stringify(s));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  listeners.forEach((f) => f());
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

/** how many server requests are waiting — drives the loading bar at the top of every screen */
let pending = 0;
const pendingListeners = new Set<() => void>();
export const loading = {
  subscribe(fn: () => void) { pendingListeners.add(fn); return () => pendingListeners.delete(fn); },
  get: () => pending
};
const setPending = (d: number) => { pending = Math.max(0, pending + d); pendingListeners.forEach((f) => f()); };

let mastersVer = '';
/** requests that run in the background (the assistant) do not hold the loading bar */
const QUIET = /^\/(assistant)\//;
async function request<T = any>(method: string, path: string, body?: unknown, query?: Record<string, unknown>): Promise<T> {
  const counted = !QUIET.test(path);
  if (counted) setPending(1);
  try { return await requestNow<T>(method, path, body, query); } finally { if (counted) setPending(-1); }
}
async function requestNow<T = any>(method: string, path: string, body?: unknown, query?: Record<string, unknown>): Promise<T> {
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString() : '';
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (session) {
    headers.authorization = 'Bearer ' + session.token;
    headers['x-company-id'] = String(session.companyId);
    headers['x-fy-id'] = String(session.fyId);
  }
  const res = await fetch('/api' + path + (qs.length > 1 ? qs : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  // the server says which version of the master lists is current: drop ours as soon as it is out of date
  // (a party / item / broker was added or changed, here or by another user)
  const mv = res.headers.get('x-masters-version');
  if (mv && mv !== mastersVer) { mastersVer = mv; for (const k of [...cache.keys()]) if (k.startsWith('masters:')) cache.delete(k); }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (res.status === 401 && session) {
    save(null);
    navigate?.('/login');
  }
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? res.statusText, data);
  return data as T;
}

const z = (n: number) => String(n).padStart(2, '0');

/** the server sends every account once; rebuild the lists the screens use (same as the full /lookups) */
function expandLookups(r: any) {
  // ledgers come as { cols, rows } (each field name once); make them objects again
  const L = r.ledgers;
  const acc: any[] = Array.isArray(L) ? L : (L?.rows ?? []).map((row: unknown[]) => { const o: Record<string, unknown> = {}; L.cols.forEach((c: string, i: number) => { o[c] = row[i]; }); return o; });
  // fields the server leaves out because they can be worked out here
  const pgName = new Map<number, string>((r.partyGroups ?? []).map((g: any) => [g.id, g.name]));
  for (const a of acc) {
    if (a.partyGroupName === undefined) a.partyGroupName = a.partyGroupId ? pgName.get(a.partyGroupId) ?? null : null;
    if (!a.oAddress) a.oAddress = a.address1 ?? null;
  }
  const ps: any[] = r.persons ?? [];
  // names the old party lists showed next to each party
  const pn = new Map<number, string>(ps.map((p) => [p.id, p.name]));
  for (const a of acc) {
    a.brokerName = a.brokerId ? pn.get(a.brokerId) ?? null : null;
    a.collectionName = a.collectionPersonId ? pn.get(a.collectionPersonId) ?? null : null;
    a.salesPersonName = a.salesPersonId ? pn.get(a.salesPersonId) ?? null : null;
  }
  const role = (...k: string[]) => ps.filter((p) => k.includes(p.role));
  // lot numbers come as { cols, rows } too; each gets its brand name for the Lot No list
  const LT = r.lots;
  const brandName = new Map<number, string>((r.brands ?? []).map((b: any) => [b.id, b.name]));
  const lots: any[] = Array.isArray(LT) ? LT : (LT?.rows ?? []).map((row: unknown[]) => { const o: Record<string, any> = {}; LT.cols.forEach((c: string, i: number) => { o[c] = row[i]; }); o.brandName = o.brandId ? brandName.get(o.brandId) ?? null : null; return o; });
  return {
    ...r,
    lots,
    grades: r.grades ?? [],
    ...accountLists(acc),
    collectionPersons: role('COLLECTOR', 'SALES_PERSON'),
    salesPersons: role('SALES_PERSON', 'COLLECTOR'),
    brokers: role('BROKER').filter((p) => !p.isBlocked),
    // the old sale bill's Godown list (BrokerMst type GODOWN)
    godownPersons: role('GODOWN_PERSON').map((p) => ({ id: p.id, name: p.name, code: p.code }))
  };
}

/** the account lists the screens use (same as the full /lookups) */
function accountLists(acc: any[]) {
  const by = (...k: string[]) => acc.filter((a) => k.includes(a.kind));
  return {
    ledgers: acc,
    customers: by('CUSTOMER'),
    suppliers: by('SUPPLIER'),
    brokerAccounts: by('BROKER'),
    parties: acc.filter((a) => !['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind)),
    banks: by('BANK', 'CASH')
  };
}

/**
 * Party list columns, exactly as the old software's saved layouts (Creatives/Layout/<form>/PartyList):
 *  order   — SaleOrder/PartyList (sales order and purchase order share that form)
 *  default — SaleForm, DispatchSchedule, JounralForm and BankCash (all the same set; purchase forms had none
 *            saved, so they use the program's default, which is this one)
 * Widths follow the old ones, widened a little for today's larger font.
 */
const PC = {
  group: { k: 'partyGroupName', l: 'Party Group', w: 190 },
  name: { k: 'name', l: 'Party Name', w: 290 },
  addr: { k: 'oAddress', l: 'Address', w: 300 },
  gst: { k: 'gstin', l: 'GST No', w: 150 },
  mob: { k: 'oMobile', l: 'Mobile', w: 112 },
  tel: { k: 'officeNo', l: 'Office No', w: 112 },
  mail: { k: 'email', l: 'Email', w: 200 },
  cp: { k: 'contactPerson', l: 'Contact Person', w: 160 },
  code: { k: 'code', l: 'Party Code', w: 92 },
  bal: { k: 'balance', l: 'Balance', w: 130, a: 'r', f: 'bal' },
  gname: { k: 'groupName', l: 'Group Name', w: 190 },
  brk: { k: 'brokerName', l: 'Broker', w: 160 },
  cd: { k: 'creditDays', l: 'Credit Days', w: 86, a: 'r', f: 'int' },
  cl: { k: 'creditLimit', l: 'Credit Limit', w: 104, a: 'r', f: 'amt' },
  coll: { k: 'collectionName', l: 'Collection Person', w: 150 },
  pan: { k: 'pan', l: 'Pan No', w: 104 },
  city: { k: 'city', l: 'City', w: 110 },
  st: { k: 'state', l: 'State', w: 110 },
  area: { k: 'area', l: 'Area', w: 120 },
  co: { k: 'companyName', l: 'Company Name', w: 190 },
  sp: { k: 'salesPersonName', l: 'Sales Person', w: 130 }
};
export const PARTY_COLS = {
  order: [PC.group, PC.name, PC.addr, PC.gst, PC.mob, PC.tel, PC.mail, PC.cp, PC.code, PC.bal, PC.gname, PC.brk, PC.cd, PC.cl, PC.coll, PC.pan, PC.city, PC.st, PC.area, PC.co, PC.sp],
  default: [PC.code, PC.name, PC.bal, PC.addr, PC.gst, PC.mob, PC.group, PC.mail, PC.cp, PC.gname, PC.brk, PC.cd, PC.cl, PC.coll, PC.pan, PC.city, PC.st, PC.area, PC.co, PC.sp]
};

/** the financial year that contains today, otherwise the latest one that has started */
function currentFy(c: Company) {
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const fys = (c.financialYears ?? []) as { id: number; startDate?: string; endDate?: string }[];
  return (fys.find((f) => (f.startDate ?? '') <= today && today <= (f.endDate ?? '9999')) ?? fys.find((f) => (f.startDate ?? '') <= today) ?? fys[0])?.id;
}

export const YF_API = {
  isLive: true as const,
  get session() {
    return session;
  },
  get user() {
    return session?.user ?? null;
  },
  get company() {
    return session?.user.companies.find((c) => c.id === session!.companyId) ?? null;
  },
  get fy() {
    return this.company?.financialYears.find((f) => f.id === session!.fyId) ?? null;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setNavigator(fn: (to: string) => void) {
    navigate = fn;
  },
  go(to: string) {
    navigate?.(to);
  },

  async login(email: string, password: string) {
    const r = await request<{ token: string; user: User }>('POST', '/auth/login', { email, password });
    let last = 0;
    try { last = Number(localStorage.getItem('yf-last-company')) || 0; } catch {}
    // the company used last on this browser, otherwise the main company (not a branch)
    const c = r.user.companies.find((x) => x.id === last) ?? r.user.companies.find((x) => !x.masterCompanyId) ?? r.user.companies[0];
    if (!c) throw new ApiError(403, 'No company is assigned to this user yet');
    // more than one company or year: the sign-in page asks which one to open before anything else
    const choosing = r.user.companies.length > 1 || (c.financialYears?.length ?? 0) > 1;
    save({ token: r.token, user: r.user, companyId: c.id, fyId: currentFy(c), choosing });
    return session;
  },
  logout() {
    save(null);
    navigate?.('/login');
  },
  async refreshProfile() {
    if (!session) return;
    const user = await request<User>('GET', '/auth/me');
    save({ ...session, user });
  },
  switchCompany(companyId: number, fyId?: number) {
    if (!session) return;
    const c = session.user.companies.find((x) => x.id === companyId);
    if (!c) return;
    try { localStorage.setItem('yf-last-company', String(companyId)); } catch {}
    save({ ...session, companyId, fyId: fyId ?? currentFy(c), choosing: false });
  },

  get: <T = any>(path: string, query?: Record<string, unknown>) => request<T>('GET', path, undefined, query),
  post: <T = any>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T = any>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T = any>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T = any>(path: string) => request<T>('DELETE', path),

  /** send one file (multipart) with the session's headers; fields go before the file, as the server reads them */
  async upload<T = any>(path: string, file: File, fields: Record<string, string | number> = {}): Promise<T> {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    fd.append('file', file, file.name);
    const headers: Record<string, string> = {};
    if (session) {
      headers.authorization = 'Bearer ' + session.token;
      headers['x-company-id'] = String(session.companyId);
      headers['x-fy-id'] = String(session.fyId);
    }
    setPending(1);
    try {
      const res = await fetch('/api' + path, { method: 'POST', headers, body: fd });
      const text = await res.text();
      let data: any = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (res.status === 401 && session) { save(null); navigate?.('/login'); }
      if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? (res.status === 413 ? 'The file is larger than 15 MB' : res.statusText), data);
      return data as T;
    } finally { setPending(-1); }
  },
  /** a file the server keeps (an uploaded document), fetched with the session's headers */
  async blob(path: string): Promise<Blob> {
    const headers: Record<string, string> = {};
    if (session) {
      headers.authorization = 'Bearer ' + session.token;
      headers['x-company-id'] = String(session.companyId);
      headers['x-fy-id'] = String(session.fyId);
    }
    const res = await fetch('/api' + path, { headers });
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = JSON.parse(await res.text())?.error?.message ?? msg; } catch { /* keep the status text */ }
      throw new ApiError(res.status, msg, null);
    }
    return res.blob();
  },

  /**
   * A whole register (every row of the year) in one request, with only the fields the screen shows.
   * Sent as columns + rows so each field name travels once; expanded back to objects here
   * (`extra.key` fields become r.extra.key). Counts and totals are exact from the first paint.
   */
  async register(path: string, fields: string[], query?: Record<string, unknown>) {
    const res = await request<any>('GET', path, undefined, { ...query, pageSize: 100000, fields: fields.join(','), format: 'columns' });
    const cols: string[] = res.cols;
    const data = (res.rows as unknown[][]).map((row) => {
      const o: Record<string, any> = {};
      cols.forEach((c, i) => {
        if (c.startsWith('extra.')) { if (row[i] != null) (o.extra ??= {})[c.slice(6)] = row[i]; } else o[c] = row[i];
      });
      return o;
    });
    return { data, total: res.total as number, counts: res.counts, totals: res.totals };
  },

  /**
   * Dropdown data for entry forms. The master lists are kept until the server reports a new version
   * (x-masters-version on any response) and the browser revalidates them with an ETag, so saving a
   * document never re-downloads 25,000 accounts. Balances change with every document: they are
   * fetched separately (small) and fresh after every save.
   */
  async lookups(force = false) {
    const co = session?.companyId;
    const mk = 'masters:' + co, bk = 'bal:' + co;
    if (force) { cache.delete(mk); cache.delete(bk); }
    if (!cache.has(mk)) {
      const p = request<any>('GET', '/lookups', undefined, { compact: '1' }).then(expandLookups);
      p.catch(() => cache.delete(mk));
      cache.set(mk, p);
    }
    if (!cache.has(bk)) {
      const p = request<{ ids: number[]; b: number[] }>('GET', '/lookups/balances');
      p.catch(() => cache.delete(bk));
      cache.set(bk, p);
    }
    const [lk, bal] = await Promise.all([cache.get(mk) as Promise<any>, cache.get(bk) as Promise<{ ids: number[]; b: number[] }>]);
    // the masters with these balances in them; a new object (and new lists) whenever the balances change,
    // so screens and dropdowns know their figures changed, the same object otherwise
    if (lk._view && lk._view.bal === bal) return lk._view.v;
    const bm = new Map<number, number>();
    bal.ids.forEach((id, i) => bm.set(id, bal.b[i]));
    const acc = lk.ledgers.map((a: any) => ({ ...a, balance: bm.get(a.id) ?? 0 }));
    const v = { ...lk, ...accountLists(acc) };
    delete v._view;
    lk._view = { bal, v };
    return v;
  },
  /** columns of the party dropdown, from the old software's layouts: 'order' or 'default' */
  partyCols(kind: 'order' | 'default' = 'default') {
    return PARTY_COLS[kind] ?? PARTY_COLS.default;
  },
  /** after a save: figures (balances…) are fetched again; master lists stay unless their version moved */
  invalidate() {
    for (const k of [...cache.keys()]) if (!k.startsWith('masters:')) cache.delete(k);
  },

  /* formatting shared by screens */
  /** '2026-10-23' → '23-10-2026' */
  dmy(iso?: string | null) {
    if (!iso) return '';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}-${m}-${y}`;
  },
  /** '23-10-2026' → '2026-10-23' (also accepts ISO) */
  iso(dmy?: string | null) {
    if (!dmy) return '';
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dmy.trim());
    return m ? `${m[3]}-${m[2]}-${m[1]}` : dmy.slice(0, 10);
  },
  today() {
    const t = new Date();
    return `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`;
  },
  inr(n: number | string | null | undefined, d = 2) {
    const v = Number(n ?? 0);
    const s = Math.abs(v).toFixed(d);
    const [i, f] = s.split('.');
    let l3 = i.slice(-3);
    const rest = i.slice(0, -3);
    if (rest) l3 = ',' + l3;
    return (v < 0 ? '-' : '') + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + l3 + (f ? '.' + f : '');
  },
  /** short message for an error thrown by a request */
  message(e: unknown) {
    return e instanceof Error ? e.message : String(e);
  }
};

declare global {
  interface Window {
    YF_API?: typeof YF_API;
  }
}
window.YF_API = YF_API;
