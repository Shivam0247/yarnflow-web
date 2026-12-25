/**
 * Who is signed in, kept on the phone between launches (the app stays signed in: see lib/api, refresh tokens).
 * The tokens are kept in the phone's secure store, the rest (user, firms, companies) in the app's own file.
 *  Customer app: the mobile number, its firms (one mobile can own several), and the firm being looked at.
 *  Sales app: the staff user, and the group of companies they work in. The app shows a group's companies together
 *  (the server adds them up), so there is no company to choose; requests carry the group's main company (and its
 *  current financial year). A user of several groups picks one.
 * Every request carries this sign-in (lib/api setAuth); a 401 from the server signs out.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, get, post, setAuth, setOnTokens, setOnUnauthorized, type Tokens } from './api';
import { VARIANT } from './config';
import { registerForPush, unregisterPush } from './push';
import { clearCache, setCacheScope } from './offline';
import { getFileJson, getJson, setFileJson, setJson } from './storage';
import type { Company, PortalAccount, StaffUser } from './types';
import { todayIso } from './format';

type CustomerState = { token: string; refreshToken?: string; mobile: string; accounts: PortalAccount[]; accountId: number };
type SalesState = { token: string; refreshToken?: string; user: StaffUser; companyId: number | null; fyId: number | null };
type Ctx = {
  ready: boolean;
  customer: CustomerState | null;
  sales: SalesState | null;
  account: PortalAccount | null;
  company: Company | null;
  signInCustomer: (tokens: Tokens, mobile: string, accounts: PortalAccount[]) => Promise<void>;
  selectAccount: (id: number) => Promise<void>;
  signInSales: (tokens: Tokens, user: StaffUser) => Promise<void>;
  selectCompany: (id: number) => Promise<void>;
  signOut: (reason?: string) => Promise<void>;
  /** why the app signed out by itself (the firm was blocked …), shown once on the login screen */
  signedOutReason: string | null;
  clearSignedOutReason: () => void;
};
const SessionCtx = createContext<Ctx | null>(null);
const KEY = VARIANT === 'sales' ? 'yf.sales.session' : 'yf.customer.session';
/** the tokens (secure store) */
const KEY_T = KEY + '.t';
type Saved = (CustomerState & SalesState) | null;

/** the saved sign-in: tokens from the secure store with the profile from the file (or one from an older app version) */
async function load(): Promise<Saved> {
  const tk = await getJson<Tokens>(KEY_T);
  if (tk?.token) {
    const rest = await getFileJson<Saved>(KEY);
    return rest ? { ...rest, token: tk.token, refreshToken: tk.refreshToken } : null;
  }
  // an older version kept everything, one long token, in the secure store
  const legacy = await getJson<Saved>(KEY);
  return legacy?.token ? legacy : null;
}
async function save(s: CustomerState | SalesState | null) {
  if (!s) { await setJson(KEY_T, null); await setFileJson(KEY, null); await setJson(KEY, null); return; }
  const { token, refreshToken, ...rest } = s;
  await setJson(KEY_T, { token, refreshToken });
  await setFileJson(KEY, rest);
  await setJson(KEY, null);
}

/** the groups of companies a user works in: a main company and its branches, named by the main company */
export function groupsOf(u: StaffUser) {
  const m = new Map<number, { mcId: number; name: string; homeId: number; count: number }>();
  for (const c of u.companies) {
    const mc = c.masterCompanyId ?? c.id;
    const g = m.get(mc) ?? { mcId: mc, name: c.name, homeId: c.id, count: 0 };
    g.count += 1;
    if (c.id === mc) { g.name = c.name; g.homeId = c.id; }
    m.set(mc, g);
  }
  return [...m.values()];
}
/** the company the requests carry for the group of this company (its main company, when the user has it) */
const homeOf = (u: StaffUser, companyId: number | null | undefined) => {
  const gs = groupsOf(u);
  const co = u.companies.find((c) => c.id === companyId);
  // no company yet: the group with the most companies (the main business); another group is a switch in Profile
  const g = co ? gs.find((x) => x.mcId === (co.masterCompanyId ?? co.id)) : [...gs].sort((a, b) => b.count - a.count)[0];
  return g ? g.homeId : null;
};

