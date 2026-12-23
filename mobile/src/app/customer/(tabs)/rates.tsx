/** Customer app · Today's rates (the ERP's latest published Daily Rate List); ＋ puts a line in the order */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { basket, lineKey, useBasket } from '@/lib/basket';
import { dateLong, time } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { RateList, RateRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { RateLine } from '@/ui/bits';
import { Button, IconButton, SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Footer, Loading, Page, TitleHeader } from '@/ui/layout';

export default function Rates() {
  const { c } = useTheme();
  const { account } = useSession();
  const b = useBasket();
  const { data, error, loading, refreshing, reload } = useApi<RateList & { publishedAt: string | null }>(account ? `/portal/rates${qs({ accountId: account.id })}` : null);
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = (data?.rows ?? []).filter((r) => !needle || [r.itemName, r.brandName, r.grade, r.groupName].some((x) => String(x ?? '').toLowerCase().includes(needle)));
    const m = new Map<string, RateRow[]>();
    for (const r of rows) { const g = r.groupName || 'Yarn'; m.set(g, [...(m.get(g) ?? []), r]); }
    return [...m.entries()];
  }, [data, q]);

  const inBasket = new Set(b.lines.map((l) => l.key));
  const add = (r: RateRow) => basket.add({ itemId: r.itemId, itemName: r.itemName, brandId: r.brandId, brandName: r.brandName, grade: r.grade, listRate: r.rate, gstRate: r.gstRate });

  return (
    <Page
      header={<TitleHeader title="Today's rates" subtitle={data?.date ? `${dateLong(data.date)}${data.publishedAt ? ' · updated ' + time(data.publishedAt) : ''} · per kg, GST extra` : 'Per kg, GST extra'} />}
      footer={b.lines.length ? (
        <Footer><Button primary title={`Continue order · ${b.lines.length} ${b.lines.length === 1 ? 'item' : 'items'}`} onPress={() => router.push('/customer/order/new')} /></Footer>
      ) : undefined}
      refreshing={refreshing} onRefresh={reload} gap={14}>
      <SearchBox value={q} onChangeText={setQ} placeholder="Search item, brand or grade" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="yarn" title="Rates are not out yet" text="Today's rates will show here as soon as we publish them. You'll get a notification." />
      ) : !groups.length ? (
        <Empty icon="search" title="Nothing matches" text={`No rate for “${q}”.`} />
      ) : groups.map(([g, rows]) => (
        <View key={g}>
          <Txt size={12} w={600} color="t3" style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>{g}</Txt>
          {rows.map((r, i) => {
            const on = inBasket.has(lineKey(r));
            return (
              <RateLine key={lineKey(r)} r={r} last={i === rows.length - 1} onPress={() => (on ? router.push('/customer/order/new') : add(r))}
                right={<IconButton size={36} name={on ? 'check' : 'plus'} label={on ? 'In your order' : `Add ${r.itemName} to order`} color={on ? c.ok : c.t1} onPress={() => (on ? router.push('/customer/order/new') : add(r))} />} />
            );
          })}
        </View>
      ))}
    </Page>
  );
}
