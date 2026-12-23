/** Sales app · Collections: parties with overdue bills, oldest first, one tap to call */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { lakhs, plural } from '@/lib/format';
import type { FollowRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Card, SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';
import { FollowLine } from '@/ui/salesRows';

export default function Collections() {
  const { data, error, loading, refreshing, reload } = useApi<FollowRow[]>('/sales-app/collections?limit=500');
  const [q, setQ] = useState('');
  const rows = (data ?? []).filter((r) => !q.trim() || r.partyName.toLowerCase().includes(q.trim().toLowerCase()) || String(r.city ?? '').toLowerCase().includes(q.trim().toLowerCase()));
  const total = (data ?? []).reduce((s, r) => s + r.overdue, 0);

  return (
    <Page header={<TitleHeader title="Collections" />} refreshing={refreshing} onRefresh={reload} gap={12}>
      {data && (
        <Card filled style={{ gap: 2 }}>
          <Txt size={13} color="t3">Overdue to collect</Txt>
          <Txt size={28} lh={34} w={600} num color={total > 0 ? 'hot' : 't1'}>{lakhs(total)}</Txt>
          <Txt size={13} color="t2">{plural(data.length, 'party', 'parties')}</Txt>
        </Card>
      )}
      <SearchBox value={q} onChangeText={setQ} placeholder="Search party or city" />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !rows.length ? (
        <Empty icon="check" title={q ? 'Nothing matches' : 'Nothing overdue'} text={q ? undefined : 'Every party is within its credit days.'} />
      ) : (
        <View>{rows.map((f, i) => <FollowLine key={f.partyId} f={f} last={i === rows.length - 1} onPress={() => router.push(`/sales/party/${f.partyId}`)} />)}</View>
      )}
    </Page>
  );
}
