/** Sales app · Stock to sell: kg by item / brand / grade, held for pending dispatches, and free */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { dateLong, initials, kg, rate } from '@/lib/format';
import type { Stock } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Card, Initials, KV, Row, SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';

export default function StockScreen() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, error, loading, refreshing, reload } = useApi<Stock>(`/sales-app/stock${qs({ q: term })}`);

  return (
    <Page header={<TitleHeader title="Stock" subtitle={data ? `As on ${dateLong(data.asOn)}` : undefined} />} refreshing={refreshing} onRefresh={reload} gap={12}>
      {data && (
        <Card filled style={{ gap: 2 }}>
          <KV k="Free to sell" v={kg(data.totals.free)} strong />
          <KV k="Held for dispatch" v={kg(data.totals.reserved)} />
          <KV k="In stock" v={kg(data.totals.qty)} />
        </Card>
      )}
      <SearchBox value={q} onChangeText={setQ} placeholder="Search item or lot" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="stock" title={term ? 'Nothing matches' : 'No stock'} />
      ) : (
        <View>
          {data.rows.map((r, i) => (
            <Row key={`${r.itemId}|${r.brand}|${r.grade}`} last={i === data.rows.length - 1}>
              {r.brand ? <Initials text={initials(r.brand)} /> : <Initials icon="stock" />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w={500} numberOfLines={1}>{[r.brand, r.itemName].filter(Boolean).join(' ')}</Txt>
                <Txt size={12} color="t3" numberOfLines={1}>
                  {[r.grade, `${r.lots} ${r.lots === 1 ? 'lot' : 'lots'}`, r.oldestDays > 60 ? `oldest ${r.oldestDays} days` : null, data.showCost && r.rate ? `cost ${rate(r.rate)}` : null].filter(Boolean).join(' · ')}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt w={600} num color={r.free <= 0 ? 't3' : 't1'}>{kg(r.free)}</Txt>
                <Txt size={12} color="t3" num>{r.reserved > 0 ? `of ${kg(r.qty)}` : 'free'}</Txt>
              </View>
            </Row>
          ))}
        </View>
      )}
    </Page>
  );
}
