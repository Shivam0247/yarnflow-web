/** The approvals count on the tab bar, set by whichever screen last loaded the queue (Home, Approvals) */
import { useSyncExternalStore } from 'react';

let n = 0;
const subs = new Set<() => void>();
export const setPendingCount = (v: number) => { if (v !== n) { n = v; subs.forEach((f) => f()); } };
export const usePendingCount = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => n, () => n);
