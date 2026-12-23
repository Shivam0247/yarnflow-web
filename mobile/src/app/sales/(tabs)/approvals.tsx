/** Sales app · Approvals: every sauda waiting for approval, with why (offer / over limit / overdue) */
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { kg, lakhs, plural } from '@/lib/format';
import { setPendingCount } from '@/lib/pending';
import type { QueueRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Segments, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page, TitleHeader } from '@/ui/layout';
import { QueueLine } from '@/ui/salesRows';

type F = 'all' | 'offer' | 'limit' | 'overdue';

export default function Approvals() {
  const { data, error, loading, refreshing, reload } = useApi<QueueRow[]>('/sales-app/queue');
  const [f, setF] = useState<F>('all');
  useEffect(() => { if (data) setPendingCount(data.length); }, [data]);
  const rows = useMemo(() => (data ?? []).filter((q) => f === 'all' || q.tags.some((t) => t.kind === f)), [data, f]);
  const count = (k: F) => (data ?? []).filter((q) => q.tags.some((t) => t.kind === k)).length;

  return (
    <Page header={<TitleHeader title="Approvals" subtitle={data ? `${plural(data.length, 'sauda')} · ${kg(data.reduce((s, q) => s + q.qty, 0))} · ${lakhs(data.reduce((s, q) => s + q.amount, 0))}` : undefined} />}
      refreshing={refreshing} onRefresh={reload} gap={12}>
      <Segments<F> value={f} onChange={setF} options={[
        { value: 'all', label: `All${data ? ' ' + data.length : ''}` }, { value: 'offer', label: `Offers ${count('offer')}` },
        { value: 'limit', label: `Limit ${count('limit')}` }, { value: 'overdue', label: `Overdue ${count('overdue')}` }
      ]} />
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !rows.length ? (
        <Empty icon="check" title={f === 'all' ? 'All caught up' : 'None here'} text={f === 'all' ? 'No sauda is waiting for approval.' : undefined} />
      ) : (
        <View>
          {rows.map((q, i) => <QueueLine key={q.id} q={q} allTags last={i === rows.length - 1} onPress={() => router.push(`/sales/review/${q.id}`)} />)}
          <Txt size={12} color="t3" center style={{ marginTop: 12 }}>From the app: orders customers placed themselves (APP series)</Txt>
        </View>
      )}
    </Page>
  );
}
