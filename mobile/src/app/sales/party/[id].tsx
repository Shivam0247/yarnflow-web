/** Sales app · One party: call / WhatsApp, credit, balance, bills to collect, recent saudas, book a sauda */
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';
import { basket } from '@/lib/basket';
import { date, kg, mobile, rupees } from '@/lib/format';
import type { PartyDetail } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { StatusTag } from '@/ui/bits';
import { Button, Card, Initials, KV, Row, SectionHead, Tag, Txt } from '@/ui/kit';
import { BackHeader, ErrorView, Footer, Loading, Page } from '@/ui/layout';
import { call } from '@/ui/salesRows';

const LABEL: Record<string, string> = { PENDING_APPROVAL: 'Waiting', OPEN: 'Open', PARTIAL: 'Part dispatched', COMPLETED: 'Dispatched', CANCELLED: 'Cancelled', REJECTED: 'Rejected' };

export default function Party() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: p, error, loading, refreshing, reload } = useApi<PartyDetail>(`/sales-app/parties/${id}`);
  const m = String(p?.mobile ?? '').replace(/\D/g, '').slice(-10);

  return (
    <Page header={<BackHeader title={p?.name ?? 'Party'} subtitle={p ? [p.city, p.gstin].filter(Boolean).join(' · ') : undefined} />}
      footer={p ? <Footer><Button primary title="Book a sauda" icon="plus" onPress={() => { basket.clear(); basket.setParty(p.id, p.name); router.push('/sales/book'); }} /></Footer> : undefined}
      refreshing={refreshing} onRefresh={reload}>
      {loading && !p ? <Loading /> : error && !p ? <ErrorView error={error} onRetry={reload} /> : p ? (
        <>
          {m.length === 10 && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button flex title={`Call ${mobile(m)}`} icon="phone" onPress={() => call(m)} />
              <Button flex title="WhatsApp" icon="whatsapp" onPress={() => void Linking.openURL(`https://wa.me/91${m}`)} />
            </View>
          )}
          <Card filled style={{ gap: 2 }}>
            <Txt size={13} color="t3">Balance</Txt>
            <Txt size={28} lh={34} w={600} num color={p.creditLimit > 0 && p.balance > p.creditLimit ? 'hot' : 't1'}>{rupees(p.balance)}</Txt>
            <View style={{ height: 6 }} />
            {p.overdue > 0 && <KV k="Overdue" v={`${rupees(p.overdue)} · oldest ${p.oldestDays} days`} tone="hot" />}
            <KV k="Credit limit" v={p.creditLimit ? rupees(p.creditLimit) : 'Not set'} />
            {p.creditDays > 0 && <KV k="Credit days" v={`${p.creditDays} days`} />}
            {p.lastPayment && <KV k="Last payment" v={`${rupees(p.lastPayment.amount)} · ${date(p.lastPayment.date)}`} />}
            {p.salesPerson && <KV k="Sales person" v={p.salesPerson} />}
          </Card>

          <View>
            <SectionHead title={`Bills to collect${p.bills.length ? ` · ${p.bills.length}` : ''}`} />
            {p.bills.length ? p.bills.map((b, i) => (
              <Row key={b.id} last={i === p.bills.length - 1}>
                <Initials icon="file" />
                <View style={{ flex: 1 }}><Txt w={500}>{b.number}</Txt><Txt size={12} color="t3">{date(b.date)}{b.dueDate ? ` · due ${date(b.dueDate)}` : ''}</Txt></View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Txt w={600} num>{rupees(b.pending)}</Txt>
                  {b.overdueDays > 0 && <Tag tone="red" label={`${b.overdueDays} days overdue`} />}
                </View>
              </Row>
            )) : <Txt size={13} color="t3" style={{ paddingVertical: 8 }}>Nothing to collect.</Txt>}
          </View>

          <View>
            <SectionHead title="Recent saudas" />
            {p.orders.length ? p.orders.map((o, i) => (
              <Row key={o.id} last={i === p.orders.length - 1} onPress={o.status === 'PENDING_APPROVAL' ? () => router.push(`/sales/review/${o.id}`) : undefined}>
                <Initials icon="orders" />
                <View style={{ flex: 1, minWidth: 0 }}><Txt w={500}>{o.number}</Txt><Txt size={12} color="t3" numberOfLines={1}>{date(o.date)} · {o.items || '—'}</Txt></View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Txt w={600} num>{kg(o.qty)}</Txt>
                  <StatusTag status={o.status} label={LABEL[o.status] ?? o.status} />
                </View>
              </Row>
            )) : <Txt size={13} color="t3" style={{ paddingVertical: 8 }}>No saudas yet.</Txt>}
          </View>
          {p.address1 ? <KV k="Address" v={p.address1} /> : null}
          {p.email ? <KV k="Email" v={p.email} /> : null}
        </>
      ) : null}
    </Page>
  );
}
