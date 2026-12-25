/** Sales app · Home (design: Shree Umiya Yarn · Sales App - Sales home) */
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { basket } from '@/lib/basket';
import { dateLong, dm, greeting, initials, kg, lakhs, num, plural, todayIso } from '@/lib/format';
import { setPendingCount } from '@/lib/pending';
import { useSession } from '@/lib/session';
import type { SalesHome } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import type { FollowUp } from '@/ui/followUp';
import { Button, Card, IconButton, Initials, Logo, Progress, Row, SectionHead, Tag, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { FollowLine, QueueLine } from '@/ui/salesRows';
import { Tile } from '@/ui/bits';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { useSide } from '@/ui/frame';
import { t } from '@/lib/i18n';

function Header({ name, count }: { name: string; count: number }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  return (
    <View style={{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: side, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: c.bd }}>
      <Pressable onPress={() => router.push('/sales/profile')} accessibilityRole="button" accessibilityLabel={t('Profile and settings')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
        <Logo size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt size={15} w={600} numberOfLines={1}>{greeting()}, {name}</Txt>
          <Txt size={12} color="t3" numberOfLines={1}>{t('Sales')} · {dateLong(todayIso())}</Txt>
        </View>
      </Pressable>
      <IconButton name="bell" label={count ? `Notifications, ${count} new` : 'Notifications'} dot={count > 0} onPress={() => router.navigate('/sales/approvals')} />
    </View>
  );
}

export default function SalesHomeScreen() {
  const { sales } = useSession();
  const { data, error, loading, refreshing, reload } = useApi<SalesHome>('/sales-app/home');
  const due = useApi<{ rows: FollowUp[] }>('/sales-app/followups/due');
  const visits = useApi<{ rows: unknown[] }>('/sales-app/visits');
  useEffect(() => { if (data) setPendingCount(data.approvals.count); }, [data]);
  const first = (data?.personName || data?.userName || sales?.user.name || '').split(' ')[0];

  return (
    <Page header={<Header name={first} count={data?.approvals.count ?? 0} />} refreshing={refreshing} onRefresh={() => { reload(); due.reload(); visits.reload(); }}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          {/* customers cannot book until today's rates are out: an admin / accountant publishes them from here */}
          {data.ratesLive === false && (sales?.user.role === 'ADMIN' || sales?.user.role === 'ACCOUNTANT') ? (
            <Pressable onPress={() => router.push('/sales/publish-rates')} accessibilityRole="button">
              <Notice tone="orange" icon="alert" text={t('Today\'s rates are not published, so customers cannot book. Tap to publish them.')} />
            </Pressable>
          ) : null}
          <Card filled>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Txt size={13} color="t3">{t('Waiting for your approval')}</Txt>
                <Txt size={28} lh={34} w={600} num>{plural(data.approvals.count, 'sauda')}</Txt>
                <Txt size={13} color="t2" num>{kg(data.approvals.qty)} · {lakhs(data.approvals.amount)}</Txt>
              </View>
              <Button primary title={t('Review')} disabled={!data.approvals.count} onPress={() => router.navigate('/sales/approvals')} />
            </View>
            {(data.approvals.offers > 0 || data.approvals.overLimit > 0 || data.approvals.overdue > 0) && (
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {data.approvals.offers > 0 && <Tag tone="orange" label={plural(data.approvals.offers, 'rate offer')} />}
                {data.approvals.overLimit > 0 && <Tag tone="red" label={`${num(data.approvals.overLimit)} over credit limit`} />}
                {data.approvals.overdue > 0 && <Tag tone="red" label={t('{n} with overdue', { n: num(data.approvals.overdue) })} />}
              </View>
            )}
          </Card>

          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Tile label={t('Booked today')} value={kg(data.bookedToday.qty)} sub={`${lakhs(data.bookedToday.amount)} · ${plural(data.bookedToday.count, 'sauda')}`} />
              <Tile label={t('Overdue to collect')} value={lakhs(data.overdue.amount)} sub={plural(data.overdue.parties, 'party', 'parties')} hot={data.overdue.amount > 0} onPress={() => router.navigate('/sales/collections')} />
            </View>
            <Card style={{ gap: 6, paddingVertical: 12, paddingHorizontal: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Txt size={12} color="t3">{t('{month} target', { month: t(data.target.monthLabel) })}</Txt>
                <Txt size={13} w={600} num>{data.target.targetKg ? `${num(data.target.achievedKg)} / ${num(data.target.targetKg)} kg` : t('{kg} kg booked', { kg: num(data.target.achievedKg) })}</Txt>
              </View>
              <Progress pct={data.target.pct ?? 0} />
              <Txt size={12} color="t3">
                {data.target.targetKg
                  ? data.target.toGoKg > 0 ? `${data.target.pct}% · ${t('{kg} kg to go in {days}', { kg: num(data.target.toGoKg), days: plural(data.target.daysLeft, 'day') })}` : `${data.target.pct}% · ${t('target reached')}`
                  : t('No target set for this month (ERP › Sales Targets)')}
              </Txt>
            </Card>
            <Pressable accessibilityRole="link" onPress={() => router.push('/sales/visits')}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
              <Txt size={13} color="t2">{t('Visits today')} · {visits.data ? visits.data.rows.length : '–'}</Txt>
              <Txt size={13} w={600}>{t('Visit log ›')}</Txt>
            </Pressable>
          </View>

          <View>
            <SectionHead title={t('Needs your approval')} link={data.approvals.count ? `${t('All')} ${data.approvals.count}` : undefined} onLink={() => router.navigate('/sales/approvals')} />
            {data.approvals.top.length ? data.approvals.top.map((q, i) => (
              <QueueLine key={q.id} q={q} last={i === data.approvals.top.length - 1} onPress={() => router.push(`/sales/review/${q.id}`)} />
            )) : <Empty icon="check" title={t('All caught up')} text={t('No sauda is waiting for approval.')} />}
          </View>

          <View>
            <SectionHead title={t('Follow up today')} link={t('Collections')} onLink={() => router.navigate('/sales/collections')} />
            {/* promises and calls due today first (from Payment Followup), then the oldest overdue */}
            {(due.data?.rows ?? []).slice(0, 3).map((f, i, a) => (
              <Row key={'f' + f.id} last={i === a.length - 1 && !data.overdue.top.length} onPress={() => router.push(`/sales/party/${f.partyId}`)}>
                <Initials text={initials(f.party)} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={500} numberOfLines={1}>{f.party}</Txt>
                  <Txt size={12} color={f.lateDays ? 'hot' : 't3'} numberOfLines={1}>{f.amount ? t('{amount} promised for {date}', { amount: lakhs(f.amount), date: dm(f.nextDate) }) : t('Call back on {date}', { date: dm(f.nextDate) })}{f.lateDays ? ` · ${t(f.lateDays === 1 ? '{n} day late' : '{n} days late', { n: f.lateDays })}` : ''}</Txt>
                </View>
                <Tag tone={f.lateDays ? 'red' : 'orange'} label={t(f.lateDays ? 'Late' : 'Today')} />
              </Row>
            ))}
            {data.overdue.top.length ? data.overdue.top.map((f, i) => (
              <FollowLine key={f.partyId} f={f} last={i === data.overdue.top.length - 1} onPress={() => router.push(`/sales/party/${f.partyId}`)} />
            )) : <Txt size={13} color="t3" style={{ paddingVertical: 10 }}>{t('No overdue payments.')} </Txt>}
          </View>

          <Button title={t('Book a sauda')} icon="plus" onPress={() => { basket.clear(); router.push('/sales/book'); }} />
          {!data.mine && <Txt size={12} color="t3" center>{t(data.personName ? 'Showing all customers' : 'Showing all customers (your user is not linked to a sales person)')}</Txt>}
        </>
      ) : null}
    </Page>
  );
}
