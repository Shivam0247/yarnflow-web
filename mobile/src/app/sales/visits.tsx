/**
 * Sales app · Visit log: the visits of a day (yours; an ADMIN can see the whole team), with what each was for, what
 * came of it, the promise taken on a payment visit, and a map link to where it was logged. Visits are logged from a
 * customer's page (Log visit).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { qs } from '@/lib/api';
import { dm, initials, plural } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, IB, Seg } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Initials, Row, Tag, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Visit = { id: number; partyId: number; party: string; city: string | null; at: string; purpose: 'ORDER' | 'PAYMENT' | 'OTHER'; note: string; by: string | null;
  lat: number | null; lng: number | null; nextDate: string | null; amount: number | null };

const ist = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const dayLabel = (d: string, today: string) => d === today ? t('Today') : d === shift(today, -1) ? t('Yesterday')
  : new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const WHAT = { ORDER: 'Order', PAYMENT: 'Payment', OTHER: 'Other' } as const;

export default function Visits() {
  const { c } = useTheme();
  const { sales } = useSession();
  const today = ist(new Date());
  const [day, setDay] = useState(today);
  const admin = sales?.user.role === 'ADMIN';
  const [who, setWho] = useState<'me' | 'team'>('me');
  const { data, error, loading, refreshing, reload } = useApi<{ rows: Visit[] }>(`/sales-app/visits${qs({ date: day, all: admin && who === 'team' ? '1' : undefined })}`);
  const rows = data?.rows ?? [];

  return (
    <Page
      header={
        <Hdr column>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IB icon="left" label={t('Back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/sales/home'))} />
            <View style={{ flex: 1 }}><Txt size={17} w={600}>{t('Visit log')}</Txt><Txt size={12} color="t3">{t('Log a visit from the customer\'s page')}</Txt></View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <IB icon="left" label={t('Day before')} onPress={() => setDay(shift(day, -1))} />
            <Txt w={600}>{dayLabel(day, today)} · {data ? plural(rows.length, 'visit') : ''}</Txt>
            <View style={{ opacity: day >= today ? 0.3 : 1 }}><IB icon="right" label={t('Next day')} onPress={day >= today ? undefined : () => setDay(shift(day, 1))} /></View>
          </View>
          {admin ? <Seg<'me' | 'team'> fs={13} value={who} onChange={setWho} items={[{ key: 'me', label: t('Mine') }, { key: 'team', label: t('Whole team') }]} /> : null}
        </Hdr>
      }
      style={{ paddingTop: 8 }} gap={0} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !rows.length ? (
        <Empty icon="pin" title={t('No visits')} text={t(day === today ? 'Open a customer and tap Log visit when you meet them.' : 'No visit was logged this day.')} />
      ) : rows.map((v, i) => (
        <Row key={v.id} last={i === rows.length - 1} onPress={() => router.push(`/sales/party/${v.partyId}`)} style={{ alignItems: 'flex-start' }}>
          <Initials text={initials(v.party)} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Txt w={600} numberOfLines={1} style={{ flexShrink: 1 }}>{v.party}</Txt>
              <Tag tone={v.purpose === 'PAYMENT' ? 'orange' : v.purpose === 'ORDER' ? 'blue' : 'grey'} label={t(WHAT[v.purpose])} />
            </View>
            <Txt size={12} color="t3" numberOfLines={1}>{time(v.at)}{v.city ? ` · ${v.city}` : ''}{who === 'team' && v.by ? ` · ${v.by}` : ''}</Txt>
            {v.note ? <Txt size={13} color="t2" numberOfLines={3}>{v.note}</Txt> : null}
            {v.nextDate ? <Txt size={12} color="t3">{v.amount ? t('₹ {amount} promised by {date}', { amount: Math.round(v.amount).toLocaleString('en-IN'), date: dm(v.nextDate) }) : t('Pays by {date}', { date: dm(v.nextDate) })}</Txt> : null}
          </View>
          {v.lat !== null && v.lng !== null ? (
            <Pressable hitSlop={8} accessibilityLabel={t('Open on the map')} onPress={() => void Linking.openURL(`https://maps.google.com/?q=${v.lat},${v.lng}`)} style={{ paddingTop: 2 }}>
              <Icon name="pin" size={18} color={c.t3} />
            </Pressable>
          ) : null}
        </Row>
      ))}
    </Page>
  );
}
