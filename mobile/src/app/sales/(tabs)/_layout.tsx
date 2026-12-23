/** Sales app tabs (design: Sales · Tab bar) — Home, Approvals, Customers, Collections, Rates, Stock */
import { usePendingCount } from '@/lib/pending';
import { TabsLayout } from '@/ui/layout';

export default function SalesTabs() {
  const pending = usePendingCount();
  return (
    <TabsLayout tabs={[
      { name: 'home', href: '/sales/home', label: 'Home', icon: 'home' },
      { name: 'approvals', href: '/sales/approvals', label: 'Approvals', icon: 'approvals', badge: pending },
      { name: 'customers', href: '/sales/customers', label: 'Customers', icon: 'users' },
      { name: 'collections', href: '/sales/collections', label: 'Collections', icon: 'book' },
      { name: 'rates', href: '/sales/rates', label: 'Rates', icon: 'yarn' },
      { name: 'stock', href: '/sales/stock', label: 'Stock', icon: 'stock' }
    ]} />
  );
}
