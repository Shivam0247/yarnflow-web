/** the Sales app's tabs (design: Sales · Tab bar) — Home, Approvals, Customers, Collections, Rates, Stock */
import { usePendingCount } from '@/lib/pending';
import type { TabDef } from './layout';

export const SALES_TABS: TabDef[] = [
  { name: 'home', href: '/sales/home', label: 'Home', icon: 'home' },
  { name: 'approvals', href: '/sales/approvals', label: 'Approvals', icon: 'approvals' },
  { name: 'customers', href: '/sales/customers', label: 'Customers', icon: 'users' },
  { name: 'collections', href: '/sales/collections', label: 'Collections', icon: 'book' },
  { name: 'rates', href: '/sales/rates', label: 'Rates', icon: 'yarn' },
  { name: 'stock', href: '/sales/stock', label: 'Stock', icon: 'stock' }
];

/** the tabs with the approvals count on them (set by Home / Approvals) */
export function useSalesTabs() {
  const pending = usePendingCount();
  return SALES_TABS.map((t) => (t.name === 'approvals' ? { ...t, badge: pending } : t));
}
