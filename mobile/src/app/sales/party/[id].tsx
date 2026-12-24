/** Sales app · Customer 360 (design: Customer — Overview / Saudas / Ledger / Bills, Send statement / Payment reminder; follow-ups and visits) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { amt2, dm, dmy, lakhs, mobile } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useSide } from '@/ui/frame';
import { useTheme } from '@/theme';
import { AGING } from '@/ui/cust';
import { IB, T, type TagTone } from '@/ui/d';
import { Button, Txt } from '@/ui/kit';
import { FollowSheet, type Channel, type FollowUp } from '@/ui/followUp';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t, tp } from '@/lib/i18n';

type Tab = 'ov' | 'sa' | 'le' | 'bi';
type C360 = {
  group: { id: number; name: string; firms: number; balance: number; overdue: number } | null;
  id: number; name: string; code: string | null; place: string | null; mobile: string | null; contactPerson: string | null;
  balance: number; overdue: number; aging: number[]; creditLimit: number; creditDays: number; limitLeft: number | null;
  lastPayment: { date: string; amount: number } | null; paysInDays: number | null;
  year: { label: string | null; saudas: number; liftedKg: number; billed: number }; buysMost: string | null; lastSauda: { id: number; number: string; date: string } | null;
  details: { gstin: string | null; broker: string | null; looms: string | null; gaam: string | null; samaj: string | null; kyc: { status: string; files: number } | null };
};
type Sauda = { id: number; number: string; date: string; label: string; tone: TagTone; yarn: string; qtyLine: string; amount: number; canReview: boolean };
type Ledger = { closing: number; closingType: string; monthDebit: number; monthCredit: number;
  entries: { id: number; date: string; type: string; number: string; debit: number; credit: number; balance: number; balanceType: string; particulars: string }[] };
type Bills = { total: number; bills: { id: number; number: string; date: string; dueDate: string | null; amount: number; pending: number; ageDays: number; overdueDays: number }[] };

const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;
const ten = (m: string) => m.replace(/\D/g, '').slice(-10);
const TYPE: Record<string, [string, string]> = { SALE_BILL: ['Sales', '#3B82F6'], GENERAL_SALE: ['Sales', '#3B82F6'], RECEIPT: ['Receipt', '#22C55E'], CREDIT_NOTE: ['Credit note', '#F97316'], DEBIT_NOTE: ['Debit note', '#EF4444'], SALES_RETURN: ['Sales return', '#F97316'] };

const Card = ({ children, gap = 10 }: { children: ReactNode; gap?: number }) => {
  const { c } = useTheme();
  return <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap }}>{children}</View>;
};
const Kv = ({ k, v, tone }: { k: string; v: string; tone?: 'ok' | 'hot' }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><Txt size={13} color="t3">{t(k)}</Txt><Txt size={13} num color={tone ?? 't1'} style={{ flexShrink: 1, textAlign: 'right' }}>{v}</Txt></View>
);
const Stat = ({ k, v, tone, w = '48%' }: { k: string; v: string; tone?: 'ok' | 'hot'; w?: `${number}%` }) => (
  <View style={{ width: w }}><Txt size={12} color="t3">{k}</Txt><Txt w={600} num color={tone ?? 't1'}>{v}</Txt></View>
);
const DotL = ({ color, label }: { color: string; label: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Txt size={13} color="t2" num>{label}</Txt></View>
);

type Follows = { open: FollowUp | null; history: FollowUp[] };
type Visit = { id: number; at: string; purpose: string; note: string; by: string | null };
const HOW: Record<string, string> = { CALL: 'Call', WHATSAPP: 'WhatsApp', VISIT: 'Visit' };

/** the party's follow-ups (Payment Followup) and visits: the open promise, the last few, and Log call / Log visit */
function FollowCard({ p, onDone }: { p: C360; onDone: (t: string) => void }) {
  const { c, dark } = useTheme();
  const f = useApi<Follows>(`/sales-app/customers/${p.id}/followups`);
  const v = useApi<{ rows: Visit[] }>(`/sales-app/visits?partyId=${p.id}`);
  const [log, setLog] = useState<Channel | null>(null);
  const ok = dark ? '#4ADE80' : '#15803D', hot = dark ? '#F87171' : '#B91C1C';
  const open = f.data?.open;
  const past = (f.data?.history ?? []).filter((x) => x.id !== open?.id).slice(0, 3);
  const lastVisit = v.data?.rows[0];
  return (
    <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 14, gap: 10 }}>
      <Txt w={600}>{t('Follow-ups')}</Txt>
      {f.loading && !f.data ? <Txt size={13} color="t3">{t('Loading…')}</Txt> : open ? (
        <View style={{ gap: 2 }}>
          <Txt size={13} w={600} style={{ color: open.kept ? ok : open.lateDays ? hot : c.t1 }}>
            {open.amount ? t('{amount} promised for {date}', { amount: inr(open.amount), date: dm(open.nextDate) }) : t('Next follow-up on {date}', { date: dm(open.nextDate) })}
            {open.kept ? ` · paid ${inr(open.paidSince)}` : open.lateDays ? ` · ${open.lateDays} ${open.lateDays === 1 ? 'day' : 'days'} late` : open.paidSince > 0.5 ? ` · ${inr(open.paidSince)} paid so far` : ''}
          </Txt>
          <Txt size={12} color="t3" numberOfLines={2}>{open.note}{open.by ? ` · ${open.by}` : ''} · {dm(open.date)}</Txt>
        </View>
      ) : <Txt size={13} color="t3">{t('No follow-up open')}</Txt>}
      {past.map((x) => (
        <Txt key={x.id} size={12} color="t3" numberOfLines={1}>{dm(x.date)} · {x.channel ? t(HOW[x.channel]) + ' · ' : ''}{x.note}</Txt>
      ))}
      {lastVisit ? <Txt size={12} color="t3" numberOfLines={1}>{t('Last visit {date}', { date: dm(lastVisit.at.slice(0, 10)) })}{lastVisit.by ? ` · ${lastVisit.by}` : ''} · {lastVisit.note || t(lastVisit.purpose === 'ORDER' ? 'Order' : lastVisit.purpose === 'PAYMENT' ? 'Payment' : 'Other')}</Txt> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title={t('Log call')} onPress={() => setLog('CALL')} style={{ flex: 1, height: 38 }} />
        <Button title={t('Log visit')} onPress={() => setLog('VISIT')} style={{ flex: 1, height: 38 }} />
      </View>
      {log ? <FollowSheet visible party={{ id: p.id, name: p.name }} channel={log} onClose={() => setLog(null)} onSaved={(t) => { onDone(t); f.reload(); v.reload(); }} /> : null}
    </View>
  );
}

