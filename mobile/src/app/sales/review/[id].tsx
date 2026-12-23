/** Sales app · Review sauda: the lines against today's rate, the party's position, approve or reject (with a reason) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, post } from '@/lib/api';
import { date, dateLong, initials, kg, rate, rupees } from '@/lib/format';
import type { Review } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { StatusTag } from '@/ui/bits';
import { Button, Card, Divider, IconButton, Initials, KV, Row, SectionHead, Tag, Txt } from '@/ui/kit';
import { BackHeader, ConfirmSheet, ErrorView, Footer, Loading, Notice, Page } from '@/ui/layout';
import { call } from '@/ui/salesRows';

const ACTION: Record<string, string> = { SUBMITTED: 'Sent for approval', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, refreshing, reload } = useApi<Review>(`/sales-app/orders/${id}`);
  const [ask, setAsk] = useState<null | 'approve' | 'reject'>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const decide = async (action: 'approve' | 'reject', reason: string) => {
    setBusy(true); setErr(null);
    try {
      await post(`/sales-app/orders/${id}/decide`, { action, reason: reason || undefined });
      setAsk(null);
      setDone(action === 'approve' ? 'Approved. The customer has been notified.' : 'Rejected. The customer has been notified.');
      await reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save. Please try again.'); } finally { setBusy(false); }
  };

  const waiting = data?.status === 'PENDING_APPROVAL';
  const p = data?.party;

  return (
    <Page
      header={<BackHeader title={p?.name ?? 'Review'} subtitle={data ? `${data.number} · ${dateLong(data.date)}` : undefined}
        right={p?.mobile ? <IconButton name="phone" size={36} label={`Call ${p.name}`} onPress={() => call(p.mobile)} /> : undefined} />}
      footer={waiting ? (
        <Footer>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button flex danger title="Reject" onPress={() => { setErr(null); setAsk('reject'); }} />
            <Button flex primary title="Approve" icon="check" onPress={() => { setErr(null); setAsk('approve'); }} />
          </View>
        </Footer>
      ) : undefined}
      refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data && p ? (
        <>
          {done ? <Notice tone="green" icon="check" text={done} /> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <StatusTag status={data.status} label={waiting ? 'Waiting for approval' : data.status === 'OPEN' ? 'Approved' : data.status === 'REJECTED' ? 'Rejected' : data.status} />
            <Txt w={600} num>{kg(data.qty)} · {rupees(data.amount)}</Txt>
          </View>

          <View>
            <SectionHead title="Sauda" />
            {data.lines.map((l, i) => (
              <Row key={i} last={i === data.lines.length - 1}>
                {l.brand ? <Initials text={initials(l.brand)} /> : <Initials icon="yarn" />}
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Txt w={500} numberOfLines={1}>{[l.brand, l.itemName].filter(Boolean).join(' ')}</Txt>
                  <Txt size={12} color="t3">{[l.grade, kg(l.qty)].filter(Boolean).join(' · ')}</Txt>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                    {l.offer && <Tag tone="orange" label={`Offer ${rate(l.rate)} · today ${rate(l.listRate)}`} />}
                    {l.belowFloor && <Tag tone="red" label={`Below minimum ${rate(l.minRate)}`} />}
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt w={600} num>{rate(l.rate)}</Txt>
                  <Txt size={12} color="t3" num>{rupees(l.amount)}</Txt>
                </View>
              </Row>
            ))}
          </View>

          <Card style={{ gap: 2 }}>
            <Txt size={15} w={600} style={{ marginBottom: 6 }}>Party position</Txt>
            <KV k="Balance now" v={rupees(p.balance)} />
            <KV k="After this sauda" v={rupees(p.afterOrder)} strong tone={p.overLimit ? 'hot' : undefined} />
            <KV k="Credit limit" v={p.creditLimit ? rupees(p.creditLimit) : 'Not set'} />
            {p.overdue > 0 && <KV k="Overdue" v={`${rupees(p.overdue)} · oldest ${p.oldestDays} days`} tone="hot" />}
            {p.creditDays > 0 && <KV k="Credit days" v={`${p.creditDays} days`} />}
            {p.status && p.status !== 'ACTIVE' && <KV k="Status" v={p.status} tone="hot" />}
            <Divider />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button title="Party details" onPress={() => router.push(`/sales/party/${p.id}`)} />
            </View>
          </Card>

          {(() => {
            const fromApp = /^Customer app/.test(data.remark ?? '');
            const fromSalesApp = /^Sales app/.test(data.remark ?? '');
            const note = (data.remark ?? '').replace(/^(Customer|Sales) app:?\s*/, '');
            return (
              <>
                {fromApp && <Tag label="Placed by the customer in the app" />}
                {fromSalesApp && <Tag label="Booked in the Sales app" />}
                {note ? <KV k="Note" v={note} /> : null}
              </>
            );
          })()}

          {data.lastBills.length > 0 && (
            <View>
              <SectionHead title="Last bills" />
              {data.lastBills.map((b, i) => (
                <Row key={b.number} last={i === data.lastBills.length - 1}>
                  <Initials icon="file" />
                  <View style={{ flex: 1 }}><Txt w={500}>{b.number}</Txt><Txt size={12} color="t3">{date(b.date)}</Txt></View>
                  <Txt size={13} color="t2" num>{kg(b.qty)} @ {rate(b.rate)}</Txt>
                </Row>
              ))}
            </View>
          )}

          <View>
            <SectionHead title="History" />
            {data.history.map((h, i) => (
              <Row key={i} last={i === data.history.length - 1}>
                <View style={{ flex: 1 }}>
                  <Txt w={500}>{ACTION[h.action] ?? h.action}{h.userName ? ` · ${h.userName}` : ''}</Txt>
                  {h.reason ? <Txt size={12} color="t2">{h.reason}</Txt> : null}
                </View>
                <Txt size={12} color="t3">{date(h.at)}</Txt>
              </Row>
            ))}
          </View>
        </>
      ) : null}

      <ConfirmSheet visible={ask === 'approve'} title="Approve this sauda?" text={data ? `${data.number} · ${p?.name} · ${kg(data.qty)} · ${rupees(data.amount)}. It becomes an open order and the customer is notified.` : ''}
        confirm="Approve" busy={busy} error={err} onConfirm={() => void decide('approve', '')} onClose={() => setAsk(null)} />
      <ConfirmSheet visible={ask === 'reject'} title="Reject this sauda?" text="The customer sees this reason." confirm="Reject" danger reason reasonRequired reasonPlaceholder="Reason (required), e.g. rate too low, clear overdue first"
        busy={busy} error={err} onConfirm={(r) => void decide('reject', r)} onClose={() => setAsk(null)} />
      {!waiting && data && !done && data.status !== 'PENDING_APPROVAL' && <Txt size={12} color="t3" center>This sauda is no longer waiting for approval.</Txt>}
      <View style={{ height: 4 }} />
      {/* go back to the queue after a decision */}
      {done && <Button title="Back to approvals" onPress={() => router.navigate('/sales/approvals')} />}
    </Page>
  );
}
