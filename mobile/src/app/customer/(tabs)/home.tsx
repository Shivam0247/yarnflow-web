/** Customer app · Home: what we owe each other, today's rates, my orders */
import { router } from 'expo-router';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { date, greeting, kg, lakhs, plural, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { CustomerHome } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { OrderLine, RateLine, Tile } from '@/ui/bits';
import { Button, Card, IconButton, SectionHead, Tag, Txt } from '@/ui/kit';
import { BrandHeader, Empty, ErrorView, Loading, Page } from '@/ui/layout';

export default function Home() {
  const { account, customer } = useSession();
  const { data, error, loading, refreshing, reload } = useApi<CustomerHome>(account ? `/portal/home${qs({ accountId: account.id })}` : null);
  const many = (customer?.accounts.length ?? 0) > 1;

  return (
    <Page
      header={<BrandHeader title={account?.name ?? ''} subtitle={`${greeting()} · ${account?.companyName ?? ''}`}
        right={many ? <IconButton name="building" label="Switch firm" onPress={() => router.push('/customer/firm')} /> : undefined} />}
      refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          <Card filled>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Txt size={13} color="t3">{data.outstanding.net < 0 ? 'Your advance with us' : 'Your outstanding'}</Txt>
                <Txt size={28} lh={34} w={600} num>{rupees(Math.abs(data.outstanding.net))}</Txt>
                <Txt size={13} color="t2">{data.outstanding.bills ? plural(data.outstanding.bills, 'bill') + ' to pay' : data.outstanding.net > 0 ? 'Earlier balance to pay' : 'Nothing to pay'}{data.lastPayment ? ` · last paid ${date(data.lastPayment.date)}` : ''}</Txt>
              </View>
              <Button small primary title="Details" onPress={() => router.push('/customer/outstanding')} />
            </View>
            {(data.outstanding.overdue > 0 || data.outstanding.dueSoon > 0) && (
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {data.outstanding.overdue > 0 && <Tag tone="red" label={`${lakhs(data.outstanding.overdue)} overdue`} />}
                {data.outstanding.dueSoon > 0 && <Tag tone="orange" label={`${lakhs(data.outstanding.dueSoon)} due this week`} />}
              </View>
            )}
          </Card>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Tile label="Today's rates" value={data.rates.count ? plural(data.rates.count, 'rate') : 'Not out yet'} sub={data.rates.date ? `Updated ${date(data.rates.date)}` : 'Check back soon'} onPress={() => router.push('/customer/rates')} />
            <Tile label="Orders in progress" value={String(data.pendingOrders)} sub="Waiting or not yet dispatched" onPress={() => router.push('/customer/orders')} />
          </View>

          <Button primary title="Place an order" icon="plus" onPress={() => router.push('/customer/order/new')} />

          <View>
            <SectionHead title="Today's rates" link={data.rates.count ? `All ${data.rates.count}` : undefined} onLink={() => router.push('/customer/rates')} />
            {data.rates.top.length ? data.rates.top.map((r, i) => (
              <RateLine key={`${r.itemId}|${r.brandId}|${r.grade}`} r={r} last={i === data.rates.top.length - 1} onPress={() => router.push('/customer/rates')} />
            )) : <Txt size={13} color="t3" style={{ paddingVertical: 10 }}>Today&apos;s rates are not out yet.</Txt>}
          </View>

          <View>
            <SectionHead title="Recent orders" link="All orders" onLink={() => router.push('/customer/orders')} />
            {data.recentOrders.length ? data.recentOrders.map((o, i) => (
              <OrderLine key={o.id} o={o} last={i === data.recentOrders.length - 1} onPress={() => router.push(`/customer/order/${o.id}`)} />
            )) : <Empty icon="orders" title="No orders yet" text={`Your orders with ${data.account.companyName} will show here.`} />}
          </View>
          {(() => {
            const toCome = data.recentOrders.filter((o) => ['PENDING_APPROVAL', 'OPEN', 'PARTIAL'].includes(o.status)).reduce((s, o) => s + o.pending, 0);
            return toCome > 0 ? <Txt size={12} color="t3" center>{kg(toCome)} still to be dispatched on your recent orders</Txt> : null;
          })()}
        </>
      ) : null}
    </Page>
  );
}