function Overview({ p }: { p: C360 }) {
  const { c } = useTheme();
  const sum = p.aging.reduce((s, x) => s + x, 0) || 1;
  const kyc = p.details.kyc;
  return (
    <>
      {p.group && p.group.firms > 1 ? (
        <Pressable onPress={() => router.push(`/sales/group/${p.group!.id}`)} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.s1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={12} color="t3">{t('Part of party group')}</Txt>
            <Txt w={600} numberOfLines={1}>{p.group.name} · {t('{n} firms', { n: p.group.firms })}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Txt w={600} num>{inr(p.group.balance)}</Txt>
            {p.group.overdue > 0.5 ? <Txt size={12} color="hot" num>{t('{amount} overdue', { amount: inr(p.group.overdue) })}</Txt> : <Txt size={12} color="t3">{t('all firms')}</Txt>}
          </View>
        </Pressable>
      ) : null}
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View><Txt size={13} color="t3">{t('Outstanding')}</Txt><Txt size={24} lh={30} w={600} num>{inr(Math.abs(p.balance))} <Txt size={14} w={500} color="t3">{p.balance < 0 ? 'Cr' : 'Dr'}</Txt></Txt></View>
          {p.overdue > 0.5 ? <T tone="red" label={`${inr(p.overdue)} overdue`} /> : <T tone="green" label={t('Nothing overdue')} />}
        </View>
        {p.aging.some((x) => x > 0) ? (
          <>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 }}>
              {p.aging.map((v, i) => (v > 0 ? <View key={i} style={{ width: `${(v / sum) * 100}%`, backgroundColor: AGING[i].color }} /> : null))}
            </View>
            <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
              {p.aging.map((v, i) => (v > 0 ? <DotL key={i} color={AGING[i].color} label={`${AGING[i].label.replace(' days', '')} ${inr(v)}`} /> : null))}
            </View>
          </>
        ) : null}
        <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10, flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, justifyContent: 'space-between' }}>
          <Stat k="Credit limit" v={p.creditLimit ? `${inr(p.creditLimit)}${p.creditDays ? ` · ${p.creditDays} days` : ''}` : '—'} />
          <Stat k="Limit left" v={p.limitLeft === null ? '—' : p.limitLeft < 0 ? `− ${inr(-p.limitLeft)}` : inr(p.limitLeft)} tone={p.limitLeft === null ? undefined : p.limitLeft < 0 ? 'hot' : 'ok'} />
          <Stat k="Last payment" v={p.lastPayment ? `${inr(p.lastPayment.amount)} · ${dm(p.lastPayment.date)}` : '—'} />
          <Stat k="Pays in" v={p.paysInDays !== null ? `${p.paysInDays} days avg` : '—'} />
        </View>
      </Card>
      <Card>
        <Txt w={600}>{t('This year')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat w="31%" k="Saudas" v={String(p.year.saudas)} />
          <Stat w="34%" k="Lifted" v={`${Math.round(p.year.liftedKg).toLocaleString('en-IN')} kg`} />
          <Stat w="31%" k="Billed" v={lakhs(p.year.billed).replace(/\.(\d)\d L$/, '.$1 L')} />
        </View>
        <Kv k="Buys most" v={p.buysMost ?? '—'} />
        <Kv k="Last sauda" v={p.lastSauda ? `${p.lastSauda.number} · ${dmy(p.lastSauda.date)}` : '—'} />
      </Card>
      <Card>
        <Txt w={600}>{t('Party details')}</Txt>
        <Kv k="Contact" v={[p.contactPerson, p.mobile ? mobile(p.mobile) : null].filter(Boolean).join(' · ') || '—'} />
        <Kv k="GSTIN" v={p.details.gstin ?? '—'} />
        {p.details.looms ? <Kv k="Looms" v={p.details.looms} /> : null}
        {(p.details.gaam || p.details.samaj) ? <Kv k="Gaam · samaj" v={[p.details.gaam, p.details.samaj].filter(Boolean).join(' · ')} /> : null}
        <Kv k="Broker" v={p.details.broker ?? '—'} />
        <Kv k="KYC" v={kyc ? `${t(kyc.status === 'PENDING' ? 'Under review' : kyc.status === 'REJECTED' ? 'Needs changes' : 'Verified')}${kyc.files ? ` · ${t(kyc.files === 1 ? '{n} document' : '{n} documents', { n: kyc.files })}` : ''}` : p.details.gstin ? t('On file') : '—'}
          tone={kyc && kyc.status !== 'PENDING' && kyc.status !== 'REJECTED' ? 'ok' : undefined} />
      </Card>
    </>
  );
}

