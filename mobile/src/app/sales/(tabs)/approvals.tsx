/** Sales app · Approvals (design: Approvals — Pending / Rate offers / Done today) */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { hm, initials } from '@/lib/format';
import { setPendingCount } from '@/lib/pending';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, Seg, T, type TagTone } from '@/ui/d';
import { Button, Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

export type OrderCard = {
  /** payment term: VND (1 day) or Dhara (15 days) */ creditDays?: number; term?: 'VND' | 'DHARA';
  id: number; number: string; date: string; status: string; createdAt: string; partyId: number; partyName: string; amount: number; qty: number;
  item: string; detail: string; grade: string | null; lot: string | null; rate: number; offer: number | null; listRate: number | null; counterRate: number | null;
  /** today's list rate of a waiting sauda, and how far it moved from the rate it was sent at */
  todayRate?: number | null; rateMoved?: number | null;
  creditLimit: number; overLimit: boolean; overBy: number; limitLeft: number | null; overdue: number; overdueDays: number; overdueBucket: string | null;
  decision?: { action: string; reason: string | null; at: string; by: string | null } | null;
};
type Tab = 'pending' | 'offers' | 'done';
const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;
const dm = (d: string) => d.slice(8, 10) + '-' + d.slice(5, 7);

/** the red / grey / green flags under a card, as the design: overdue (or its age bucket), credit limit */
export function flagsOf(o: OrderCard): { label: string; tone: TagTone }[] {
  const od = o.overdue > 0.5 ? { label: o.overdueDays > 60 && o.overdueBucket ? `${t(o.overdueBucket)} ${inr(o.overdue)}` : `${t('Overdue')} ${inr(o.overdue)}`, tone: 'red' as TagTone } : { label: t('No overdue'), tone: 'green' as TagTone };
  const lim = o.overLimit ? { label: t('Over limit by {amount}', { amount: inr(o.overBy) }), tone: 'red' as TagTone } : o.limitLeft !== null ? { label: t('Limit left {amount}', { amount: inr(o.limitLeft) }), tone: 'gray' as TagTone } : null;
  return o.overLimit ? [lim!, od] : lim ? [od, lim] : [od];
}

function Card({ o, onApprove, onReject }: { o: OrderCard; onApprove: () => void; onReject: () => void }) {
  const { c } = useTheme();
  const flags = flagsOf(o);
  const red = flags.some((f) => f.tone === 'red');
  const open = o.status === 'PENDING_APPROVAL' && !o.counterRate && !o.decision;
  const quick = open && o.offer === null && !red;
  const d = o.decision;
  const rateLabel = d?.action === 'COUNTERED' ? t('Your rate sent') : o.offer !== null ? t('Offer vs list ₹ {rate}', { rate: o.listRate!.toFixed(2) }) : t(d?.action === 'APPROVED' && o.listRate && o.rate < o.listRate - 0.001 ? 'Approved at offer' : 'List rate');
  const rateText = d?.action === 'COUNTERED' && o.counterRate ? `₹ ${o.counterRate.toFixed(2)}`
    : o.offer !== null && o.listRate ? `₹ ${o.offer.toFixed(2)}  (−${(o.listRate - o.offer).toFixed(2)})` : `₹ ${o.rate.toFixed(2)}`;
  return (
    <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={13} w={600} color="t2">{initials(o.partyName)}</Txt></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w={600} numberOfLines={1}>{o.partyName}</Txt>
          <Txt size={12} color="t3">{o.number} · {dm(o.date)}{hm(o.createdAt) ? ` · ${hm(o.createdAt)}` : ''}</Txt>
        </View>
        <Txt w={600} num>{inr(o.amount)}</Txt>
      </View>
      <Txt><Txt w={500}>{o.item}</Txt><Txt color="t3"> · {o.detail}</Txt></Txt>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.s1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 }}>
        <Txt size={13} color="t3">{rateLabel}</Txt>
        <Txt size={13} w={600} num>{rateText}</Txt>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>{flags.map((f) => <T key={f.label} label={f.label} tone={f.tone} />)}</View>
      {open ? (
        <View style={{ flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
          <Button title={t('Reject')} onPress={onReject} style={{ flex: 1, height: 38, borderRadius: 9 }} />
          {quick ? <Button primary title={t('Approve')} onPress={onApprove} style={{ flex: 1.4, height: 38, borderRadius: 9 }} />
            : <Button primary title={t('Review')} onPress={() => router.push(`/sales/review/${o.id}`)} style={{ flex: 1.4, height: 38, borderRadius: 9 }} />}
        </View>
      ) : d ? (
        <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T label={t(d.action === 'APPROVED' ? 'Approved' : d.action === 'REJECTED' ? 'Rejected' : 'Rate sent')} tone={d.action === 'APPROVED' ? 'green' : d.action === 'REJECTED' ? 'red' : 'orange'} />
          <Txt size={12} color="t3" numberOfLines={1} style={{ flex: 1 }}>
            {d.action === 'APPROVED' ? t('By {name} · {time}', { name: d.by ?? '—', time: hm(d.at) }) : d.action === 'REJECTED' ? (d.reason ?? t('Customer will get a call from you')) : t(o.status === 'PENDING_APPROVAL' ? 'Waiting for the customer' : o.status === 'CANCELLED' ? 'Customer declined' : 'Customer accepted')}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

export default function Approvals() {
  const [tab, setTab] = useState<Tab>('pending');
  const { data, error, loading, refreshing, reload } = useApi<{ counts: Record<Tab, number>; rows: OrderCard[] }>(`/sales-app/approvals${qs({ tab })}`);
  const [reject, setReject] = useState<OrderCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (data) setPendingCount(data.counts.pending); }, [data]);

  const act = async (o: OrderCard, action: 'approve' | 'reject', reason?: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await post<{ nextId: number | null; left: number; by: string; at: string; notified: { app: boolean } }>(`/sales-app/review/${o.id}/decide`, { action, reason });
      setReject(null);
      if (action === 'approve') router.push({ pathname: '/sales/approved', params: { id: String(o.id), by: r.by, at: r.at, next: r.nextId ? String(r.nextId) : '', left: String(r.left), app: r.notified.app ? '1' : '' } });
      reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : t('Could not save. Please try again.')); } finally { setBusy(false); }
  };

  return (
    <Page
      header={
        <Hdr column>
          <View><Txt size={22} lh={28} w={600} accessibilityRole="header">{t('Approvals')}</Txt><Txt size={13} color="t3">{t('Saudas from your customers')}</Txt></View>
          <Seg<Tab> fs={13} value={tab} onChange={setTab} items={[
            { key: 'pending', label: t('Pending'), count: data?.counts.pending ?? '–' },
            { key: 'offers', label: t('Rate offers'), count: data?.counts.offers ?? '–' },
            { key: 'done', label: t('Done today'), count: data?.counts.done ?? '–' }
          ]} />
        </Hdr>
      }
      style={{ paddingTop: 14 }} gap={10} refreshing={refreshing} onRefresh={reload}>
      {err && !reject ? <Notice tone="red" icon="alert" text={err} /> : null}
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.rows.length ? (
        <Txt color="t3" center style={{ marginTop: 48 }}>{t('All caught up.')}</Txt>
      ) : data.rows.map((o) => <Card key={o.id} o={o} onApprove={() => void act(o, 'approve')} onReject={() => { setErr(null); setReject(o); }} />)}
      <ConfirmSheet visible={!!reject} title={t('Reject {no}?', { no: reject?.number ?? '' })} text={reject ? `${reject.partyName} · ${reject.item}. ${t('Tell them why — they see it in their app.')}` : ''}
        confirm={t('Reject')} danger reason reasonRequired reasonPlaceholder={t('Reason (the customer sees it)')} busy={busy} error={err}
        onConfirm={(r) => reject && void act(reject, 'reject', r)} onClose={() => setReject(null)} />
    </Page>
  );
}
