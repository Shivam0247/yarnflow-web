/**
 * The order being put together (Customer app: from Today's rates; Sales app: for a party), shared by the
 * "add items" and "review" screens. Kept in memory: an order is placed in one sitting.
 */
import { useSyncExternalStore } from 'react';

export type BasketLine = {
  key: string; itemId: number; itemName: string; brandId: number | null; brandName: string | null; grade: string | null;
  listRate: number; qty: number; /** an offer below the listed rate; null = the listed rate */ offer: number | null; gstRate?: number;
};
type State = { partyId: number | null; partyName: string | null; lines: BasketLine[]; remark: string };

let state: State = { partyId: null, partyName: null, lines: [], remark: '' };
const subs = new Set<() => void>();
const set = (s: State) => { state = s; subs.forEach((f) => f()); };

export const lineKey = (r: { itemId: number; brandId: number | null; grade: string | null }) => `${r.itemId}|${r.brandId ?? ''}|${r.grade ?? ''}`;

export const basket = {
  get: () => state,
  setParty: (partyId: number | null, partyName: string | null) => set({ ...state, partyId, partyName }),
  add: (l: Omit<BasketLine, 'key' | 'qty' | 'offer'> & { qty?: number }) => {
    const key = lineKey(l);
    if (state.lines.some((x) => x.key === key)) return;
    set({ ...state, lines: [...state.lines, { ...l, key, qty: l.qty ?? 0, offer: null }] });
  },
  update: (key: string, patch: Partial<Pick<BasketLine, 'qty' | 'offer'>>) => set({ ...state, lines: state.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }),
  remove: (key: string) => set({ ...state, lines: state.lines.filter((l) => l.key !== key) }),
  setRemark: (remark: string) => set({ ...state, remark }),
  clear: () => set({ partyId: null, partyName: null, lines: [], remark: '' }),
  /** what the ERP takes */
  payload: () => state.lines.filter((l) => l.qty > 0).map((l) => ({ itemId: l.itemId, brandId: l.brandId, grade: l.grade, qty: l.qty, rate: l.offer && l.offer > 0 ? l.offer : null }))
};

export function useBasket() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, basket.get, basket.get);
}