/** the financial year a company's figures are in today (else its latest) */
const fyOf = (c: Company | undefined) => {
  if (!c) return null;
  const t = todayIso();
  return (c.financialYears.find((f) => f.startDate <= t && f.endDate >= t) ?? c.financialYears[0])?.id ?? null;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [customer, setCustomer] = useState<CustomerState | null>(null);
  const [sales, setSales] = useState<SalesState | null>(null);
  const [signedOutReason, setSignedOutReason] = useState<string | null>(null);
  const clearSignedOutReason = useCallback(() => setSignedOutReason(null), []);
  /** the latest state, for the token callback (outside React's render) */
  const cur = useRef<{ c: CustomerState | null; s: SalesState | null }>({ c: null, s: null });

  const apply = useCallback((c: CustomerState | null, s: SalesState | null) => {
    cur.current = { c, s };
    setCustomer(c);
    setSales(s);
    setAuth(c ? { token: c.token, refreshToken: c.refreshToken } : s ? { token: s.token, refreshToken: s.refreshToken, companyId: s.companyId, fyId: s.fyId } : { token: null });
    // the answers kept on the phone for a weak network are this user's (and company's) own
    setCacheScope(c ? `c:${c.mobile}` : s?.companyId ? `s:${s.user.id}:${s.companyId}:${s.fyId ?? 0}` : '');
  }, []);

  const signOut = useCallback(async (reason?: string) => {
    setSignedOutReason(reason ?? null);
    await unregisterPush();
    apply(null, null);
    clearCache();
    await save(null);
  }, [apply]);

  // start-up: the saved sign-in, checked with the server (firms / companies may have changed since)
  useEffect(() => {
    setOnUnauthorized((reason) => { void signOut(reason); });
    // a renewed pair (lib/api): kept with the rest of the sign-in
    setOnTokens((tk) => {
      const { c, s } = cur.current;
      const next = c ? { ...c, ...tk } : s ? { ...s, ...tk } : null;
      if (!next) return;
      cur.current = c ? { c: next as CustomerState, s: null } : { c: null, s: next as SalesState };
      if (c) setCustomer(next as CustomerState); else setSales(next as SalesState);
      void save(next);
    });
    void (async () => {
      const saved = await load();
      if (saved?.token) {
        const isCustomer = VARIANT === 'customer' && !!saved.mobile;
        if (isCustomer) apply(saved, null);
        else if (VARIANT === 'sales' && saved.user) apply(null, saved);
        setReady(true);
        try {
          // signed in by an older version (one long token): its first refresh token, once
          if (!saved.refreshToken) {
            const tk = await post<Tokens>('/app/session', {});
            Object.assign(saved, tk);
            if (isCustomer) apply(saved, null); else apply(null, saved);
            await save(saved);
          }
          if (isCustomer) {
            const me = await get<{ mobile: string; accounts: PortalAccount[] }>('/portal/me');
            const { c } = cur.current;
            if (!c) return;
            const accountId = me.accounts.some((a) => a.id === c.accountId) ? c.accountId : me.accounts[0]?.id;
            const next = { ...c, accounts: me.accounts, accountId };
            apply(next, null);
            await save(next);
          } else if (VARIANT === 'sales' && saved.user) {
            const user = await get<StaffUser>('/auth/me');
            const { s } = cur.current;
            if (!s) return;
            const companyId = homeOf(user, s.companyId);
            const next = { ...s, user, companyId, fyId: companyId ? fyOf(user.companies.find((x) => x.id === companyId)) : null };
            apply(null, next);
            await save(next);
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) await signOut();
          else if (e instanceof ApiError && (e.code === 'APP_ACCESS_OFF' || e.code === 'SHARED_NUMBER')) await signOut(e.message);
        }
        void registerForPush();
      }
      setReady(true);
    })();
    return () => { setOnUnauthorized(null); setOnTokens(null); };
  }, [apply, signOut]);

  const signInCustomer = useCallback(async (tk: Tokens, mobile: string, accounts: PortalAccount[]) => {
    setSignedOutReason(null);
    const c = { ...tk, mobile, accounts, accountId: accounts[0]?.id ?? 0 };
    apply(c, null);
    await save(c);
    void registerForPush();
  }, [apply]);

  const selectAccount = useCallback(async (id: number) => {
    const c0 = cur.current.c;
    if (!c0) return;
    const c = { ...c0, accountId: id };
    apply(c, null);
    await save(c);
  }, [apply]);

  const signInSales = useCallback(async (tk: Tokens, user: StaffUser) => {
    setSignedOutReason(null);
    // straight to Home: the main group of companies (a user of several groups switches in Profile)
    const home = homeOf(user, null);
    const s = { ...tk, user, companyId: home, fyId: fyOf(user.companies.find((c) => c.id === home)) };
    apply(null, s);
    await save(s);
    void registerForPush();
  }, [apply]);

  const selectCompany = useCallback(async (id: number) => {
    const s0 = cur.current.s;
    if (!s0) return;
    const home = homeOf(s0.user, id) ?? id;
    const s = { ...s0, companyId: home, fyId: fyOf(s0.user.companies.find((c) => c.id === home)) };
    apply(null, s);
    await save(s);
  }, [apply]);

  const value = useMemo<Ctx>(() => ({
    ready, customer, sales,
    account: customer?.accounts.find((a) => a.id === customer.accountId) ?? null,
    company: sales?.user.companies.find((c) => c.id === sales.companyId) ?? null,
    signInCustomer, selectAccount, signInSales, selectCompany, signOut, signedOutReason, clearSignedOutReason
  }), [ready, customer, sales, signInCustomer, selectAccount, signInSales, selectCompany, signOut, signedOutReason, clearSignedOutReason]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
