/** Customer app · My saudas (design: Saudas — Active / Delivered / All) */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { qs } from '@/lib/api';
import { denierParams } from '@/lib/catalog';
import { dmy, hm, initials, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme, weight } from '@/theme';
import type { SaudaRow } from '@/ui/cust';
import { Hdr, IB, Lg, Seg, T } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type F = 'active' | 'delivered' | 'all';
const STAGE: Record<string, number> = { 'Rate offered': 1, 'Waiting approval': 1, Confirmed: 2, Packed: 3, 'Part dispatched': 4, Delivered: 5 };
const kg = (n: number) => `${Math.round(n).toLocaleString('en-IN')} kg`;

function note(s: SaudaRow) {
  if (s.reason && (s.status === 'REJECTED' || s.status === 'CANCELLED')) return s.reason;
  if (s.counter) return t('Sales can book it at ₹ {rate}/kg · tap to accept or decline', { rate: s.counter.rate.toFixed(2) });
  if (s.offerNote && s.status === 'PENDING_APPROVAL') return t('You offered ₹ {rate}/kg (list ₹ {list}) · sales will confirm', { rate: s.offerNote.rate.toFixed(2), list: s.offerNote.list.toFixed(2) });
  if (s.label === 'Waiting approval') return t('With sales for approval');
  if (s.label === 'Packed') return t('Packed & weighed · transporter shown after e-way bill');
  if (s.label === 'Part dispatched') return t('{a} of {b} kg sent', { a: s.dispatched.toLocaleString('en-IN'), b: Math.round(s.qty).toLocaleString('en-IN') }) + (s.lastBill ? ` · ${t('last bill {no}', { no: s.lastBill.number })}` : '');
  if (s.label === 'Delivered') return s.lastBill ? t('All {qty} dispatched · bill {no}', { qty: kg(s.qty), no: s.lastBill.number }) : t('Delivered');
  if (s.label === 'Confirmed') return t('Rate approved · packing next');
  return '';
}

function Card({ s }: { s: SaudaRow }) {
  const { c } = useTheme();
  const l = s.lines[0];
  const moving = s.label === 'Part dispatched' || s.label === 'Delivered' || !!s.counter;
  const stage = STAGE[s.label] ?? 0;
  return (
    <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View><Txt size={15} w={600}>{s.number}</Txt><Txt size={12} color="t3">{dmy(s.date)}{s.createdAt ? ` · ${hm(s.createdAt)}` : ''}</Txt></View>
        <T label={s.label} tone={s.tone} />
      </View>
      {l && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Lg text={initials(l.company || l.item)} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt w={500} numberOfLines={1}>{[l.company, l.item].filter(Boolean).join(' ')}{s.lines.length > 1 ? ` +${s.lines.length - 1}` : ''}</Txt>
            <Txt size={12} color="t3" numberOfLines={1}>{[l.grade, l.lot, kg(l.qty)].filter(Boolean).join(' · ')}</Txt>
          </View>
        </View>
      )}
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.s3, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${stage * 20}%`, backgroundColor: c.t1 }} />
      </View>
      {note(s) ? <Txt size={13} color="t2">{note(s)}</Txt> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
        <Txt size={16} w={600} num>{rupees(s.amount)}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
        {l?.itemId && (s.label === 'Delivered' || s.tone === 'red' || s.label === 'Cancelled') ? (
          <Pressable onPress={() => router.push({ pathname: '/customer/denier', params: { ...denierParams({ itemId: l.itemId ?? 0, brandId: l.brandId }, l.grade), qty: String(l.qty) } })} accessibilityRole="button"
            style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.s2, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Txt size={13} w={500}>{t('Book again')}</Txt>
          </Pressable>
        ) : null}
        <Pressable onPress={() => router.push(`/customer/sauda/${s.id}`)} accessibilityRole="button"
          style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: moving ? c.ib : c.s2, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <Txt size={13} w={500} style={{ color: moving ? c.it : c.t1 }}>{t(s.counter ? 'Answer' : moving ? 'Track' : 'Details')}</Txt>
        </Pressable>
        </View>
      </View>
    </View>
  );
}

export default function Saudas() {
  const { c } = useTheme();
  const { account } = useSession();
  const [f, setF] = useState<F>('active');
  const [search, setSearch] = useState<string | null>(null);
  const { data, error, loading, refreshing, reload } = useApi<{ counts: Record<F, number>; rows: SaudaRow[] }>(account ? `/portal/saudas${qs({ accountId: account.id, filter: f })}` : null);
  const n = (search ?? '').trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((s) => !n || [s.number, ...s.lines.map((l) => `${l.company} ${l.item} ${l.lot ?? ''}`)].join(' ').toLowerCase().includes(n));

  return (
    <Page
      header={
        <Hdr column>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt size={22} lh={28} w={600} accessibilityRole="header">{t('My saudas')}</Txt>
            <IB icon="search" label={t('Search saudas')} dim onPress={() => setSearch(search === null ? '' : null)} />
          </View>
          {search !== null && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.s2 }}>
              <Icon name="search" size={18} color={c.t3} />
              <TextInput autoFocus value={search} onChangeText={setSearch} placeholder={t('Sauda no., yarn or lot')} placeholderTextColor={c.t3}
                style={{ flex: 1, fontSize: 15, color: c.t1, fontFamily: weight(400), height: 42, outlineStyle: 'none' } as object} />
            </View>
          )}
          <Seg<F> fill value={f} onChange={setF} items={[
            { key: 'active', label: t('Active'), count: data?.counts.active ?? '–' },
            { key: 'delivered', label: t('Delivered'), count: data?.counts.delivered ?? '–' },
            { key: 'all', label: t('All'), count: data?.counts.all ?? '–' }
          ]} />
        </Hdr>
      }
      style={{ paddingTop: 14 }} gap={10} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !rows.length ? (
        <Empty icon="stock" title={t(n ? 'Nothing matches' : f === 'active' ? 'No active saudas' : 'No saudas here')} text={n ? undefined : t('Pick a yarn and grade on Yarn rates, then send the sauda.')}
          action={n ? undefined : <Button primary icon="plus" title={t('Book a sauda')} onPress={() => router.navigate('/customer/rates')} style={{ marginTop: 8 }} />} />
      ) : rows.map((s) => <Card key={s.id} s={s} />)}
    </Page>
  );
}
