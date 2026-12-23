/** Customer app tabs: Home, Rates, Orders, Bills, Account (same tab bar as the Sales design) */
import { TabsLayout } from '@/ui/layout';

const TABS = [
  { name: 'home', href: '/customer/home', label: 'Home', icon: 'home' as const },
  { name: 'rates', href: '/customer/rates', label: 'Rates', icon: 'yarn' as const },
  { name: 'orders', href: '/customer/orders', label: 'Orders', icon: 'orders' as const },
  { name: 'bills', href: '/customer/bills', label: 'Bills', icon: 'file' as const },
  { name: 'account', href: '/customer/account', label: 'Account', icon: 'wallet' as const }
];

export default function CustomerTabs() {
  return <TabsLayout tabs={TABS} />;
}
