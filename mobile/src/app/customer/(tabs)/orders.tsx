/** Customer app · My orders */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { OrderRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { OrderLine } from '@/ui/bits';
import { Button, Segments } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';

type F = 'PENDING' | 'ALL' | 'DONE' | 'CANCELLED';

export default function Orders() {
  const { account } = useSession();
  const [f, setF] = useState<F>('PENDING');
  const { data, error, loading, refreshing, reload } = useApi<OrderRow[]>(account ? `/portal/orders${qs({ accountId: account.id, status: f === 'ALL' ? '' : f, limit: 100 })}` : null);

  return (
    <Page header={<TitleHeader title="My orders" subtitle={account?.name} right={<Button small primary title="New" icon="plus" onPress={() => router.push('/customer/order/new')} />} />}
      refreshing={refreshing} onRefresh={reload} gap={12}>
      <Segments<F> value={f} onChange={setF} options={[{ value: 'PENDING', label: 'In progress' }, { value: 'DONE', label: 'Dispatched' }, { value: 'CANCELLED', label: 'Cancelled' }, { value: 'ALL', label: 'All' }]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.length ? (
        <Empty icon="orders" title={f === 'PENDING' ? 'No orders in progress' : 'No orders here'} text="Orders you place in the app, and orders our team books for you, show here." />
      ) : (
        <View>{data.map((o, i) => <OrderLine key={o.id} o={o} last={i === data.length - 1} onPress={() => router.push(`/customer/order/${o.id}`)} />)}</View>
      )}
    </Page>
  );
}
