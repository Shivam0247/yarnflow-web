/** Sales app · My customers (design: Customers — All / Overdue / Credit limit) */
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { Pressable, View } from 'react-native';
import { qs } from '@/lib/api';
import { dm, initials, lakhs } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, Seg, T, type TagTone } from '@/ui/d';
import { SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page } from '@/ui/layout';

type F = 'all' | 'overdue' | 'limit';
type Row = { id: number; name: string; place: string | null; lastSauda: string | null; balance: number; overdue: number; tag: { label: string; tone: TagTone } };

export default function Customers() {
  const { c } = useTheme();
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q.trim());
  const { data, error, loading, refreshing, reload } = useApi<{ counts: Record<F, number>; outstanding: number; rows: Row[] }>(`/sales-app/customers${qs({ filter: f, q: dq || undefined })}`);
  return (
    <Page
      header={
        <Hdr column>
          <View>
            <Txt size={22} lh={28} w={600} accessibilityRole="header">My customers</Txt>
            <Txt size={13} color="t3">{data ? `${data.counts.all} ${data.counts.all === 1 ? 'party' : 'parties'} · ${lakhs(data.outstanding)} outstanding` : ' '}</Txt>
          </View>
          <SearchBox value={q} onChangeText={setQ} placeholder="Search party, city or mobile" accessibilityLabel="Search customers" />
          <Seg<F> fs={13} value={f} onChange={setF} items={[
            { key: 'all', label: `All ${data?.counts.all ?? ''}`.trim() },
            { key: 'overdue', label: `Overdue ${data?.counts.overdue ?? ''}`.trim() },
            { key: 'limit', label: `Credit limit ${data?.counts.limit ?? ''}`.trim() }
          ]} />
        </Hdr>
      }
      style={{ paddingTop: 0 }} gap={0} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="users" title={dq ? 'No party matches' : 'No customers here'} text={dq ? 'Try the city or mobile number.' : undefined} />
      ) : data.rows.map((r) => (
        <Pressable key={r.id} onPress={() => router.push(`/sales/party/${r.id}`)} accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt w={600} color="t2">{initials(r.name)}</Txt></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt w={600} numberOfLines={1}>{r.name}</Txt>
            <Txt size={12} color="t3" numberOfLines={1}>{[r.place, r.lastSauda ? dm(r.lastSauda) : null].filter(Boolean).join(' · ') || '—'}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Txt w={600} num>₹ {Math.round(r.balance).toLocaleString('en-IN')}</Txt>
            <T label={r.tag.label} tone={r.tag.tone} />
          </View>
        </Pressable>
      ))}
    </Page>
  );
}
