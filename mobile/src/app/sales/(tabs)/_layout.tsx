/** Sales app tabs (design: Sales · Tab bar) — Home, Approvals, Customers, Collections, Rates, Stock */
import { TabsLayout } from '@/ui/layout';
import { useSalesTabs } from '@/ui/salesTabs';

export default function SalesTabs() {
  return <TabsLayout tabs={useSalesTabs()} />;
}
