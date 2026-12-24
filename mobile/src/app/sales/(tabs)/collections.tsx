/** Sales app · Collections (design: Collections — tiles, Overdue / This week / Promised, Call / Log / Remind; follow-ups due today) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { dmy, initials } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, Seg, T } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { FollowSheet, type FollowUp } from '@/ui/followUp';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t, tp } from '@/lib/i18n';

type Tab = 'overdue' | 'week' | 'promised';
type Row = { partyId: number; name: string; mobile: string | null; amount: number; sub: string; hot: boolean; note: string; kept?: boolean };
type Due = { date: string; count: number; promised: number; rows: FollowUp[] };
type Data = { date: string; month: string; tiles: { overdue: number; week: number; got: number }; counts: Record<Tab, number>; rows: Row[] };

/** ₹ 9.68 L / ₹ 18.6 L as the tiles show (3 significant figures) */
const short = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e7) return `₹ ${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) { const l = n / 1e5; return `₹ ${l.toFixed(l >= 10 ? 1 : 2)} L`; }
  return `₹ ${Math.round(n).toLocaleString('en-IN')}`;
};

export default function Collections() {
  const { c, dark } = useTheme();
  const p = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(p.tab === 'promised' || p.tab === 'week' ? p.tab : 'overdue');
  const { data, error, loading, refreshing, reload } = useApi<Data>(`/sales-app/collect${qs({ tab })}`);
  const due = useApi<Due>('/sales-app/followups/due');
  const [log, setLog] = useState<{ id: number; name: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const hot = dark ? '#F87171' : '#B91C1C', ok = dark ? '#4ADE80' : '#15803D';
  const remind = async (r: Row) => {
    setBusy(r.partyId); setMsg(null);
    try { await post(`/sales-app/customers/${r.partyId}/remind`, { kind: 'reminder' }); setSent((s) => ({ ...s, [r.partyId]: true })); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : t('Could not send the reminder.')); } finally { setBusy(null); }
  };
  const tile = (k: string, v: string, color?: string) => (
    <View style={{ flex: 1, borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 }}>
      <Txt size={12} color="t3">{k}</Txt>
      <Txt size={16} w={600} num style={color ? { color } : undefined}>{v}</Txt>
    </View>
  );
  return (
    <Page
      header={
        <Hdr column>
          <View><Txt size={22} lh={28} w={600} accessibilityRole="header">{t('Collections')}</Txt><Txt size={13} color="t3">{t('Your customers')} · {data ? dmy(data.date) : ''}</Txt></View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {tile(t('Overdue'), data ? short(data.tiles.overdue) : '–', hot)}
            {tile(t('Due this week'), data ? short(data.tiles.week) : '–')}
            {tile(t('Got in {month}', { month: data?.month ? t(data.month) : '' }).trim(), data ? short(data.tiles.got) : '–', ok)}
          </View>
          <Seg<Tab> fs={13} value={tab} onChange={setTab} items={[
            { key: 'overdue', label: `${t('Overdue')} ${data?.counts.overdue ?? ''}`.trim() },
            { key: 'week', label: `${t('This week')} ${data?.counts.week ?? ''}`.trim() },
            { key: 'promised', label: `${t('Promised')} ${data?.counts.promised ?? ''}`.trim() }
          ]} />
        </Hdr>
      }
      style={{ paddingTop: 14 }} gap={10} refreshing={refreshing} onRefresh={reload}>
      {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
      {done ? <Notice tone="green" icon="check" text={done} /> : null}
      {due.data?.count && tab !== 'promised' ? (
        <Pressable accessibilityRole="button" onPress={() => setTab('promised')}>
          <Notice tone="orange" icon="bell" text={`${due.data.count} ${due.data.count === 1 ? 'follow-up' : 'follow-ups'} due today${due.data.promised > 0.5 ? ` · ${short(due.data.promised)} promised` : ''} — see Promised`} />
        </Pressable>
      ) : null}
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Empty icon="check" title={tab === 'overdue' ? 'Nothing overdue' : tab === 'week' ? 'Nothing due this week' : 'No promises open'}
          text={tab === 'promised' ? t('Log a call with “Log” on a customer: what they promised shows here, and in Payment Followup in the ERP.') : undefined} />
      ) : data.rows.map((r) => (
        <View key={r.partyId} style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={13} w={600} color="t2">{initials(r.name)}</Txt></View>
            <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => router.push(`/sales/party/${r.partyId}`)} accessibilityRole="link">
              <Txt w={600} numberOfLines={1}>{r.name}</Txt>
              <Txt size={12} numberOfLines={1} style={{ color: r.kept ? ok : r.hot ? hot : c.t3 }}>{tp(r.sub)}</Txt>
            </Pressable>
            <Txt w={600} num>₹ {Math.round(r.amount).toLocaleString('en-IN')}</Txt>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Txt size={12} color="t3" style={{ flex: 1 }} numberOfLines={2}>{tp(r.note)}</Txt>
            {r.mobile ? (
              <Pressable accessibilityLabel={t('Call {name}', { name: r.name })} onPress={() => void Linking.openURL(`tel:+91${r.mobile!.replace(/\D/g, '').slice(-10)}`)}
                style={{ height: 36, paddingHorizontal: 12, borderRadius: 9, backgroundColor: c.s2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="phone" size={15} color={c.t1} /><Txt size={13} w={500}>{t('Call')}</Txt>
              </Pressable>
            ) : null}
            <Pressable accessibilityLabel={t('Log a call with {name}', { name: r.name })} onPress={() => { setDone(null); setLog({ id: r.partyId, name: r.name }); }}
              style={{ height: 36, paddingHorizontal: 12, borderRadius: 9, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
              <Txt size={13} w={500}>{t('Log')}</Txt>
            </Pressable>
            {r.kept ? <T tone="green" label={t('Paid')} /> : sent[r.partyId] ? <T tone="green" label={t('Reminder sent')} />
              : <Button primary title={t('Remind')} loading={busy === r.partyId} disabled={busy !== null} onPress={() => void remind(r)} style={{ height: 36, borderRadius: 9, paddingHorizontal: 12 }} />}
          </View>
        </View>
      ))}
      {log ? <FollowSheet visible party={log} onClose={() => setLog(null)} onSaved={(t) => { setDone(t); reload(); due.reload(); }} /> : null}
    </Page>
  );
}
