/** Customer app tabs (design: Component · Tab bar) — Home, Yarn rates, Saudas, Accounts, Profile */
import { useEffect } from 'react';
import { setCatalogAccount } from '@/lib/catalog';
import { useSession } from '@/lib/session';
import { CUST_TABS as TABS } from '@/ui/cust';
import { TabsLayout } from '@/ui/layout';

export default function CustomerTabs() {
  const { account } = useSession();
  useEffect(() => { setCatalogAccount(account?.id ?? null); }, [account?.id]);
  return <TabsLayout tabs={TABS} padH={6} />;
}
