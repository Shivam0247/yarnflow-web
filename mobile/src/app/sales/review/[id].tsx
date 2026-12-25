/** Sales app · Review a sauda (design: Review — the party's position, the sauda, the rate decision) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { dmy, hm, initials } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useSide } from '@/ui/frame';
import { useTheme, weight } from '@/theme';
import { Hdr, IB, T } from '@/ui/d';
import { Button, Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import type { OrderCard } from '../(tabs)/approvals';
import { t } from '@/lib/i18n';

type Review = OrderCard & {
  label: string; gstRate: number; lustre: string | null; note: string | null; shipTo: string;
  party: { id: number; name: string; code: string | null; contactPerson: string | null; mobile: string | null; place: string | null; balance: number; overdue: number;
    lastPayment: { date: string; amount: number } | null; paysInDays: number | null; creditDays: number;
    group: { id: number; name: string; firms: number; balance: number; overdue: number } | null };
  stock: { free: number; enough: boolean; of: 'lot' | 'grade' } | null;
};
type Mode = 'accept' | 'counter' | 'list';
const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;
const ten = (m: string) => m.replace(/\D/g, '').slice(-10);

function Kv({ k, v, tone, bold }: { k: string; v: string; tone?: 'ok' | 'hot'; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Txt size={13} color="t3">{t(k)}</Txt>
      <Txt size={13} w={bold ? 600 : 400} num color={tone ?? 't1'} style={{ textAlign: 'right', flexShrink: 1 }}>{v}</Txt>
    </View>
  );
}
function Stat({ k, v, hot }: { k: string; v: string; hot?: boolean }) {
  return <View style={{ width: '48%' }}><Txt size={12} color="t3">{k}</Txt><Txt w={600} num color={hot ? 'hot' : 't1'}>{v}</Txt></View>;
}
function Opt({ on, title, sub, value, onPress }: { on: boolean; title: string; sub: string; value: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: on ? 5 : 1.5, borderColor: on ? c.t1 : c.bd2 }} />
      <View style={{ flex: 1 }}><Txt w={500}>{title}</Txt><Txt size={12} color="t3">{sub}</Txt></View>
      <Txt w={600} num>{value}</Txt>
    </Pressable>
  );
}

export default function ReviewScreen() {
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  const { c } = useTheme();
  // notice: why the notification's Approve button could not approve it (the rate moved, already decided …)
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const { data: o, error, loading, reload } = useApi<Review>(/^\d+$/.test(String(id ?? '')) ? `/sales-app/review/${id}` : null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [counter, setCounter] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(notice ? String(notice) : null);
  const [reject, setReject] = useState(false);

  if (!o) {
    return <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /></Hdr>}>{loading ? <Loading /> : error ? <ErrorView error={error} onRetry={reload} /> : null}</Page>;
  }
  const list = o.listRate ?? o.rate;
  const m: Mode = mode ?? (o.offer !== null ? 'accept' : 'list');
  // rates moved since it was sent: today's rate is the counter on offer
  const moved = o.rateMoved ?? null;
  const cRate = parseFloat(counter || (moved !== null && o.todayRate ? o.todayRate.toFixed(2) : o.offer !== null && o.listRate ? ((o.offer + o.listRate) / 2).toFixed(2) : list.toFixed(2)));
  const rate = m === 'accept' ? o.rate : m === 'list' ? list : cRate;
  const taxable = o.qty * (rate || 0);
  const value = taxable * (1 + o.gstRate / 100);
  // credit: today's balance, plus this sauda at the chosen rate
  const used = o.party.balance + value;
  const pctNow = o.creditLimit > 0 ? Math.min(100, Math.max(0, (o.party.balance / o.creditLimit) * 100)) : 0;
  const pctAdd = o.creditLimit > 0 ? Math.min(100 - pctNow, Math.max(0, (value / o.creditLimit) * 100)) : 0;
  const pctUsed = o.creditLimit > 0 ? Math.round((used / o.creditLimit) * 100) : null;
  const left = o.creditLimit > 0 ? o.creditLimit - used : null;
  const atCustomerRate = Math.abs(rate - o.rate) < 0.001;
  const cta = atCustomerRate ? t('Approve at ₹ {rate}', { rate: o.rate.toFixed(2) }) : t('Send ₹ {rate} to customer', { rate: (rate || 0).toFixed(2) });
  const p = o.party;

  const decide = async (action: 'approve' | 'reject' | 'counter', reason?: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await post<{ nextId: number | null; left: number; by: string; at: string; notified: { app: boolean } }>(`/sales-app/review/${o.id}/decide`, { action, reason, rate: action === 'counter' ? rate : undefined });
      setReject(false);
      if (action === 'reject') { router.back(); return; }
      router.replace({ pathname: '/sales/approved', params: { id: String(o.id), action, by: r.by, at: r.at, rate: String(rate), next: r.nextId ? String(r.nextId) : '', left: String(r.left), app: r.notified.app ? '1' : '' } });
    } catch (e) { setErr(e instanceof ApiError ? e.message : t('Could not save. Please try again.')); } finally { setBusy(false); }
  };

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} dim onPress={() => (router.canGoBack() ? router.back() : router.replace('/sales/approvals'))} />
          <View style={{ flex: 1, minWidth: 0 }}><Txt size={17} w={600} numberOfLines={1}>{o.number.length > 10 ? o.number : t('Review {no}', { no: o.number })}</Txt><Txt size={12} color="t3" numberOfLines={1}>{t('Received {date}', { date: dmy(o.date) })}{hm(o.createdAt) ? ` · ${hm(o.createdAt)}` : ''}</Txt></View>
          <T label={o.label} tone={o.label === 'Waiting approval' ? 'gray' : o.label === 'Rate offered' ? 'orange' : 'red'} />
        </Hdr>
      }
      footer={
        <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: Math.max(28, ins.bottom + 12), borderTopWidth: 1, borderTopColor: c.bd, gap: 10, backgroundColor: c.bg }}>
          {err && !reject ? <Notice tone="red" icon="alert" text={err} /> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <Txt color="t3">{o.qty.toLocaleString('en-IN')} kg × ₹ {(rate || 0).toFixed(2)} + {o.gstRate}% GST</Txt>
            <Txt w={600} num>{inr(value)}</Txt>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button large title={t('Reject')} disabled={busy} onPress={() => { setErr(null); setReject(true); }} style={{ flex: 1 }} />
            <Button large primary title={cta} loading={busy} disabled={!(rate > 0)} onPress={() => void decide(atCustomerRate ? 'approve' : 'counter')} style={{ flex: 2 }} />
          </View>
        </View>
      }
      gap={12}>
      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt w={600} color="t2">{initials(p.name)}</Txt></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt w={600} style={{ textDecorationLine: 'underline' }} onPress={() => router.push(`/sales/party/${p.id}`)} numberOfLines={1}>{p.name}</Txt>
            <Txt size={12} color="t3" numberOfLines={1}>{[p.contactPerson, p.place].filter(Boolean).join(' · ')}</Txt>
          </View>
          {p.mobile ? (
            <>
              <IB icon="whatsapp" label={`WhatsApp ${p.contactPerson ?? p.name}`} onPress={() => void Linking.openURL(`https://wa.me/91${ten(p.mobile!)}`)} />
              <IB icon="phone" label={`Call ${p.contactPerson ?? p.name}`} dark onPress={() => void Linking.openURL(`tel:+91${ten(p.mobile!)}`)} />
            </>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, justifyContent: 'space-between' }}>
          <Stat k="Outstanding" v={inr(p.balance)} />
          <Stat k="Overdue" v={inr(p.overdue)} hot={p.overdue > 0.5} />
          <Stat k="Last payment" v={p.lastPayment ? `${inr(p.lastPayment.amount)} · ${dmy(p.lastPayment.date).slice(0, 5)}` : '—'} />
          <Stat k="Pays in" v={p.paysInDays !== null ? `${p.paysInDays} days avg` : '—'} />
        </View>
        {p.group && p.group.firms > 1 ? (
          <Pressable onPress={() => router.push(`/sales/group/${p.group!.id}`)} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, backgroundColor: c.s1, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 }}>
            <Txt size={13} color="t2" numberOfLines={1} style={{ flexShrink: 1 }}>{t('Group')} {p.group.name} · {t('{n} firms', { n: p.group.firms })}</Txt>
            <Txt size={13} w={600} num color={p.group.overdue > 0.5 ? 'hot' : 't1'}>{inr(p.group.balance)}{p.group.overdue > 0.5 ? ` · ${inr(p.group.overdue)} overdue` : ''}</Txt>
          </Pressable>
        ) : null}
        {o.creditLimit > 0 ? (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={13} color="t3">{t('Credit limit')} {inr(o.creditLimit)}</Txt><Txt size={13} num>{t('after this sauda {pct}% used', { pct: pctUsed ?? 0 })}</Txt></View>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.s3 }}>
              <View style={{ width: `${pctNow}%`, backgroundColor: c.t1 }} /><View style={{ width: `${pctAdd}%`, backgroundColor: '#F97316' }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt size={13} color="t3">{t('Limit left after approval')}</Txt>
              <Txt size={13} w={600} num color={left !== null && left < 0 ? 'hot' : 't1'}>{left !== null && left < 0 ? `− ${inr(-left)}` : inr(left ?? 0)}</Txt>
            </View>
          </View>
        ) : <Txt size={13} color="t3">{t('No credit limit set for this party')}</Txt>}
      </View>

      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        <Txt size={12} w={600} color="t3">{t('SAUDA')}</Txt>
        <Txt size={16} w={600}>{o.item}{o.lustre ? ` · ${o.lustre.toLowerCase()}` : ''}</Txt>
        <Kv k="Grade · lot" v={[o.grade, o.lot ?? t('Any lot')].filter(Boolean).join(' · ')} />
        <Kv k="Quantity" v={`${o.qty.toLocaleString('en-IN')} kg`} />
        <Kv k="Payment" v={`${t(o.term === 'DHARA' ? 'Dhara' : 'VND')} · ${t(o.creditDays === 1 ? '{n} day' : '{n} days', { n: o.creditDays ?? 0 })}`} />
        {o.stock ? <Kv k={o.stock.of === 'lot' ? 'Lot stock' : 'Grade stock'} v={`${t('{kg} kg free', { kg: Math.round(o.stock.free).toLocaleString('en-IN') })} · ${t(o.stock.enough ? 'enough' : 'short')}`} tone={o.stock.enough ? 'ok' : 'hot'} /> : null}
        <Kv k="Ship to" v={o.shipTo} />
        {o.note ? <View style={{ backgroundColor: c.s1, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 }}><Txt size={13} color="t2">Customer note: “{o.note}”</Txt></View> : null}
      </View>

      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        <Txt size={12} w={600} color="t3">{t('RATE · LIST ₹ {rate} / KG', { rate: list.toFixed(2) })}</Txt>
        {moved !== null && o.todayRate ? (
          <Notice tone="orange" icon="info" text={`Rates changed after this sauda was sent: booked at ₹ ${list.toFixed(2)}, today ₹ ${o.todayRate.toFixed(2)} (${moved > 0 ? '+' : '−'}₹ ${Math.abs(moved).toFixed(2)}). Approve keeps ₹ ${list.toFixed(2)}; a counter offer sends today's rate for the customer to accept.`} />
        ) : null}
        {o.offer !== null ? <Opt on={m === 'accept'} title={t('Accept offer')} sub={`Customer asked ₹ ${(list - o.offer).toFixed(2)} less`} value={`₹ ${o.offer.toFixed(2)}`} onPress={() => setMode('accept')} /> : null}
        <Opt on={m === 'counter'} title={t('Counter offer')} sub={t('Customer must accept again')} value={`₹ ${(cRate || 0).toFixed(2)}`} onPress={() => { setMode('counter'); if (!counter) setCounter(cRate.toFixed(2)); }} />
        {m === 'counter' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
            <Txt size={13} color="t3">{t('Your rate ₹')}</Txt>
            <TextInput value={counter} onChangeText={(t) => setCounter(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Counter rate per kg')} autoFocus
              style={{ height: 40, width: 110, borderRadius: 9, borderWidth: 1, borderColor: c.t1, backgroundColor: c.bg, paddingHorizontal: 10, fontSize: 15, color: c.t1, fontFamily: weight(600), outlineStyle: 'none' } as object} />
            <Txt size={13} color="t3">{t('/kg')}</Txt>
          </View>
        ) : null}
        <Opt on={m === 'list'} title={t('Keep list rate')} sub={o.offer !== null ? 'Customer must accept again' : 'The rate the customer booked at'} value={`₹ ${list.toFixed(2)}`} onPress={() => setMode('list')} />
      </View>

      <ConfirmSheet visible={reject} title={`Reject ${o.number}?`} text={`${p.name} · ${o.item}. Tell them why — they see it in their app.`} confirm={t('Reject')} danger reason reasonRequired
        reasonPlaceholder={t('Reason (the customer sees it)')} busy={busy} error={err} onConfirm={(r) => void decide('reject', r)} onClose={() => setReject(false)} />
    </Page>
  );
}

