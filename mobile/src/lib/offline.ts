/**
 * Weak network (both apps): the last answer of every screen is kept on the phone, so a screen opened with no
 * connection shows what it showed last time instead of an error, and the bar at the top says the figures are from
 * then. Kept per signed-in user and company; wiped at sign-out. Nothing is kept on the web preview but in memory.
 *
 * Also the connection state: whether the last request reached the server (the bar shows while it did not).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

type Entry<T = unknown> = { at: number; data: T };
const web = Platform.OS === 'web';
const MAX_BYTES = 1_500_000;
const MAX_FILES = 250;
const mem = new Map<string, Entry>();
let scope = '';

/** whose answers these are (user / mobile and company): set by the session */
export const setCacheScope = (s: string) => { scope = s; };

const dir = () => {
  const d = new Directory(Paths.document, 'yf-cache');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};
/** a short stable name for a path (FNV-1a) */
const nameOf = (key: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36) + '-' + key.length.toString(36) + '.json';
};

export async function readCache<T>(path: string): Promise<Entry<T> | null> {
  if (!scope) return null;
  const key = scope + '|' + path;
  const m = mem.get(key);
  if (m) return m as Entry<T>;
  if (web) return null;
  try {
    const f = new File(dir(), nameOf(key));
    if (!f.exists) return null;
    const e = JSON.parse(await f.text()) as Entry<T> & { key: string };
    if (e.key !== key) return null; // a different path with the same name
    mem.set(key, e);
    return e;
  } catch { return null; }
}

export async function writeCache(path: string, data: unknown) {
  if (!scope) return;
  const key = scope + '|' + path;
  const e = { at: Date.now(), data };
  mem.set(key, e);
  if (web) return;
  try {
    const s = JSON.stringify({ ...e, key });
    if (s.length > MAX_BYTES) return;
    const d = dir();
    const f = new File(d, nameOf(key));
    await f.write(s);
    // keep the folder small: the oldest answers go first
    const files = d.list().filter((x): x is File => x instanceof File);
    if (files.length > MAX_FILES) {
      files.sort((a, b) => (a.modificationTime ?? 0) - (b.modificationTime ?? 0)).slice(0, files.length - MAX_FILES).forEach((x) => { try { x.delete(); } catch { /* gone */ } });
    }
  } catch { /* a full phone: the screen still works, only not offline */ }
}

/** sign-out: nothing of this user stays on the phone */
export function clearCache() {
  mem.clear();
  scope = '';
  if (web) return;
  try { const d = new Directory(Paths.document, 'yf-cache'); if (d.exists) d.delete(); } catch { /* nothing kept */ }
}

/* ------------------------------------------------------------------ connection state */
type Listener = () => void;
const listeners = new Set<Listener>();
let online = true;
/** screens showing saved figures, and since when (the oldest shown) */
const stale = new Map<number, number>();
let seq = 0;
const emit = () => listeners.forEach((l) => l());

export const netState = () => ({ online, staleSince: stale.size ? Math.min(...stale.values()) : null });
export function subscribeNet(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }
/** set by the API client after every request: reached the server or not */
export function markOnline(v: boolean) { if (v !== online) { online = v; emit(); } }
/** a screen shows saved figures from `at` (null: fresh again); returns its handle */
export function markStale(id: number | null, at: number | null): number {
  const k = id ?? ++seq;
  if (at === null) stale.delete(k); else stale.set(k, at);
  emit();
  return k;
}
