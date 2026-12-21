/**
 * Small in-memory cache for results that are slow to compute on the full data.
 * Every save (any write request) moves the version on, so nothing stale is served after a change
 * (results marked `masters` move on only when a master changes) —
 * except where `swr` is asked for: then the last answer is returned at once and a fresh one is worked out
 * in the background (used for the dashboard and the assistant's insights).
 */
let ver = 0;
/** masters (parties, brokers, items, books…) change far less often than documents: they get their own version */
let mver = 0;
/** differs per server start, so a version remembered by a browser never matches a different run */
const boot = Date.now().toString(36);
export const bump = (masters = true) => { ver++; if (masters) mver++; };
/** version of the master lists, sent to the browser so it re-downloads them only when they changed */
export const mastersVersion = () => boot + '.' + mver;
interface Rec { at: number; ver: number; p: Promise<unknown>; val?: unknown; has: boolean; busy: boolean }
const store = new Map<string, Rec>();
export function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>, opts: { swr?: boolean; masters?: boolean } = {}): Promise<T> {
  // a result built only from masters stays valid until a master changes (documents being saved do not touch it)
  const cur = () => (opts.masters ? mver : ver);
  const now = cur();
  const e = store.get(key);
  const fresh = e && e.ver === now && Date.now() - e.at < ttlMs;
  if (e && fresh) return e.p as Promise<T>;
  if (e && opts.swr && e.has) {
    if (!e.busy) {
      e.busy = true;
      const v0 = cur();
      fn().then((v) => store.set(key, { at: Date.now(), ver: v0, p: Promise.resolve(v), val: v, has: true, busy: false }))
        .catch(() => { e.busy = false; });
    }
    return Promise.resolve(e.val as T);
  }
  const rec: Rec = { at: Date.now(), ver: now, p: fn(), has: false, busy: false };
  store.set(key, rec);
  rec.p.then((v) => { rec.val = v; rec.has = true; }).catch(() => { if (store.get(key) === rec) store.delete(key); });
  return rec.p as Promise<T>;
}
/** whether a result is held for this key (fresh or not) */
export const holds = (key: string) => !!store.get(key)?.has;

/* ----------------------------------------------------------------------------------------------------------------
 * Channels: results that depend on one kind of data only (stock: purchases, dispatches, returns, sales) are kept
 * until a save of that kind, not until any save. Right after such a save, the views used in the last hour are worked
 * out again in the background (one at a time), so the next person to open them gets them at once.
 * -------------------------------------------------------------------------------------------------------------- */
const chans = new Map<string, number>();
const warmers = new Map<string, { chan: string; ttl: number; fn: () => Promise<unknown>; at: number }>();
const rewarmT = new Map<string, ReturnType<typeof setTimeout>>();
export function bumpChan(chan: string) {
  const old = chans.get(chan) ?? 0; chans.set(chan, old + 1);
  for (const k of [...store.keys()]) if (k.startsWith(chan + '#' + old + '|')) store.delete(k);
  clearTimeout(rewarmT.get(chan));
  rewarmT.set(chan, setTimeout(() => void rewarm(chan), 1500));
}
async function rewarm(chan: string) {
  const hour = Date.now() - 3_600_000;
  const list = [...warmers.entries()].filter(([, w]) => w.chan === chan && w.at > hour).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
  for (const [key, w] of list) { try { await memoChan(chan, key, w.ttl, w.fn as () => Promise<unknown>, false); } catch { /* next save */ } }
}
export function memoChan<T>(chan: string, key: string, ttlMs: number, fn: () => Promise<T>, used = true): Promise<T> {
  if (used) warmers.set(key, { chan, ttl: ttlMs, fn, at: Date.now() });
  const k = chan + '#' + (chans.get(chan) ?? 0) + '|' + key;
  const e = store.get(k);
  if (e && Date.now() - e.at < ttlMs) return e.p as Promise<T>;
  const rec: Rec = { at: Date.now(), ver: 0, p: fn(), has: false, busy: false };
  store.set(k, rec);
  rec.p.then((v) => { rec.val = v; rec.has = true; }).catch(() => { if (store.get(k) === rec) store.delete(k); });
  return rec.p as Promise<T>;
}
