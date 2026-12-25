/**
 * The yarn catalogue (company → denier → grade → rate, lots), fetched once and shared by Home, Yarn rates and the
 * denier screen; refreshed when it is more than a minute old. The last one is kept on the phone (lib/offline): shown at
 * once on opening, and with no connection (a sauda still needs the server, which checks the rate is today's).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, get } from './api';
import { VARIANT } from './config';
import { readCache, writeCache } from './offline';

export type Hold = { so: string; party: string; qty: number };
export type Lot = { no: string; made: string | null; ageDays: number; total: number; boxes: number; reserved: number; pending: number; free: number; res: Hold[]; pend: Hold[] };
export type GradeCell = { rate: number; minRate: number | null; change: number | null; lots: Lot[]; free: number; reserved: number; pending: number };
/** a yarn as offered: one item of one brand (the brand is the "company" it is listed under) */
export type Denier = { itemId: number; brandId: number | null; name: string; type: string; lustre: string | null; description: string | null; gstRate: number; change: number | null; grades: Record<string, GradeCell> };
export type Company = { name: string; brandId: number | null; deniers: Denier[] };
/** open: false when the list's "valid till" has passed — no saudas until the office publishes the next */
export type Terms = { vndDays: number; dharaDays: number };
/** every rate is the VND rate (pay in 1 day); Dhara (15 days) = rate + dharaExtra (usually ₹1, set by the office daily) */
export type Catalog = { date: string | null; publishedAt: string | null; validTill: string | null; open: boolean; dharaExtra?: number; terms?: Terms; grades: string[]; companies: Company[] };

export const DEFAULT_TERMS: Terms = { vndDays: 1, dharaDays: 15 };
export const termsOf = (cat: Pick<Catalog, 'terms'> | null | undefined): Terms => cat?.terms ?? DEFAULT_TERMS;
export const dharaExtraOf = (cat: Pick<Catalog, 'dharaExtra'> | null | undefined) => cat?.dharaExtra ?? 1;
/** the rate for these credit days: VND up to its day, Dhara (rate + the difference) beyond */
export const rateForDays = (vnd: number, days: number, cat: Pick<Catalog, 'dharaExtra' | 'terms'> | null | undefined) =>
  days > termsOf(cat).vndDays ? Math.round((vnd + dharaExtraOf(cat)) * 100) / 100 : vnd;

let state: { data: Catalog | null; error: ApiError | null; at: number; loading: boolean } = { data: null, error: null, at: 0, loading: false };
const subs = new Set<() => void>();
const set = (s: Partial<typeof state>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };

let acct: number | null = null;
let gen = 0; // bumped when the firm changes: a fetch begun for the firm before is not kept
const accountQs = () => (acct ? `?accountId=${acct}` : '');

export async function loadCatalog(force = false) {
  if (state.loading || (!force && state.data && Date.now() - state.at < 60_000)) return;
  const mine = gen;
  set({ loading: true });
  const path = VARIANT === 'sales' ? '/sales-app/catalog' : '/portal/catalog' + accountQs();
  // the one kept from last time, at once, while the fresh one loads
  if (!state.data) void readCache<Catalog>(path).then((c) => { if (c && mine === gen && !state.data) set({ data: c.data }); });
  try {
    const data = await get<Catalog>(path);
    if (mine === gen) set({ data, error: null, at: Date.now(), loading: false });
    void writeCache(path, data);
  } catch (e) {
    if (mine === gen) {
      const kept = state.data ?? (await readCache<Catalog>(path))?.data ?? null;
      set({ data: kept, error: e instanceof ApiError ? e : new ApiError(0, String(e)), loading: false });
    }
  } finally {
    // the firm changed while this was out: fetch the new firm's for the screens showing it
    if (mine !== gen) {
      set({ loading: false });
      if (subs.size && acct) void loadCatalog(true);
    }
  }
}
/** the Customer app's catalogue follows the firm being looked at: changing it refetches for the screens on show */
export const setCatalogAccount = (id: number | null) => {
  if (id === acct) return;
  acct = id; gen++;
  const busy = state.loading;
  set({ data: null, error: null, at: 0, loading: busy });
  if (!busy && subs.size && id) void loadCatalog(true);
};

export function useCatalog() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
  useEffect(() => { void loadCatalog(); }, []);
  return { ...s, reload: () => loadCatalog(true) };
}

/**
 * the grade the rate screens open on: A+ when it is sold, else the grade with today's rate for the most deniers
 * (the old grade master starts with grades hardly any yarn is rated in)
 */
export function mainGrade(cat: Catalog | null | undefined): string | undefined {
  if (!cat?.grades.length) return undefined;
  if (cat.grades.includes('A+')) return 'A+';
  const n = new Map<string, number>();
  for (const co of cat.companies) for (const d of co.deniers) for (const g of Object.keys(d.grades)) n.set(g, (n.get(g) ?? 0) + 1);
  return [...cat.grades].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0))[0];
}

/** the grade a company's (brand's) list opens on: A+ when it sells it, else the grade most of its deniers are rated in */
export function mainGradeOf(co: Company | null | undefined, order: string[] = []): string | undefined {
  if (!co?.deniers.length) return undefined;
  const n = new Map<string, number>();
  for (const d of co.deniers) for (const g of Object.keys(d.grades)) n.set(g, (n.get(g) ?? 0) + 1);
  if (n.has('A+')) return 'A+';
  return [...n.keys()].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || order.indexOf(a) - order.indexOf(b))[0];
}

/** a denier of a company: the item of that brand (no brand given: the first brand it is offered in) */
export const findDenier = (c: Catalog | null, itemId: number, brandId?: number | null) => {
  let first: { co: Company; d: Denier } | null = null;
  for (const co of c?.companies ?? []) for (const d of co.deniers) if (d.itemId === itemId) {
    if (brandId === undefined || brandId === null || Number.isNaN(brandId) || (d.brandId ?? 0) === brandId) return { co, d };
    first ??= { co, d };
  }
  return brandId ? null : first;
};
/** route params of a denier: its item and brand */
export const denierParams = (d: { itemId: number; brandId: number | null }, grade?: string | null) => ({ itemId: String(d.itemId), ...(d.brandId ? { brandId: String(d.brandId) } : {}), ...(grade ? { grade } : {}) });
/** the brand asked for in route params (absent = any) */
export const brandParam = (v: string | undefined) => (v ? Number(v) : undefined);
