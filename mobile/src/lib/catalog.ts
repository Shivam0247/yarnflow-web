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

export async function loadCatalog(force = false) {
  if (state.loading || (!force && state.data && Date.now() - state.at < 60_000)) return;
  set({ loading: true });
  try {
    const data = await get<Catalog>(VARIANT === 'sales' ? '/sales-app/catalog' : '/portal/catalog' + accountQs());
    set({ data, error: null, at: Date.now(), loading: false });
  } catch (e) {
    set({ error: e instanceof ApiError ? e : new ApiError(0, String(e)), loading: false });
  }
}
let acct: number | null = null;
const accountQs = () => (acct ? `?accountId=${acct}` : '');
/** the Customer app's catalogue follows the firm being looked at */
export const setCatalogAccount = (id: number | null) => { if (id !== acct) { acct = id; state = { data: null, error: null, at: 0, loading: false }; } };

export function useCatalog() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
  useEffect(() => { void loadCatalog(); }, []);
  return { ...s, reload: () => loadCatalog(true) };
}

/** a denier of a company */
export const findDenier = (c: Catalog | null, itemId: number) => {
  for (const co of c?.companies ?? []) for (const d of co.deniers) if (d.itemId === itemId) return { co, d };
  return null;
};
