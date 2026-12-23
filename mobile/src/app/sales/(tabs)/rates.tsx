/** Sales app · Today's rates, with the minimum rate (the floor: below it a sauda waits for approval) — staff only */
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { dateLong, initials, rate, time } from '@/lib/format';
import type { RateList, RateRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Change } from '@/ui/bits';
import { Initials, Row, SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';

export default function SalesRates() {
  const { data, error, loading, refreshing, reload } = useApi<RateList & { publishedAt: string | null }>('/sales-app/rates');
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const n = q.trim().toLowerCase();
    const m = new Map<string, RateRow[]>();
    for (const r of data?.rows ?? []) {
      if (n && ![r.itemName, r.brandName, r.grade, r.groupName].some((x) => String(x ?? '').toLowerCase().includes(n))) continue;
      const g = r.groupName || 'Yarn';
      m.set(g, [...(m.get(g) ?? []), r]);
    }
    return [...m.entries()];
  }, [data, q]);

  return (
    <Page header={<TitleHeader title="Today's rates" subtitle={data?.date ? `${dateLong(data.date)}${data.publishedAt ? ' · published ' + time(data.publishedAt) : ''} · per kg` : 'Per kg'} />}
      refreshing={refreshing} onRefresh={reload} gap={14}>
      <SearchBox value={q} onChangeText={setQ} placeholder="Search item, brand or grade" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="yarn" title="No rates published" text="Publish today's rates in the ERP (Master › Daily Rate List). Customers see them at once." />
      ) : groups.map(([g, rows]) => (
        <View key={g}>
          <Txt size={12} w={600} color="t3" style={{ textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>{g}</Txt>
          {rows.map((r, i) => (
            <Row key={`${r.itemId}|${r.brandId}|${r.grade}`} last={i === rows.length - 1}>
              {r.brandName ? <Initials text={initials(r.brandName)} /> : <Initials icon="yarn" />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w={500} numberOfLines={1}>{r.itemName}</Txt>
                <Txt size={12} color="t3" numberOfLines={1}>{[r.brandName, r.grade].filter(Boolean).join(' · ') || 'All brands'}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Txt w={600} num>{rate(r.rate)}</Txt>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  {r.minRate ? <Txt size={12} color="t3" num>min {rate(r.minRate)}</Txt> : null}
                  <Change v={r.change} />
                </View>
              </View>
            </Row>
          ))}
        </View>
      ))}
    </Page>
  );
}
