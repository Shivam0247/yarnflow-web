/**
 * The yarn catalogue (company → denier → grade → rate, lots), fetched once and shared by Home, Yarn rates and the
 * denier screen; refreshed when it is more than a minute old.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, get } from './api';
import { VARIANT } from './config';

export type Hold = { so: string; party: string; qty: number };
export type Lot = { no: string; made: string | null; ageDays: number; total: number; boxes: number; reserved: number; pending: number; free: number; res: Hold[]; pend: Hold[] };
export type GradeCell = { rate: number; minRate: number | null; change: number | null; lots: Lot[]; free: number; reserved: number; pending: number };
export type Denier = { itemId: number; name: string; type: string; lustre: string | null; description: string | null; gstRate: number; change: number | null; grades: Record<string, GradeCell> };
export type Company = { name: string; brandId: number | null; deniers: Denier[] };
export type Catalog = { date: string | null; publishedAt: string | null; grades: string[]; companies: Company[] };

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
  try {
    const data = await get<Catalog>(VARIANT === 'sales' ? '/sales-app/catalog' : '/portal/catalog' + accountQs());
    if (mine === gen) set({ data, error: null, at: Date.now(), loading: false });
  } catch (e) {
    if (mine === gen) set({ error: e instanceof ApiError ? e : new ApiError(0, String(e)), loading: false });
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

/** a denier of a company */
export const findDenier = (c: Catalog | null, itemId: number) => {
  for (const co of c?.companies ?? []) for (const d of co.deniers) if (d.itemId === itemId) return { co, d };
  return null;
};
