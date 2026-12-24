/** The sauda being booked (design: one company · one denier): denier → grade → lot → kg → counter offer → confirm. */
import { useSyncExternalStore } from 'react';

export type SaudaDraft = {
  itemId: number; brandId: number | null; company: string; denier: string; type: string; grade: string; lot: string | null; qty: number;
  listRate: number; offer: number | null; gstRate: number; note: string; shipToId: number | null;
};
let draft: SaudaDraft | null = null;
const subs = new Set<() => void>();
export const sauda = {
  get: () => draft,
  set: (d: SaudaDraft | null) => { draft = d; subs.forEach((f) => f()); },
  patch: (p: Partial<SaudaDraft>) => { if (draft) { draft = { ...draft, ...p }; subs.forEach((f) => f()); } }
};
export const useSauda = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, sauda.get, sauda.get);
export const rateUsed = (d: SaudaDraft) => (d.offer && d.offer > 0 ? d.offer : d.listRate);
