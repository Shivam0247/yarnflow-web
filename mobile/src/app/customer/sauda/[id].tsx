/** Customer app · Track sauda (design: Track — part dispatches & bills) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { amt2, dmy, hm, rupees, dmyAt } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { CUST_TABS, SaudaSteps, type SaudaRow } from '@/ui/cust';
import { Hdr, IB, T, type TagTone } from '@/ui/d';
import { Icon, type IconName } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page, StaticTabBar } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Dispatch = { no: number; billId: number; billNo: string; date: string; createdAt: string; amount: number; boxes: number; qty: number; ewbNo: string | null; ewbValidTill: string | null;
  transporter: string | null; lrNo: string | null; vehicleNo: string | null; driverName: string | null; driverMobile: string | null; label: string; tone: TagTone };
type Track = SaudaRow & { approvedAt: string | null; delivered: number; inTransit: number; pending: number; billed: number; dispatches: Dispatch[];
  billTo?: { name: string; gstin: string | null; address: string | null }; deliverTo?: { name: string; address: string | null; same: boolean };
  broker?: string | null; creditDays?: number | null; dueDate?: string | null };

const kgs = (n: number) => Math.round(n).toLocaleString('en-IN');

function Kv({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Txt size={13} color="t3" numberOfLines={1} style={{ flexShrink: 0 }}>{t(k)}</Txt>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>{typeof children === 'string' ? <Txt size={13} num style={{ textAlign: 'right' }}>{children}</Txt> : children}</View>
    </View>
  );
}
function SBtn({ icon, label, onPress, dark }: { icon?: IconName; label: string; onPress: () => void; dark?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 8, backgroundColor: dark ? c.ib : c.s2, opacity: pressed ? 0.85 : 1 })}>
      {icon && <Icon name={icon} size={15} color={dark ? c.it : c.t1} />}
      <Txt size={13} w={500} style={{ color: dark ? c.it : c.t1 }}>{t(label)}</Txt>
    </Pressable>
  );
}
const LegendDot = ({ color, label }: { color: string; label: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Txt size={12} color="t2" num>{label}</Txt></View>
);

export default function TrackScreen() {
  const { c } = useTheme();
  const { id, acc } = useLocalSearchParams<{ id: string; acc?: string }>();
  const { account } = useSession();
  // the firm it is booked for (lists show every firm of the number); else the firm open in the app
  const accId = Number(acc) || account?.id || 0;
  const { data: s, error, loading, refreshing, reload } = useApi<Track>(accId ? `/portal/saudas/${id}${qs({ accountId: accId })}` : null);
  const l = s?.lines[0];
  const sub = l ? [[l.company, l.item].filter(Boolean).join(' '), l.grade, l.lot ? t('lot {no}', { no: l.lot }) : null].filter(Boolean).join(' · ') : '';
  const card = { borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 } as const;
  const openBill = (billId: number) => router.push({ pathname: '/customer/invoice/[id]', params: { id: String(billId), acc: String(accId) } });
  const [busy, setBusy] = useState<'accept' | 'decline' | 'cancel' | null>(null);
  const [ask, setAsk] = useState<'decline' | 'cancel' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const act = async (what: 'accept' | 'decline' | 'cancel', reason?: string) => {
    if (!accId || !s) return;
    setBusy(what); setErr(null);
    try {
      if (what === 'cancel') await post(`/portal/orders/${s.id}/cancel${qs({ accountId: accId })}`, { accountId: accId, reason: reason || undefined });
      else await post(`/portal/orders/${s.id}/counter${qs({ accountId: accId })}`, { accept: what === 'accept' });
      setAsk(null);
      reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : t('Could not save. Please try again.')); } finally { setBusy(null); }
  };

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} dim onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/saudas'))} />
          <View style={{ flex: 1, minWidth: 0 }}><Txt size={17} w={600}>{s?.number ?? ''}</Txt><Txt size={12} color="t3" numberOfLines={2}>{sub}</Txt></View>
          {s && <T label={s.label} tone={s.tone} />}
        </Hdr>
      }
      footer={<StaticTabBar tabs={CUST_TABS} active="saudas" padH={6} />}
      gap={12} refreshing={refreshing} onRefresh={reload}>
      {loading && !s ? <Loading /> : error && !s ? <ErrorView error={error} onRetry={reload} /> : s ? (
        <>
          <View style={card}>
            <SaudaSteps s={s} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[[t('Sauda'), s.qty], [t('Dispatched'), s.dispatched], [t('Balance'), s.pending]].map(([k, v]) => (
                <View key={k as string} style={{ flex: 1, gap: 2 }}><Txt size={12} color="t3">{k}</Txt><Txt size={16} w={600} num>{kgs(v as number)} kg</Txt></View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2, backgroundColor: c.s3 }} accessibilityRole="image"
              accessibilityLabel={t('{a} kg delivered, {b} kg in transit, {c} kg pending', { a: kgs(s.delivered), b: kgs(s.inTransit), c: kgs(s.pending) })}>
              {s.delivered > 0 && <View style={{ width: `${(s.delivered / s.qty) * 100}%`, backgroundColor: '#22C55E' }} />}
              {s.inTransit > 0 && <View style={{ width: `${(s.inTransit / s.qty) * 100}%`, backgroundColor: '#3B82F6' }} />}
            </View>
            <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
              <LegendDot color="#22C55E" label={`${t('Delivered')} ${kgs(s.delivered)}`} />
              <LegendDot color="#3B82F6" label={`${t('In transit')} ${kgs(s.inTransit)}`} />
              <LegendDot color={c.bd2} label={`${t('Pending')} ${kgs(s.pending)}`} />
            </View>
            <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10, gap: 6 }}>
              <Kv k={s.approvedAt ? 'Booked · rate approved' : 'Booked'}>{dmy(s.date)}</Kv>
              <Kv k="Billed so far"><Txt size={13} w={600} num>{t('{a} of {b}', { a: rupees(s.billed), b: rupees(s.amount) })}</Txt></Kv>
            </View>
          </View>

          {/* the sauda: rate and value, who it is billed to, where it goes, the broker, the credit asked */}
          <View style={card}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1, gap: 2 }}><Txt size={12} color="t3">{t('Rate')}</Txt><Txt size={16} w={600} num>₹ {(l?.rate ?? 0).toFixed(2)}<Txt size={11} color="t3">/kg</Txt></Txt></View>
              <View style={{ flex: 1, gap: 2 }}><Txt size={12} color="t3">{t('Value')}</Txt><Txt size={16} w={600} num>{rupees(s.amount)}</Txt></View>
              <View style={{ flex: 1, gap: 2 }}><Txt size={12} color="t3">{t('Payment')}</Txt><Txt size={16} w={600} num>{(s.creditDays ?? 0) > 1 ? t('Dhara') : t('VND')}</Txt><Txt size={11} color="t3" num>{s.creditDays ? t(s.creditDays === 1 ? '{n} day' : '{n} days', { n: s.creditDays }) : t('Cash')}</Txt></View>
            </View>
            {s.billTo ? (
              <View style={{ flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
                <Icon name="file" size={16} color={c.t3} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={12} color="t3">{t('Bill to')}</Txt>
                  <Txt w={600}>{s.billTo.name}</Txt>
                  <Txt size={12} color="t3">{[s.billTo.gstin ? `GSTIN ${s.billTo.gstin}` : null, s.billTo.address].filter(Boolean).join(' · ')}</Txt>
                </View>
              </View>
            ) : null}
            {s.deliverTo ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Icon name="pin" size={16} color={c.t3} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={12} color="t3">{t('Deliver to')}</Txt>
                  <Txt w={600}>{s.deliverTo.same ? t('Same as billing address') : s.deliverTo.name}</Txt>
                  {s.deliverTo.address && !s.deliverTo.same ? <Txt size={12} color="t3">{s.deliverTo.address}</Txt> : null}
                </View>
              </View>
            ) : null}
            <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10, gap: 6 }}>
              <Kv k="Broker (dalal)">{s.broker ?? t('Direct')}</Kv>
              {s.dueDate ? <Kv k="Payment due">{dmy(s.dueDate)}</Kv> : null}
              {s.firm ? <Kv k="Firm">{s.firm}</Kv> : null}
              {s.remark ? <Kv k="Your note">{s.remark}</Kv> : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 4 }}>
            <Txt size={15} w={600}>{t('Dispatches & bills')}</Txt>
            <Txt size={12} color="t3">{t('{a} of {b} parts', { a: s.dispatches.length, b: s.dispatches.length + (s.pending > 0.5 ? 1 : 0) })}</Txt>
          </View>

          {s.dispatches.map((d) => (
            <View key={d.billId} style={card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View><Txt w={600}>{t('Dispatch {n}', { n: d.no })}</Txt><Txt size={12} color="t3">{dmy(d.date)}{d.createdAt ? ` · ${hm(d.createdAt)}` : ''}</Txt></View>
                <T label={d.label} tone={d.tone} />
              </View>
              {d.label === 'In transit' && d.ewbValidTill ? <Txt size={13} w={500} color="ok">{t('E-way bill valid till {when}', { when: dmyAt(d.ewbValidTill) })}</Txt> : null}
              <Kv k="Sale bill">
                <Txt size={13}><Txt size={13} w={500} style={{ textDecorationLine: 'underline' }} onPress={() => openBill(d.billId)}>{d.billNo}</Txt> · <Txt size={13} num>{rupees(d.amount)}</Txt></Txt>
              </Kv>
              <Kv k="Quantity">{`${d.boxes ? `${t('{n} boxes', { n: d.boxes })} · ` : ''}${t('net {kg} kg', { kg: amt2(d.qty) })}`}</Kv>
              {d.ewbNo ? <Kv k="E-way bill">{d.ewbNo.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3')}</Kv> : null}
              {d.transporter ? <Kv k="Transporter">{d.transporter}</Kv> : null}
              {(d.lrNo || d.vehicleNo) ? <Kv k="LR · vehicle">{[d.lrNo, d.vehicleNo].filter(Boolean).join(' · ')}</Kv> : null}
              <View style={{ flexDirection: 'row', gap: 8, paddingTop: 2 }}>
                <SBtn icon="file" label="Bill" onPress={() => openBill(d.billId)} />
                {d.driverMobile ? <View style={{ marginLeft: 'auto' }}><SBtn dark icon="phone" label="Driver" onPress={() => void Linking.openURL(`tel:+91${d.driverMobile!.replace(/\D/g, '').slice(-10)}`)} /></View> : null}
              </View>
            </View>
          ))}

          {s.counter ? (
            <View style={[card, { borderColor: c.t1, backgroundColor: c.s1 }]}>
              <Txt w={600}>{t('New rate from sales')}</Txt>
              <Txt size={13} color="t2">{t('Sales can book this sauda at ₹ {rate}/kg', { rate: s.counter.rate.toFixed(2) })}{s.offerNote ? ` ${t('(you asked ₹ {rate})', { rate: s.offerNote.rate.toFixed(2) })}` : ''}. {t('Sauda value about {amount}.', { amount: rupees(s.counter.value) })}</Txt>
              {err ? <Notice tone="red" icon="alert" text={err} /> : null}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title={t('Decline')} disabled={!!busy} onPress={() => setAsk('decline')} style={{ flex: 1 }} />
                <Button primary title={t('Accept ₹ {rate}', { rate: s.counter.rate.toFixed(2) })} loading={busy === 'accept'} disabled={!!busy} onPress={() => void act('accept')} style={{ flex: 2 }} />
              </View>
            </View>
          ) : null}

          {s.pending > 0.5 && s.status !== 'CANCELLED' && s.status !== 'REJECTED' && (
            <View style={[card, { borderStyle: 'dashed', borderColor: c.bd2 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View><Txt w={600}>{t('Balance')} · {kgs(s.pending)} kg</Txt><Txt size={12} color="t3">{t(s.status === 'PENDING_APPROVAL' ? 'Waiting for approval' : 'Next dispatch to be planned')}</Txt></View>
                <T label="Pending" tone="gray" />
              </View>
              <Txt size={12} lh={17} color="t3">{t('Sale bill, e-way bill and transporter details will show here once this part is dispatched.')}</Txt>
            </View>
          )}
          {s.status === 'PENDING_APPROVAL' && !s.counter ? (
            <View style={{ alignItems: 'center', paddingTop: 4 }}>
              {err && !ask ? <Notice tone="red" icon="alert" text={err} /> : null}
              <Txt size={13} w={500} color="t3" style={{ textDecorationLine: 'underline' }} onPress={() => setAsk('cancel')} accessibilityRole="button">{t('Booked by mistake? Cancel this sauda')}</Txt>
            </View>
          ) : null}
        </>
      ) : null}
      <ConfirmSheet visible={!!ask} title={t(ask === 'decline' ? 'Decline the new rate?' : 'Cancel this sauda?')}
        text={t(ask === 'decline' ? 'The sauda is cancelled. You can book again at today’s rates any time.' : 'It is still waiting for approval, so it can be cancelled now.')}
        confirm={t(ask === 'decline' ? 'Decline' : 'Cancel sauda')} danger reason={ask === 'cancel'} reasonPlaceholder={t('Reason (optional)')} busy={!!busy} error={err}
        onConfirm={(r) => void act(ask === 'decline' ? 'decline' : 'cancel', r)} onClose={() => setAsk(null)} />
    </Page>
  );
}
