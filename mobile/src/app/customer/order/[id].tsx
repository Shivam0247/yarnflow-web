/** Customer app · One order: status, lines, what happened to it, its bills; cancel while it waits for approval */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { date, dateLong, initials, kg, rate, rupees, time } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { OrderDetail } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { StatusTag } from '@/ui/bits';
import { Button, Card, Divider, Initials, KV, Row, SectionHead, Tag, Txt } from '@/ui/kit';
import { BackHeader, ConfirmSheet, ErrorView, Footer, Loading, Notice, Page } from '@/ui/layout';

const ACTION: Record<string, string> = { SUBMITTED: 'Placed, waiting for approval', APPROVED: 'Approved', REJECTED: 'Not approved', CANCELLED: 'Cancelled', CREATED: 'Created' };

export default function Order() {
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>();
  const { account } = useSession();
  const { data, error, loading, refreshing, reload } = useApi<OrderDetail>(account ? `/portal/orders/${id}${qs({ accountId: account.id })}` : null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cErr, setCErr] = useState<string | null>(null);

  const cancel = async (reason: string) => {
    setBusy(true); setCErr(null);
    try {
      await post(`/portal/orders/${id}/cancel`, { accountId: account?.id, reason: reason || undefined });
      setAsking(false);
      await reload();
    } catch (e) { setCErr(e instanceof ApiError ? e.message : 'Could not cancel. Please call us.'); } finally { setBusy(false); }
  };

  return (
    <Page
      header={<BackHeader title={data?.number ?? 'Order'} subtitle={data ? `${dateLong(data.date)} · ${data.companyName}` : undefined} onBack={() => (router.canGoBack() ? router.back() : router.replace('/customer/orders'))} />}
      footer={data?.canCancel ? <Footer><Button danger title="Cancel this order" onPress={() => setAsking(true)} /></Footer> : undefined}
      refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          {placed === '1' && data.status === 'PENDING_APPROVAL' && <Notice tone="green" icon="check" text={`Order ${data.number} placed. We'll notify you when it is approved.`} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <StatusTag status={data.status} label={data.statusLabel} />
            <Txt size={13} color="t3" num>{kg(data.qty)}</Txt>
          </View>

          <View>
            <SectionHead title="Items" />
            {data.lines.map((l, i) => (
              <Row key={i} last={i === data.lines.length - 1}>
                {l.brand ? <Initials text={initials(l.brand)} /> : <Initials icon="yarn" />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={500} numberOfLines={1}>{l.itemName}</Txt>
                  <Txt size={12} color="t3">{[l.brand, l.grade].filter(Boolean).join(' · ') || 'Any brand'} · {kg(l.qty)} × {rate(l.rate)}</Txt>
                  {l.listRate && l.rate < l.listRate ? <View style={{ marginTop: 4 }}><Tag tone="orange" label={`Your offer · rate was ${rate(l.listRate)}`} /></View> : null}
                </View>
                <Txt w={600} num>{rupees(l.amount)}</Txt>
              </Row>
            ))}
          </View>

          <Card filled style={{ gap: 2 }}>
            <KV k="Amount" v={rupees(data.taxable)} />
            <KV k="GST" v={rupees(data.gst)} />
            <Divider />
            <KV k="Total" v={rupees(data.amount)} strong />
          </Card>
          {data.remark && data.remark.replace(/^Customer app:?\s*/, '') ? <KV k="Your note" v={data.remark.replace(/^Customer app:?\s*/, '')} /> : null}

          {data.bills.length > 0 && (
            <View>
              <SectionHead title="Dispatched" link="Bills" onLink={() => router.navigate('/customer/bills')} />
              {data.bills.map((bl, i) => (
                <Row key={bl.id} last={i === data.bills.length - 1}>
                  <Initials icon="truck" />
                  <View style={{ flex: 1 }}><Txt w={500}>Bill {bl.number}</Txt><Txt size={12} color="t3">{date(bl.date)}</Txt></View>
                  <Txt w={600} num>{kg(bl.qty)}</Txt>
                </Row>
              ))}
            </View>
          )}

          <View>
            <SectionHead title="History" />
            {data.history.length ? data.history.map((h, i) => (
              <Row key={i} last={i === data.history.length - 1}>
                <View style={{ flex: 1 }}>
                  <Txt w={500}>{ACTION[h.action] ?? h.action}</Txt>
                  {h.reason && h.action !== 'SUBMITTED' ? <Txt size={12} color="t2">{h.reason}</Txt> : null}
                </View>
                <Txt size={12} color="t3">{date(h.at)} {time(h.at)}</Txt>
              </Row>
            )) : <Txt size={13} color="t3">No changes yet.</Txt>}
          </View>
        </>
      ) : null}
      <ConfirmSheet visible={asking} title="Cancel this order?" text="Your order will be cancelled. You can place a new one at any time." confirm="Cancel order" danger reason reasonPlaceholder="Reason (optional)"
        busy={busy} error={cErr} onConfirm={(r) => void cancel(r)} onClose={() => setAsking(false)} />
    </Page>
  );
}
