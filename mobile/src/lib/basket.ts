/**
 * The order being put together (Customer app: from Today's rates; Sales app: for a party), shared by the
 * "add items" and "review" screens. Kept in memory: an order is placed in one sitting.
 */
import { useSyncExternalStore } from 'react';

export type BasketLine = {
  key: string; itemId: number; itemName: string; brandId: number | null; brandName: string | null; grade: string | null;
  /** the rate of the chosen payment term (VND, or Dhara = VND + the day's difference) */
  listRate: number; /** the list's VND rate */ vndRate: number;
  qty: number; /** an offer below the listed rate; null = the listed rate */ offer: number | null; gstRate?: number;
};
/** payment term of the sauda: credit days (VND up to 1 day, Dhara beyond) and the list's Dhara difference */
type Term = { creditDays: number | null; dharaExtra: number; vndDays: number };
type State = { partyId: number | null; partyName: string | null; lines: BasketLine[]; remark: string; term: Term };

const NO_TERM: Term = { creditDays: null, dharaExtra: 1, vndDays: 1 };
let state: State = { partyId: null, partyName: null, lines: [], remark: '', term: NO_TERM };
const termRate = (vnd: number, t: Term) => (t.creditDays !== null && t.creditDays > t.vndDays ? Math.round((vnd + t.dharaExtra) * 100) / 100 : vnd);
const subs = new Set<() => void>();
const set = (s: State) => { state = s; subs.forEach((f) => f()); };

export const lineKey = (r: { itemId: number; brandId: number | null; grade: string | null }) => `${r.itemId}|${r.brandId ?? ''}|${r.grade ?? ''}`;

export const basket = {
  get: () => state,
  setParty: (partyId: number | null, partyName: string | null) => set({ ...state, partyId, partyName }),
  /** add a yarn at its VND list rate (shown at the chosen term's rate) */
  add: (l: Omit<BasketLine, 'key' | 'qty' | 'offer' | 'listRate' | 'vndRate'> & { listRate: number; qty?: number }) => {
    const key = lineKey(l);
    if (state.lines.some((x) => x.key === key)) return;
    set({ ...state, lines: [...state.lines, { ...l, key, vndRate: l.listRate, listRate: termRate(l.listRate, state.term), qty: l.qty ?? 0, offer: null }] });
  },
  /** choose VND / Dhara (credit days): every line takes that term's rate */
  setTerm: (t: Partial<Term>) => {
    const term = { ...state.term, ...t };
    set({ ...state, term, lines: state.lines.map((l) => ({ ...l, listRate: termRate(l.vndRate, term) })) });
  },
  update: (key: string, patch: Partial<Pick<BasketLine, 'qty' | 'offer'>>) => set({ ...state, lines: state.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }),
  remove: (key: string) => set({ ...state, lines: state.lines.filter((l) => l.key !== key) }),
  setRemark: (remark: string) => set({ ...state, remark }),
  clear: () => set({ partyId: null, partyName: null, lines: [], remark: '', term: NO_TERM }),
  /** what the ERP takes */
  payload: () => state.lines.filter((l) => l.qty > 0).map((l) => ({ itemId: l.itemId, brandId: l.brandId, grade: l.grade, qty: l.qty, rate: l.offer && l.offer > 0 ? l.offer : null }))
};

export function useBasket() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, basket.get, basket.get);
}
