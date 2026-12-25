/** Customer app · My saudas: every firm of the number together (a firm chip narrows to one) — Active / Delivered / All */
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
import { Hdr, IB, Lg, Pills, Seg, T } from '@/ui/d';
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

/** where a sauda is: sent → approved → packed → dispatched (part or all) */
const STEPS = ['Sent', 'Approved', 'Packed', 'Dispatched'] as const;
const rate2 = (n: number) => `₹ ${n.toFixed(2)}`;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Txt size={11} w={500} color="t3" numberOfLines={1}>{t(label)}</Txt>
      <Txt size={15} w={600} num numberOfLines={1}>{value}{sub ? <Txt size={11} w={500} color="t3">{sub}</Txt> : null}</Txt>
    </View>
  );
}

function Card({ s, showFirm }: { s: SaudaRow; showFirm: boolean }) {
  const { c, dark } = useTheme();
  const l = s.lines[0];
  const moving = s.label === 'Part dispatched' || s.label === 'Delivered' || !!s.counter;
  const stage = STAGE[s.label] ?? 0;
  const ended = s.status === 'REJECTED' || s.status === 'CANCELLED';
  const done = (i: number) => !ended && stage >= [1, 2, 3, 4][i] + (i === 0 ? 0 : 0);
  const open = () => router.push({ pathname: '/customer/sauda/[id]', params: { id: String(s.id), acc: String(s.firmId ?? '') } });
  const ok = dark ? '#4ADE80' : '#15803D';
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${s.number}, ${t(s.label)}`}
      style={({ pressed }) => ({ borderWidth: 1, borderColor: c.bd, borderRadius: 14, padding: 14, gap: 12, backgroundColor: pressed ? c.s1 : c.bg })}>
      {/* the yarn, and where the sauda is */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Lg text={initials(l?.company || l?.item || s.number)} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt size={15} w={600} numberOfLines={1}>{l ? [l.company, l.item].filter(Boolean).join(' ') : s.number}{s.lines.length > 1 ? ` +${s.lines.length - 1}` : ''}</Txt>
          <Txt size={12} color="t3" numberOfLines={1}>{[l?.grade, l?.lot ? t('Lot {lot}', { lot: l.lot }) : null].filter(Boolean).join(' · ') || t('Lot allotted by office')}</Txt>
        </View>
        <T label={s.label} tone={s.tone} />
      </View>

      {/* quantity · rate · value */}
      <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.s1 }}>
        <Stat label="Quantity" value={kg(s.qty)} />
        <Stat label="Rate" value={l ? rate2(s.counter?.rate ?? l.rate) : '—'} sub="/kg" />
        <Stat label="Value" value={rupees(s.counter?.value ?? s.amount)} />
      </View>

      {/* progress: four steps (a rejected / cancelled sauda shows none) */}
      {!ended ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {STEPS.map((x, i) => <View key={x} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: done(i) ? (stage >= 5 ? ok : c.t1) : c.s3 }} />)}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {STEPS.map((x, i) => <Txt key={x} size={10} w={done(i) ? 600 : 400} color={done(i) ? 't2' : 't3'} numberOfLines={1} style={{ flex: 1 }}>{t(x)}</Txt>)}
          </View>
          {s.label === 'Part dispatched' ? <Txt size={12} color="t2">{t('{a} of {b} kg sent', { a: Math.round(s.dispatched).toLocaleString('en-IN'), b: Math.round(s.qty).toLocaleString('en-IN') })}</Txt> : null}
        </View>
      ) : null}
      {note(s) && s.label !== 'Part dispatched' ? <Txt size={13} color={ended ? 'hot' : 't2'}>{note(s)}</Txt> : null}

      {/* sauda no., when, which firm · actions */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt size={12} w={600} numberOfLines={1}>{s.number}</Txt>
          <Txt size={11} color="t3" numberOfLines={1}>{dmy(s.date)}{s.createdAt ? ` · ${hm(s.createdAt)}` : ''}{showFirm && s.firm ? ` · ${s.firm}` : ''}</Txt>
        </View>
        {l?.itemId && (s.label === 'Delivered' || ended) ? (
          <Pressable onPress={() => router.push({ pathname: '/customer/denier', params: { ...denierParams({ itemId: l.itemId ?? 0, brandId: l.brandId }, l.grade), qty: String(l.qty) } })} accessibilityRole="button"
            style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.s2, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Txt size={13} w={500}>{t('Book again')}</Txt>
          </Pressable>
        ) : null}
        <Pressable onPress={open} accessibilityRole="button"
          style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: moving ? c.ib : c.s2, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <Txt size={13} w={500} style={{ color: moving ? c.it : c.t1 }}>{t(s.counter ? 'Answer' : moving ? 'Track' : 'Details')}</Txt>
        </Pressable>
      </View>
    </Pressable>
  );
}

export default function Saudas() {
  const { c } = useTheme();
  const { customer } = useSession();
  const [f, setF] = useState<F>('active');
  const [firm, setFirm] = useState<number | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  // every firm of the number together (a party group); a firm chip narrows to one
  const firms = customer?.accounts ?? [];
  const many = firms.length > 1;
  const { data, error, loading, refreshing, reload } = useApi<{ counts: Record<F, number>; rows: SaudaRow[] }>(customer ? `/portal/group/saudas${qs({ filter: f, firm: firm ?? undefined })}` : null);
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
          {many ? <Pills value={String(firm ?? 0)} onChange={(k) => setFirm(Number(k) || null)}
            items={[{ key: '0', label: t('All firms'), n: firms.length }, ...firms.map((a) => ({ key: String(a.id), label: a.name }))]} /> : null}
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
      ) : rows.map((s) => <Card key={s.id} s={s} showFirm={many && !firm} />)}
    </Page>
  );
}
