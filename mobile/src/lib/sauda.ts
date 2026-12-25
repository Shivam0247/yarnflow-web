/** The sauda just sent, kept for the Sauda sent screen (booked on one screen: yarn → kg → payment → send). */
import { useSyncExternalStore } from 'react';

export type SaudaDraft = {
  itemId: number; brandId: number | null; company: string; denier: string; type: string; grade: string; lot: string | null; qty: number;
  /** the list's VND rate */ listRate: number; /** the rate of the payment term chosen (VND, or Dhara = VND + the day's difference) */ rate: number;
  creditDays: number; term: 'VND' | 'DHARA'; offer: number | null; gstRate: number; note: string; shipToId: number | null; billTo: string;
};
let draft: SaudaDraft | null = null;
const subs = new Set<() => void>();
export const sauda = {
  get: () => draft,
  set: (d: SaudaDraft | null) => { draft = d; subs.forEach((f) => f()); }
};
export const useSauda = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, sauda.get, sauda.get);