function Saudas({ id }: { id: number }) {
  const { data, error, loading, reload } = useApi<Sauda[]>(`/sales-app/customers/${id}/saudas`);
  const { c } = useTheme();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} onRetry={reload} />;
  if (!data?.length) return <Empty icon="stock" title={t('No saudas yet')} />;
  return (
    <>
      {data.map((s) => (
        <Pressable key={s.id} disabled={!s.canReview} onPress={() => router.push(`/sales/review/${s.id}`)}
          style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt w={600}>{s.number} <Txt size={12} color="t3">· {dm(s.date)}</Txt></Txt>
            <T label={s.label} tone={s.tone} />
          </View>
          <Txt>{s.yarn}</Txt>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={13} color="t3">{tp(s.qtyLine)}</Txt><Txt size={13} w={600} num>{inr(s.amount)}</Txt></View>
        </Pressable>
      ))}
    </>
  );
}

function LedgerTab({ id }: { id: number }) {
  const { c, dark } = useTheme();
  const { data, error, loading, reload } = useApi<Ledger>(`/sales-app/customers/${id}/ledger`);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} onRetry={reload} />;
  if (!data) return null;
  const cr = dark ? '#4ADE80' : '#15803D';
  return (
    <>
      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={13} color="t3">{t('Closing balance')}</Txt><Txt size={13} w={600} num>₹ {amt2(data.closing)} {data.closingType === 'CR' ? 'Cr' : 'Dr'}</Txt></View>
        <Kv k="Debit · credit this month" v={`${amt2(data.monthDebit)} · ${amt2(data.monthCredit)}`} />
      </View>
      <View>
        {data.entries.map((e) => {
          const [label, col] = TYPE[e.type] ?? [e.type.charAt(0) + e.type.slice(1).toLowerCase().replace(/_/g, ' '), '#8F8F8F'];
          const dr = e.debit > 0;
          return (
            <View key={e.id} style={{ flexDirection: 'row', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: c.bd }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><DotL color={col} label={label} /><Txt size={12} color="t3">{e.number}</Txt></View>
                <Txt size={12} color="t3" numberOfLines={1}>{dm(e.date)} · {e.particulars}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt w={600} num style={{ color: dr ? c.t1 : cr }}>{dr ? '+ ' : '− '}{amt2(dr ? e.debit : e.credit)}</Txt>
                <Txt size={12} color="t3" num>{t('Bal')} {amt2(e.balance)} {t(e.balanceType === 'CR' ? 'Cr' : 'Dr')}</Txt>
              </View>
            </View>
          );
        })}
        {!data.entries.length ? <Empty icon="book" title={t('No entries this year')} /> : null}
      </View>
    </>
  );
}

