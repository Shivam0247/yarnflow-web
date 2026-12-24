/**
 * Who is signed in, kept on the phone between launches.
 *  Customer app: the mobile number, its firms (one mobile can own several), and the firm being looked at.
 *  Sales app: the staff user, and the group of companies they work in. The app shows a group's companies together
 *  (the server adds them up), so there is no company to choose; requests carry the group's main company (and its
 *  current financial year). A user of several groups picks one.
 * Every request carries this sign-in (lib/api setAuth); a 401 from the server signs out.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, get, setAuth, setOnUnauthorized } from './api';
import { VARIANT } from './config';
import { registerForPush, unregisterPush } from './push';
import { clearCache, setCacheScope } from './offline';
import { getJson, setJson } from './storage';
import type { Company, PortalAccount, StaffUser } from './types';
import { todayIso } from './format';

type CustomerState = { token: string; mobile: string; accounts: PortalAccount[]; accountId: number };
type SalesState = { token: string; user: StaffUser; companyId: number | null; fyId: number | null };
type Ctx = {
  ready: boolean;
  customer: CustomerState | null;
  sales: SalesState | null;
  account: PortalAccount | null;
  company: Company | null;
  signInCustomer: (token: string, mobile: string, accounts: PortalAccount[]) => Promise<void>;
  selectAccount: (id: number) => Promise<void>;
  signInSales: (token: string, user: StaffUser) => Promise<void>;
  selectCompany: (id: number) => Promise<void>;
  signOut: (reason?: string) => Promise<void>;
  /** why the app signed out by itself (the firm was blocked …), shown once on the login screen */
  signedOutReason: string | null;
  clearSignedOutReason: () => void;
};
const SessionCtx = createContext<Ctx | null>(null);
const KEY = VARIANT === 'sales' ? 'yf.sales.session' : 'yf.customer.session';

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
  const g = co ? gs.find((x) => x.mcId === (co.masterCompanyId ?? co.id)) : gs.length === 1 ? gs[0] : undefined;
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

  const apply = useCallback((c: CustomerState | null, s: SalesState | null) => {
    setCustomer(c);
    setSales(s);
    setAuth(c ? { token: c.token } : s ? { token: s.token, companyId: s.companyId, fyId: s.fyId } : { token: null });
    // the answers kept on the phone for a weak network are this user's (and company's) own
    setCacheScope(c ? `c:${c.mobile}` : s?.companyId ? `s:${s.user.id}:${s.companyId}:${s.fyId ?? 0}` : '');
  }, []);

  const signOut = useCallback(async (reason?: string) => {
    setSignedOutReason(reason ?? null);
    await unregisterPush();
    apply(null, null);
    clearCache();
    await setJson(KEY, null);
  }, [apply]);

  // start-up: the saved sign-in, checked with the server (firms / companies may have changed since)
  useEffect(() => {
    setOnUnauthorized((reason) => { void signOut(reason); });
    void (async () => {
      const saved = await getJson<CustomerState & SalesState>(KEY);
      if (saved?.token) {
        if (VARIANT === 'customer' && saved.mobile) {
          apply(saved, null);
          setReady(true);
          try {
            const me = await get<{ mobile: string; accounts: PortalAccount[] }>('/portal/me');
            const accountId = me.accounts.some((a) => a.id === saved.accountId) ? saved.accountId : me.accounts[0]?.id;
            const next = { ...saved, accounts: me.accounts, accountId };
            apply(next, null);
            await setJson(KEY, next);
          } catch (e) {
            if (e instanceof ApiError && e.status === 401) await signOut();
            else if (e instanceof ApiError && (e.code === 'APP_ACCESS_OFF' || e.code === 'SHARED_NUMBER')) await signOut(e.message);
          }
        } else if (VARIANT === 'sales' && saved.user) {
          apply(null, saved);
          setReady(true);
          try {
            const user = await get<StaffUser>('/auth/me');
            const companyId = homeOf(user, saved.companyId);
            const next = { ...saved, user, companyId, fyId: companyId ? fyOf(user.companies.find((c) => c.id === companyId)) : null };
            apply(null, next);
            await setJson(KEY, next);
          } catch (e) { if (e instanceof ApiError && e.status === 401) await signOut(); }
        }
        void registerForPush();
      }
      setReady(true);
    })();
    return () => setOnUnauthorized(null);
  }, [apply, signOut]);

  const signInCustomer = useCallback(async (token: string, mobile: string, accounts: PortalAccount[]) => {
    setSignedOutReason(null);
    const c = { token, mobile, accounts, accountId: accounts[0]?.id ?? 0 };
    apply(c, null);
    await setJson(KEY, c);
    void registerForPush();
  }, [apply]);

  const selectAccount = useCallback(async (id: number) => {
    if (!customer) return;
    const c = { ...customer, accountId: id };
    apply(c, null);
    await setJson(KEY, c);
  }, [customer, apply]);

  const signInSales = useCallback(async (token: string, user: StaffUser) => {
    // one group of companies (the usual): straight in; several groups: the user picks one
    const home = homeOf(user, null);
    const s = { token, user, companyId: home, fyId: fyOf(user.companies.find((c) => c.id === home)) };
    apply(null, s);
    await setJson(KEY, s);
    void registerForPush();
  }, [apply]);

  const selectCompany = useCallback(async (id: number) => {
    if (!sales) return;
    const home = homeOf(sales.user, id) ?? id;
    const s = { ...sales, companyId: home, fyId: fyOf(sales.user.companies.find((c) => c.id === home)) };
    apply(null, s);
    await setJson(KEY, s);
  }, [sales, apply]);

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
