/** Sales app · My customers (design: Customers — All / Overdue / Credit limit) */
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { Pressable, View } from 'react-native';
import { qs } from '@/lib/api';
import { dm, initials, lakhs, plural } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, Seg, T, type TagTone } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { SearchBox, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page } from '@/ui/layout';
import { t, tp } from '@/lib/i18n';

type F = 'all' | 'overdue' | 'limit';
type Row = { id: number; name: string; place: string | null; lastSauda: string | null; balance: number; overdue: number; groupId: number | null; groupName: string | null; tag: { label: string; tone: TagTone } };
type Group = { id: number; name: string; firms: number; balance: number; overdue: number; lastSauda: string | null; tag: { label: string; tone: TagTone } };
/** All (not searching): a party group with 2+ firms shows as one row (its total), the rest firm by firm, in the same order */
type Line = { kind: 'firm'; r: Row } | { kind: 'group'; g: Group };

export default function Customers() {
  const { c } = useTheme();
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q.trim());
  const { data, error, loading, refreshing, reload } = useApi<{ counts: Record<F, number>; outstanding: number; groups: Group[]; rows: Row[] }>(`/sales-app/customers${qs({ filter: f, q: dq || undefined })}`);
  const lines: Line[] = [];
  if (data) {
    const groups = new Map(data.groups.filter((g) => g.firms > 1).map((g) => [g.id, g]));
    const shown = new Set<number>();
    for (const r of data.rows) {
      const g = f === 'all' && !dq && r.groupId ? groups.get(r.groupId) : undefined;
      if (g) { if (!shown.has(g.id)) { shown.add(g.id); lines.push({ kind: 'group', g }); } }
      else lines.push({ kind: 'firm', r });
    }
  }
  const row = (key: string, onPress: () => void, name: string, sub: string, balance: number, tag: { label: string; tone: TagTone }, group?: number) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
        {group ? <Icon name="users" size={17} color={c.t2} /> : <Txt w={600} color="t2">{initials(name)}</Txt>}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w={600} numberOfLines={1}>{name}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{tp(sub)}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Txt w={600} num>₹ {Math.round(balance).toLocaleString('en-IN')}</Txt>
        <T label={tag.label} tone={tag.tone} />
      </View>
    </Pressable>
  );

  return (
    <Page
      header={
        <Hdr column>
          <View>
            <Txt size={22} lh={28} w={600} accessibilityRole="header">{t('My customers')}</Txt>
            <Txt size={13} color="t3">{data ? `${plural(data.counts.all, 'party', 'parties')} · ${t('{amount} outstanding', { amount: lakhs(data.outstanding) })}` : ' '}</Txt>
          </View>
          <SearchBox value={q} onChangeText={setQ} placeholder={t('Search party, city or mobile')} accessibilityLabel={t('Search customers')} />
          <Seg<F> fs={13} value={f} onChange={setF} items={[
            { key: 'all', label: `${t('All')} ${data?.counts.all ?? ''}`.trim() },
            { key: 'overdue', label: `${t('Overdue')} ${data?.counts.overdue ?? ''}`.trim() },
            { key: 'limit', label: `${t('Credit limit')} ${data?.counts.limit ?? ''}`.trim() }
          ]} />
        </Hdr>
      }
      style={{ paddingTop: 0 }} gap={0} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="users" title={dq ? 'No party matches' : 'No customers here'} text={dq ? 'Try the city or mobile number.' : undefined} />
      ) : lines.map((l) => (l.kind === 'group'
        ? row('g' + l.g.id, () => router.push(`/sales/group/${l.g.id}`), l.g.name, [`Group · ${l.g.firms} firms`, l.g.lastSauda ? dm(l.g.lastSauda) : null].filter(Boolean).join(' · '), l.g.balance, l.g.tag, l.g.firms)
        : row('p' + l.r.id, () => router.push(`/sales/party/${l.r.id}`), l.r.name, [l.r.groupName && (f !== 'all' || dq) ? l.r.groupName : null, l.r.place, l.r.lastSauda ? dm(l.r.lastSauda) : null].filter(Boolean).join(' · ') || '—', l.r.balance, l.r.tag)))}
    </Page>
  );
}