function BillsTab({ id }: { id: number }) {
  const { c, dark } = useTheme();
  const { data, error, loading, reload } = useApi<Bills>(`/sales-app/customers/${id}/bills`);
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} onRetry={reload} />;
  if (!data?.bills.length) return <Empty icon="check" title={t('No pending bills')} />;
  const hot = dark ? '#F87171' : '#B91C1C';
  return (
    <View>
      {data.bills.map((b) => {
        const over = b.overdueDays > 0;
        const due = b.dueDate ? `${t('Due {date}', { date: dm(b.dueDate) })}${b.pending < b.amount - 0.5 ? ` · ${t(over ? 'balance' : 'part paid')}` : ''}` : b.pending < b.amount - 0.5 ? t('Part paid') : '';
        return (
          <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: c.bd }}>
            <View style={{ flex: 1 }}>
              <Txt w={500}>{b.number} <Txt size={12} color="t3">· {dm(b.date)}</Txt></Txt>
              {due ? <Txt size={12} style={{ color: over ? hot : c.t3 }}>{due}</Txt> : null}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Txt w={600} num>{inr(b.pending)}</Txt>
              <T tone={over ? 'red' : 'gray'} label={`${b.ageDays} ${b.ageDays === 1 ? 'day' : 'days'}`} />
            </View>
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 }}><Txt w={600}>{t('Total pending')}</Txt><Txt w={600} num>{inr(data.total)}</Txt></View>
    </View>
  );
}

export default function Customer() {
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const pid = Number(id);
  const { data: p, error, loading, refreshing, reload } = useApi<C360>(`/sales-app/customers/${pid}`);
  const [tab, setTab] = useState<Tab>('ov');
  const [busy, setBusy] = useState<'statement' | 'reminder' | null>(null);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const send = async (kind: 'statement' | 'reminder') => {
    setBusy(kind); setMsg(null);
    try {
      const r = await post<{ to: string[] }>(`/sales-app/customers/${pid}/remind`, { kind });
      setMsg({ tone: 'green', text: t(kind === 'statement' ? 'Statement queued on WhatsApp to {to}' : 'Payment reminder queued on WhatsApp to {to}', { to: r.to.join(', ') }) });
    } catch (e) { setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : t('Could not send. Please try again.') }); } finally { setBusy(null); }
  };
  return (
    <Page
      header={
        <View style={{ backgroundColor: c.bg }}>
          <View style={{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: side, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IB icon="left" label={t('Back')} dim onPress={() => (router.canGoBack() ? router.back() : router.replace('/sales/customers'))} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt size={17} w={600} numberOfLines={1}>{p?.name ?? ''}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{[p?.code, p?.place].filter(Boolean).join(' · ')}</Txt>
            </View>
            {p?.mobile ? (
              <>
                <IB icon="whatsapp" label={`WhatsApp ${p.contactPerson ?? p.name}`} onPress={() => void Linking.openURL(`https://wa.me/91${ten(p.mobile!)}`)} />
                <IB icon="phone" label={`Call ${p.contactPerson ?? p.name}`} dark onPress={() => void Linking.openURL(`tel:+91${ten(p.mobile!)}`)} />
              </>
            ) : null}
          </View>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.bd, paddingHorizontal: 8 }}>
            {([['ov', 'Overview'], ['sa', 'Saudas'], ['le', 'Ledger'], ['bi', 'Bills']] as const).map(([k, l]) => {
              const on = k === tab;
              return (
                <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(k)}
                  style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? c.t1 : 'transparent', marginBottom: -1 }}>
                  <Txt w={on ? 600 : 400} color={on ? 't1' : 't3'}>{t(l)}</Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      }
      footer={
        <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: Math.max(28, ins.bottom + 12), borderTopWidth: 1, borderTopColor: c.bd, gap: 10, backgroundColor: c.bg }}>
          {msg ? <Notice tone={msg.tone} icon={msg.tone === 'red' ? 'alert' : 'check'} text={msg.text} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={t('Send statement')} loading={busy === 'statement'} disabled={!!busy} onPress={() => void send('statement')} style={{ flex: 1, height: 44 }} />
            <Button primary title={t('Payment reminder')} loading={busy === 'reminder'} disabled={!!busy} onPress={() => void send('reminder')} style={{ flex: 1, height: 44 }} />
          </View>
        </View>
      }
      style={{ paddingTop: 14 }} gap={12} refreshing={refreshing} onRefresh={reload}>
      {loading && !p ? <Loading /> : error && !p ? <ErrorView error={error} onRetry={reload} /> : p ? (
        tab === 'ov' ? <><Overview p={p} /><FollowCard p={p} onDone={(m) => setMsg({ tone: 'green', text: m })} /></> : tab === 'sa' ? <Saudas id={pid} /> : tab === 'le' ? <LedgerTab id={pid} /> : <BillsTab id={pid} />
      ) : null}
    </Page>
  );
}
