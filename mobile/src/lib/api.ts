/**
 * The ERP's API, as both apps use it. One place for the address, the sign-in header, the company headers (Sales app),
 * timeouts and turning the server's errors into plain sentences.
 *
 * Staying signed in: requests carry a short access token (15 minutes). Shortly before it runs out — or when the server
 * says it has — the refresh token is traded for a new pair, once at a time however many requests are waiting, and the
 * request goes again. Only the server refusing the refresh token signs out; no connection keeps the sign-in.
 */
import { API_URL } from './config';
import { markOnline } from './offline';
import { t } from './i18n';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) { super(message); }
  /** no connection to the server (not an answer from it) */
  get offline() { return this.status === 0; }
}

type Auth = { token: string | null; refreshToken?: string | null; companyId?: number | null; fyId?: number | null };
export type Tokens = { token: string; refreshToken: string };
let auth: Auth = { token: null };
let onTokens: ((t: Tokens) => void) | null = null;
/** the signed-in token (for reports sent outside the normal calls) */
export const authToken = () => auth.token;
let onUnauthorized: ((reason?: string) => void) | null = null;
/** the server's answers that end a customer's sign-in for good: the firm / party group is blocked, or the number is shared */
const SIGN_OUT_CODES = ['APP_ACCESS_OFF', 'SHARED_NUMBER'];

/** set by the session: every request carries this sign-in */
export const setAuth = (a: Auth) => { auth = a; };
/** the session keeps the new pair after each refresh */
export const setOnTokens = (fn: ((t: Tokens) => void) | null) => { onTokens = fn; };

/** when the access token runs out (ms), from its own claims; 0 when it cannot be read */
function expiryOf(jwt: string) {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = globalThis.atob(part + '='.repeat((4 - (part.length % 4)) % 4));
    return Number((JSON.parse(json) as { exp?: number }).exp ?? 0) * 1000;
  } catch { return 0; }
}

let refreshing: Promise<boolean> | null = null;
/**
 * Trade the refresh token for a new pair (one trade at a time). True: renewed. False: the server ended the sign-in
 * (the app signs out). Throws when the server cannot be reached: the sign-in stays for the next try.
 */
export function refreshNow(): Promise<boolean> {
  if (!auth.refreshToken) return Promise.resolve(false);
  refreshing ??= (async () => {
    const used = auth.refreshToken!;
    let res: Response;
    try {
      res = await fetch(apiUrl('/app/refresh'), { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: used }) });
    } catch {
      markOnline(false);
      throw new ApiError(0, t('No internet connection. Please check your network and try again.'));
    }
    markOnline(true);
    const data = (await res.json().catch(() => null)) as (Tokens & { error?: { code?: string; message?: string } }) | null;
    if (res.ok && data?.token && data.refreshToken) {
      // a sign-out (or another sign-in) while this was on its way keeps what it set
      if (auth.refreshToken !== used) return !!auth.token;
      auth = { ...auth, token: data.token, refreshToken: data.refreshToken };
      onTokens?.({ token: data.token, refreshToken: data.refreshToken });
      return true;
    }
    if (res.status === 401 || res.status === 403) {
      if (auth.refreshToken === used) {
        const code = data?.error?.code;
        onUnauthorized?.(code && SIGN_OUT_CODES.includes(code) && data?.error?.message ? t(data.error.message) : undefined);
      }
      return false;
    }
    throw new ApiError(res.status, t('Something went wrong on the server. Please try again.'));
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/** renew a token about to run out before using it (requests, and downloads that carry the sign-in themselves) */
export async function freshAuth() {
  if (!auth.token || !auth.refreshToken) return;
  const exp = expiryOf(auth.token);
  if (exp && exp - Date.now() < 60_000) await refreshNow();
}
/** called when the server says the sign-in is no longer valid (signed out elsewhere, user disabled, expired) */
export const setOnUnauthorized = (fn: ((reason?: string) => void) | null) => { onUnauthorized = fn; };
export const authHeaders = (): Record<string, string> => ({
  ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
  ...(auth.companyId ? { 'x-company-id': String(auth.companyId) } : {}),
  ...(auth.fyId ? { 'x-fy-id': String(auth.fyId) } : {})
});
export const apiUrl = (path: string) => `${API_URL}/api${path}`;

export async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: { timeoutMs?: number; signal?: AbortSignal; retried?: boolean } = {}): Promise<T> {
  await freshAuth();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 30_000);
  opts.signal?.addEventListener('abort', () => ctl.abort());
  let res: Response;
  const sent = auth.token;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...authHeaders() },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctl.signal
    });
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    markOnline(false);
    throw new ApiError(0, t(ctl.signal.aborted ? 'The server is taking too long. Please try again.' : 'No internet connection. Please check your network and try again.'));
  } finally {
    clearTimeout(timer);
  }
  markOnline(true);
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: unknown; fields?: { message: string }[] } } | null)?.error;
    // validation: the field's own message reads better than "lines.0.qty: …"
    // in the chosen language when the dictionary has the sentence (a CODE: message is read by the app, as sent)
    const raw = err?.fields?.[0]?.message || err?.message || (res.status >= 500 ? 'Something went wrong on the server. Please try again.' : `Request failed (${res.status})`);
    const msg = /^[A-Z_]+:/.test(raw) ? raw : t(raw);
    if (res.status === 401 && auth.token) {
      // the access token ran out (or the server restarted its keys): renew once and go again
      // (renewed by another request meanwhile: just go again with the new one)
      if (auth.refreshToken && !opts.retried) {
        if (auth.token !== sent || (await refreshNow())) return request<T>(method, path, body, { ...opts, retried: true });
      } else onUnauthorized?.();
    } else if (res.status === 403 && auth.token && err?.code && SIGN_OUT_CODES.includes(err.code)) onUnauthorized?.(msg);
    throw new ApiError(res.status, msg, err?.code, err?.details);
  }
  return data as T;
}
export const get = <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, { signal });
export const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body);
export const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);

/** a query string from the set values */
export const qs = (o: Record<string, string | number | boolean | null | undefined>) => {
  const p = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return p.length ? `?${p.join('&')}` : '';
};
