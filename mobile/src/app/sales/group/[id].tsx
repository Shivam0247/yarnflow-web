/** Sales app · Party group (one owner, several firms): the group's outstanding together, each firm, one statement for all */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { dm, lakhs } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useSide } from '@/ui/frame';
import { useTheme } from '@/theme';
import { AGING } from '@/ui/cust';
import { Hdr, IB, T, type TagTone } from '@/ui/d';
import { Button, Txt } from '@/ui/kit';
import { ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type G = {
  id: number; name: string; phone: string | null; place: string | null; balance: number; overdue: number; aging: number[]; creditLimit: number; limitLeft: number | null;
  year: { saudas: number; liftedKg: number; billed: number };
  firms: { id: number; name: string; place: string | null; mobile: string | null; gstin: string | null; lastSauda: string | null; balance: number; overdue: number; creditLimit: number; tag: { label: string; tone: TagTone } }[];
};
const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;
const ten = (m: string) => (m.replace(/\D/g, '').match(/[6-9]\d{9}/) ?? [''])[0];

export default function GroupScreen() {
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: g, error, loading, refreshing, reload } = useApi<G>(`/sales-app/groups/${id}`);
  const [busy, setBusy] = useState<'statement' | 'reminder' | null>(null);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const phone = g?.phone ? ten(g.phone) : '';
  const send = async (kind: 'statement' | 'reminder') => {
    setBusy(kind); setMsg(null);
    try {
      const r = await post<{ to: string[] }>(`/sales-app/groups/${id}/remind`, { kind });
      setMsg({ tone: 'green', text: t(kind === 'statement' ? 'Statement of all firms queued on WhatsApp to {to}' : 'Payment reminder of all firms queued on WhatsApp to {to}', { to: r.to.join(', ') }) });
    } catch (e) { setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : t('Could not send. Please try again.') }); } finally { setBusy(null); }
  };
  const sum = g ? g.aging.reduce((s, x) => s + x, 0) || 1 : 1;
  const card = { borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 } as const;
  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} dim onPress={() => (router.canGoBack() ? router.back() : router.replace('/sales/customers'))} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={17} w={600} numberOfLines={1}>{g?.name ?? ''}</Txt>
            <Txt size={12} color="t3" numberOfLines={1}>{g ? [`Party group · ${g.firms.length} firms`, g.place].filter(Boolean).join(' · ') : ''}</Txt>
          </View>
          {phone ? (
            <>
              <IB icon="whatsapp" label={`WhatsApp ${g?.name}`} onPress={() => void Linking.openURL(`https://wa.me/91${phone}`)} />
              <IB icon="phone" label={`Call ${g?.name}`} dark onPress={() => void Linking.openURL(`tel:+91${phone}`)} />
            </>
          ) : null}
        </Hdr>
      }
      footer={
        <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: Math.max(28, ins.bottom + 12), borderTopWidth: 1, borderTopColor: c.bd, gap: 10, backgroundColor: c.bg }}>
          {msg ? <Notice tone={msg.tone} icon={msg.tone === 'red' ? 'alert' : 'check'} text={msg.text} /> : null}
          {!phone && g ? <Txt size={12} color="t3">{t('No mobile on this party group. Add it in Master › Persons (Party Group) to send one statement for all firms and to let the owner log in once for all of them.')}</Txt> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={t('Send statement')} loading={busy === 'statement'} disabled={!!busy || !phone} onPress={() => void send('statement')} style={{ flex: 1, height: 44 }} />
            <Button primary title={t('Payment reminder')} loading={busy === 'reminder'} disabled={!!busy || !phone} onPress={() => void send('reminder')} style={{ flex: 1, height: 44 }} />
          </View>
        </View>
      }
      gap={12} refreshing={refreshing} onRefresh={reload}>
      {loading && !g ? <Loading /> : error && !g ? <ErrorView error={error} onRetry={reload} /> : g ? (
        <>
          <View style={card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View><Txt size={13} color="t3">{t('All firms · outstanding')}</Txt><Txt size={24} lh={30} w={600} num>{inr(Math.abs(g.balance))} <Txt size={14} w={500} color="t3">{g.balance < 0 ? 'Cr' : 'Dr'}</Txt></Txt></View>
              {g.overdue > 0.5 ? <T tone="red" label={`${inr(g.overdue)} overdue`} /> : <T tone="green" label={t('Nothing overdue')} />}
            </View>
            {g.aging.some((x) => x > 0) ? (
              <>
                <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 }}>
                  {g.aging.map((v, i) => (v > 0 ? <View key={i} style={{ width: `${(v / sum) * 100}%`, backgroundColor: AGING[i].color }} /> : null))}
                </View>
                <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
                  {g.aging.map((v, i) => (v > 0 ? (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: AGING[i].color }} /><Txt size={13} color="t2" num>{AGING[i].label.replace(' days', '')} {inr(v)}</Txt></View>
                  ) : null))}
                </View>
              </>
            ) : null}
            <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10, flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, justifyContent: 'space-between' }}>
              <View style={{ width: '48%' }}><Txt size={12} color="t3">{t('Credit limit (all firms)')}</Txt><Txt w={600} num>{g.creditLimit ? inr(g.creditLimit) : '—'}</Txt></View>
              <View style={{ width: '48%' }}><Txt size={12} color="t3">{t('Limit left')}</Txt><Txt w={600} num color={g.limitLeft === null ? 't1' : g.limitLeft < 0 ? 'hot' : 'ok'}>{g.limitLeft === null ? '—' : g.limitLeft < 0 ? `− ${inr(-g.limitLeft)}` : inr(g.limitLeft)}</Txt></View>
              <View style={{ width: '31%' }}><Txt size={12} color="t3">{t('Saudas this year')}</Txt><Txt w={600} num>{g.year.saudas}</Txt></View>
              <View style={{ width: '31%' }}><Txt size={12} color="t3">{t('Lifted')}</Txt><Txt w={600} num>{Math.round(g.year.liftedKg).toLocaleString('en-IN')} kg</Txt></View>
              <View style={{ width: '31%' }}><Txt size={12} color="t3">{t('Billed')}</Txt><Txt w={600} num>{lakhs(g.year.billed)}</Txt></View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 4 }}>
            <Txt size={15} w={600}>{t('Firms')}</Txt><Txt size={12} color="t3">{t('tap a firm for its saudas, ledger and bills')}</Txt>
          </View>
          <View>
            {g.firms.map((f, i) => (
              <Pressable key={f.id} onPress={() => router.push(`/sales/party/${f.id}`)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === g.firms.length - 1 ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
                <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt w={600} color="t2">{f.name.charAt(0).toUpperCase()}</Txt></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={600} numberOfLines={1}>{f.name}</Txt>
                  <Txt size={12} color="t3" numberOfLines={1}>{[f.place, f.lastSauda ? dm(f.lastSauda) : null, f.creditLimit ? `limit ${lakhs(f.creditLimit)}` : null].filter(Boolean).join(' · ') || '—'}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}><Txt w={600} num>{inr(f.balance)}</Txt><T label={f.tag.label} tone={f.tag.tone} /></View>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </Page>
  );
}
