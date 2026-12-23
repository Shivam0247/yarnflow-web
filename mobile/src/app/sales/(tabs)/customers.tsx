/** Sales app · Customers: my parties (or the whole company), searched by name, city or mobile */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { initials, rupees } from '@/lib/format';
import type { PartyRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Initials, Row, SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';

export default function Customers() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, error, loading, refreshing, reload } = useApi<PartyRow[]>(`/sales-app/parties${qs({ q: term, limit: 200 })}`);

  return (
    <Page header={<TitleHeader title="Customers" subtitle={data ? `${data.length}${data.length === 200 ? '+' : ''} parties` : undefined} />} refreshing={refreshing} onRefresh={reload} gap={12}>
      <SearchBox value={q} onChangeText={setQ} placeholder="Search name, city or mobile" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.length ? (
        <Empty icon="users" title={term ? 'Nothing matches' : 'No parties yet'} text={term ? `No party for “${term}”.` : 'Parties linked to you as sales person show here.'} />
      ) : (
        <View>
          {data.map((p, i) => (
            <Row key={p.id} last={i === data.length - 1} onPress={() => router.push(`/sales/party/${p.id}`)}>
              <Initials text={initials(p.name)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w={500} numberOfLines={1}>{p.name}</Txt>
                <Txt size={12} color="t3" numberOfLines={1}>{[p.city, p.status !== 'ACTIVE' ? p.status : null].filter(Boolean).join(' · ') || ' '}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt w={600} num color={p.creditLimit > 0 && p.balance > p.creditLimit ? 'hot' : 't1'}>{rupees(p.balance)}</Txt>
                <Txt size={12} color="t3">{p.balance >= 0 ? 'to receive' : 'advance'}</Txt>
              </View>
            </Row>
          ))}
        </View>
      )}
    </Page>
  );
}
