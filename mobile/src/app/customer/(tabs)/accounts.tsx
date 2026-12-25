/**
 * Customer app · Accounts: Outstanding and Bills of every firm of the number together (the party group, each bill
 * with its firm); Ledger and Dr / Cr notes firm by firm, with a firm switch.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ApiError, qs } from '@/lib/api';
import { amt2, dm, dmy, todayIso } from '@/lib/format';
import { openPdf } from '@/lib/pdf';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme, weight } from '@/theme';
import { AGING, type Firms } from '@/ui/cust';
import { Hdr, IB, Pills, Seg, Sel, T } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Sec = 'outstanding' | 'bills' | 'ledger' | 'notes';
type Entry = { id: number; date: string; debit: number; credit: number; voucherId: number | null; type: string; number: string; particulars: string; balance: number; balanceType: 'DR' | 'CR' };
type Ledger = { companyId: number; companyName: string; companies: { id: number; name: string }[]; account: { name: string; code: string | null }; from: string; to: string; opening: number; openingType: 'DR' | 'CR'; entries: Entry[];
  totalDebit: number; totalCredit: number; closing: number; closingType: 'DR' | 'CR' };
type Note = { id: number; kind: 'credit' | 'debit'; number: string; date: string; amount: number; reason: string; detail: string | null; against: string | null; fy: string | null };
type Notes = { credit: { total: number; count: number }; debit: { total: number; count: number }; rows: Note[] };

const inr0 = (n: number) => Math.round(n).toLocaleString('en-IN');
const TYPE: Record<string, [string, string]> = {
  SALE_BILL: ['Sales', '#3B82F6'], GENERAL_SALE: ['Sales', '#3B82F6'], RECEIPT: ['Receipt', '#22C55E'], CREDIT_NOTE: ['Credit note', '#F97316'], DEBIT_NOTE: ['Debit note', '#EF4444'],
  SALES_RETURN: ['Sales return', '#F97316'], RECEIPT_RETURN: ['Cheque return', '#EF4444'], JOURNAL: ['Journal', '#8F8F8F']
};
const typeOf = (t: string): [string, string] => TYPE[t] ?? [t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, ' '), '#8F8F8F'];
const VTYPES = [{ key: 'all', label: 'All vouchers' }, { key: 'SALE_BILL', label: 'Sales' }, { key: 'RECEIPT', label: 'Receipt' }, { key: 'CREDIT_NOTE', label: 'Credit note' }, { key: 'DEBIT_NOTE', label: 'Debit note' }];

/** period choices: this month (shown as its dates, as the design), last month, this FY, last FY */
function periods() {
  const td = todayIso();
  const [y, m] = td.split('-').map(Number);
  const first = `${td.slice(0, 8)}01`;
  const lmEnd = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  const lmStart = `${lmEnd.slice(0, 8)}01`;
  const fy = m >= 4 ? y : y - 1;
  const yy = (n: number) => String(n).slice(2);
  return [
    { key: 'month', label: `${dmy(first)} – ${dmy(td)}`, from: first, to: td },
    { key: 'last', label: t('Last month'), from: lmStart, to: lmEnd },
    { key: 'fy', label: t('This FY {fy}', { fy: `${yy(fy)}-${yy(fy + 1)}` }), from: `${fy}-04-01`, to: `${fy + 1}-03-31` },
    { key: 'lfy', label: t('Last FY {fy}', { fy: `${yy(fy - 1)}-${yy(fy)}` }), from: `${fy - 1}-04-01`, to: `${fy}-03-31` }
  ];
}

const DotLabel = ({ color, label, w = 500 }: { color: string; label: string; w?: 400 | 500 }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Txt size={13} w={w} color="t2">{t(label)}</Txt></View>
);

function LedgerView({ accountId, onError }: { accountId: number; onError: (m: string) => void }) {
  const { c, dark } = useTheme();
  const ps = periods();
  // this financial year: a month alone often shows only the balance brought forward
  const [p, setP] = useState('fy');
  const [vt, setVt] = useState('all');
  // the companies of the group this firm deals with (the server opens the one with its latest entry)
  const [co, setCo] = useState<number | null>(null);
  const per = ps.find((x) => x.key === p)!;
  const { data, error, loading } = useApi<Ledger>(`/portal/ledger${qs({ accountId, companyId: co, from: per.from, to: per.to })}`);
  const cos = data?.companies ?? [];
  const cr = dark ? '#4ADE80' : '#15803D';
  const rows = (data?.entries ?? []).filter((e) => vt === 'all' || e.type === vt || (vt === 'SALE_BILL' && e.type === 'GENERAL_SALE')).slice().reverse();
  // no figures until the ledger is in (zeros would read as a nil balance)
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} />;
  return (
    <>
      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        <View>
          <Txt size={13} color="t3">{t('Closing balance')} · {dmy(data?.to && data.to < todayIso() ? data.to : todayIso())}</Txt>
          {cos.length > 1 && data ? <Txt size={12} color="t3" numberOfLines={1}>{data.companyName}</Txt> : null}
          <Txt size={24} lh={30} w={600} num>₹ {amt2(data?.closing ?? 0)} <Txt size={14} w={500} color="t3">{t(data?.closingType === 'CR' ? 'Cr' : 'Dr')}</Txt></Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
          {[[t('Opening'), data?.opening], [t('Debit'), data?.totalDebit], [t('Credit'), data?.totalCredit]].map(([k, v]) => (
            <View key={k as string} style={{ flex: 1 }}><Txt size={12} color="t3">{k}</Txt><Txt size={13} w={500} num>{amt2(v as number)}</Txt></View>
          ))}
        </View>
      </View>
      {cos.length > 1 && data ? (
        <Sel title="Company" items={cos.map((x) => ({ key: x.id, label: x.name }))} value={data.companyId} onChange={(k) => setCo(k)} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Sel title="Period" items={ps} value={p} onChange={setP} style={{ flex: 1.4 }} />
        <Sel title="Voucher type" items={VTYPES} value={vt} onChange={setVt} style={{ flex: 1 }} />
      </View>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} /> : (
        <View>
          {rows.map((e) => {
            const [label, col] = typeOf(e.type);
            const dr = e.debit > 0;
            const open = e.type === 'SALE_BILL' && e.voucherId ? () => router.push(`/customer/invoice/${e.voucherId}`)
              : (e.type === 'CREDIT_NOTE' || e.type === 'DEBIT_NOTE') && e.voucherId ? () => openPdf(`/portal/bills/${e.voucherId}/pdf${qs({ accountId })}`, `${e.number}.pdf`).catch((x) => onError(x instanceof ApiError ? x.message : t('Could not open the note.'))) : undefined;
            return (
              <Pressable key={e.id} disabled={!open} onPress={open} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.bd }}>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><DotLabel color={col} label={label} /><Txt size={12} color="t3">{e.number}</Txt></View>
                  <Txt size={13} color="t2" numberOfLines={1}>{e.particulars.replace(/\b(\d+) boxes\b/g, (_, n: string) => t('{n} boxes', { n }))}</Txt>
                  <Txt size={12} color="t3">{dmy(e.date)}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Txt w={600} num style={{ color: dr ? c.t1 : cr }}>{dr ? '+ ' : '− '}{amt2(dr ? e.debit : e.credit)}</Txt>
                  <Txt size={12} color="t3" num>{t('Bal')} {amt2(e.balance)} {t(e.balanceType === 'CR' ? 'Cr' : 'Dr')}</Txt>
                </View>
              </Pressable>
            );
          })}
          {vt === 'all' && data && (
            <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.bd }}>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><DotLabel color="#8F8F8F" label="Opening" /><Txt size={12} color="t3">—</Txt></View>
                <Txt size={13} color="t2">{t('Balance brought forward')}</Txt>
                <Txt size={12} color="t3">{dmy(data.from)}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}><Txt w={600}> </Txt><Txt size={12} color="t3" num>{t('Bal')} {amt2(data.opening)} {t(data.openingType === 'CR' ? 'Cr' : 'Dr')}</Txt></View>
            </View>
          )}
          {!rows.length && vt !== 'all' ? <Empty icon="file" title={t('No entries of this type')} text={t('Try another period or voucher type.')} /> : null}
        </View>
      )}
    </>
  );
}

function NotesView({ accountId, onError }: { accountId: number; onError: (m: string) => void }) {
  const { c, dark } = useTheme();
  const [f, setF] = useState<'all' | 'credit' | 'debit'>('all');
  const { data, error, loading } = useApi<Notes>(`/portal/notes${qs({ accountId })}`);
  const cr = dark ? '#4ADE80' : '#15803D', hot = dark ? '#F87171' : '#B91C1C';
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} />;
  const fy = data?.rows[0]?.fy;
  const rows = (data?.rows ?? []).filter((n) => f === 'all' || n.kind === f);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['credit', 'debit'] as const).map((k) => (
          <View key={k} style={{ flex: 1, borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
            <DotLabel color={k === 'credit' ? '#F97316' : '#EF4444'} label={k === 'credit' ? 'Credit notes' : 'Debit notes'} w={400} />
            <Txt size={20} lh={28} w={600} num style={{ color: k === 'credit' ? cr : hot }}>₹ {inr0(data?.[k].total ?? 0)}</Txt>
            <Txt size={12} color="t3">{t(data?.[k].count === 1 ? '{n} note' : '{n} notes', { n: data?.[k].count ?? 0 })}{fy ? ` · ${t('FY {fy}', { fy })}` : ''}</Txt>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
        {([['all', 'All'], ['credit', 'Credit'], ['debit', 'Debit']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setF(k)} accessibilityState={{ selected: f === k }} style={{ height: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', backgroundColor: f === k ? c.s3 : c.s1 }}>
            <Txt size={13} w={f === k ? 500 : 400} color={f === k ? 't1' : 't3'}>{t(l)}</Txt>
          </Pressable>
        ))}
      </View>
      {!rows.length ? <Empty icon="file" title={t('No notes')} text={t('Credit and debit notes from the office show here.')} /> : rows.map((n) => (
        <View key={n.id} style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><DotLabel color={n.kind === 'credit' ? '#F97316' : '#EF4444'} label={n.kind === 'credit' ? 'Credit note' : 'Debit note'} /><Txt size={12} color="t3">{n.number}</Txt></View>
              <Txt w={500} style={{ marginTop: 4 }}>{n.reason}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt w={600} num style={{ color: n.kind === 'credit' ? cr : hot }}>{n.kind === 'credit' ? '− ₹ ' : '+ ₹ '}{amt2(n.amount)}</Txt>
              <Txt size={12} color="t3">{dmy(n.date)}</Txt>
            </View>
          </View>
          {(n.detail || n.against) ? (
            <View style={{ backgroundColor: c.s1, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 }}>
              <Txt size={12} lh={17} color="t2">{n.detail ?? ''}{n.detail && n.against ? ' · ' : ''}{n.against ? <>{t('against')} <Txt size={12} lh={17} w={500}>{n.against}</Txt></> : null}</Txt>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T tone="green" label={t('Adjusted in ledger')} />
            <Pressable hitSlop={8} onPress={() => openPdf(`/portal/bills/${n.id}/pdf${qs({ accountId })}`, `${n.number}.pdf`).catch((x) => onError(x instanceof ApiError ? x.message : 'Could not open the note.'))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Txt size={13} w={500}>PDF</Txt><Icon name="download" size={14} color={c.t1} />
            </Pressable>
          </View>
        </View>
      ))}
    </>
  );
}

type GBill = { id: number; firmId: number; firm: string; number: string; date: string; amount: number; qty: number; pending: number; paid: boolean; dueDate: string | null; overdueDays: number; transporter: string | null; lrNo: string | null };
type GBills = { rows: GBill[]; total: number; counts: { all: number; pending: number; paid: number }; pendingAmount: number };
type BSt = 'all' | 'pending' | 'paid';

/** every bill of every firm of the number, newest first: paid and pending, a firm or a bill number to narrow */
function BillsView({ firms }: { firms: { id: number; name: string }[] }) {
  const { c, dark } = useTheme();
  const [st, setSt] = useState<BSt>('all');
  const [firm, setFirm] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [pages, setPages] = useState(1);
  const many = firms.length > 1;
  const { data, error, loading } = useApi<GBills>(`/portal/group/bills${qs({ status: st, firm: firm ?? undefined, q: q.trim() || undefined, limit: String(50 * pages) })}`);
  const hot = dark ? '#F87171' : '#B91C1C';
  const ok = dark ? '#4ADE80' : '#15803D';
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.s2 }}>
        <Icon name="search" size={18} color={c.t3} />
        <TextInput value={q} onChangeText={(v) => { setQ(v); setPages(1); }} placeholder={t('Bill number')} placeholderTextColor={c.t3} accessibilityLabel={t('Search bills')}
          style={{ flex: 1, minWidth: 0, fontSize: 15, color: c.t1, fontFamily: weight(400), height: 42, outlineStyle: 'none' } as object} />
      </View>
      {many ? <Pills value={String(firm ?? 0)} onChange={(k) => { setFirm(Number(k) || null); setPages(1); }}
        items={[{ key: '0', label: t('All firms'), n: firms.length }, ...firms.map((a) => ({ key: String(a.id), label: a.name }))]} /> : null}
      <Seg<BSt> fill value={st} onChange={(k) => { setSt(k); setPages(1); }} items={[
        { key: 'all', label: t('All'), count: data?.counts.all ?? '–' },
        { key: 'pending', label: t('Unpaid'), count: data?.counts.pending ?? '–' },
        { key: 'paid', label: t('Paid'), count: data?.counts.paid ?? '–' }
      ]} />
      {data && data.pendingAmount > 0.5 && st !== 'paid' ? <Txt size={12} color="t3">{t(data.counts.pending === 1 ? 'Still to pay on 1 bill: ₹ {amount}' : 'Still to pay on {n} bills: ₹ {amount}', { n: data.counts.pending, amount: inr0(data.pendingAmount) })}</Txt> : null}
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} /> : !data?.rows.length ? (
        <Empty icon="file" title={t(q.trim() ? 'Nothing matches' : 'No bills here')} />
      ) : (
        <>
          {data.rows.map((b) => {
            const over = !b.paid && b.overdueDays > 0;
            return (
              <Pressable key={b.id} onPress={() => router.push({ pathname: '/customer/invoice/[id]', params: { id: String(b.id), acc: String(b.firmId) } })} accessibilityRole="button"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.bd, backgroundColor: pressed ? c.s1 : c.bg })}>
                <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Icon name="file" size={17} color={c.t2} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={600} numberOfLines={1}>{b.number}</Txt>
                  <Txt size={12} color="t3" numberOfLines={1}>{[dmy(b.date), `${Math.round(b.qty).toLocaleString('en-IN')} kg`, many && !firm ? b.firm : null].filter(Boolean).join(' · ')}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 0, maxWidth: '48%' }}>
                  <Txt w={600} num>₹ {inr0(b.amount)}</Txt>
                  {b.paid ? <Txt size={11} w={600} style={{ color: ok }}>{t('Paid')}</Txt>
                    : <><Txt size={11} w={600} style={{ color: over ? hot : c.t2 }}>{t('₹ {amount} due', { amount: inr0(b.pending) })}</Txt>{over ? <Txt size={11} style={{ color: hot }}>{t(b.overdueDays === 1 ? '{n} day late' : '{n} days late', { n: b.overdueDays })}</Txt> : null}</>}
                </View>
              </Pressable>
            );
          })}
          {data.rows.length < data.total ? <Button title={t('Show more bills')} loading={loading} onPress={() => setPages(pages + 1)} /> : null}
        </>
      )}
    </>
  );
}

/** the firm the ledger / notes are of: a firm switch when the number has several */
function FirmPick({ firms, value, onChange }: { firms: { id: number; name: string }[]; value: number; onChange: (id: number) => void }) {
  if (firms.length < 2) return null;
  // the chosen firm first, so it is in view
  const list = [...firms].sort((a, b) => Number(b.id === value) - Number(a.id === value));
  return <Pills value={String(value)} onChange={(k) => onChange(Number(k))} items={list.map((a) => ({ key: String(a.id), label: a.name }))} />;
}

/** Outstanding of every firm on this number (a party group): together, then firm by firm with its bills */
function AllFirms() {
  const { c, dark } = useTheme();
  const { data, error, loading } = useApi<Firms>('/portal/firms');
  const hot = dark ? '#F87171' : '#B91C1C';
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView error={error} />;
  if (!data) return null;
  const sum = data.aging.reduce((s, x) => s + x, 0) || 1;
  const owing = data.firms.filter((f) => Math.abs(f.net) > 0.5 || f.bills.length);
  return (
    <>
      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Txt size={13} color="t3">{data.firms.length > 1 ? t('All {n} firms · total outstanding', { n: data.firms.length }) : t('Total outstanding')}</Txt>
            <Txt size={24} lh={30} w={600} num>₹ {inr0(Math.abs(data.net))}{data.net < -0.5 ? <Txt size={14} w={500} color="t3"> {t('Cr')}</Txt> : null}</Txt>
          </View>
          {data.overdue > 0.5 ? <T tone="red" label={t('{amount} overdue', { amount: `₹ ${inr0(data.overdue)}` })} /> : <T tone="green" label={t('Nothing overdue')} />}
        </View>
        <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2, backgroundColor: data.aging.some((x) => x > 0) ? undefined : c.s3 }}>
          {data.aging.map((v, i) => (v > 0 ? <View key={i} style={{ width: `${(v / sum) * 100}%`, backgroundColor: AGING[i].color }} /> : null))}
        </View>
        <View style={{ gap: 6 }}>
          {AGING.map((a, i) => (
            <View key={a.label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.color }} /><Txt size={13} color="t2">{a.label}</Txt></View>
              <Txt size={13} num color={data.aging[i] ? 't1' : 't3'}>₹ {inr0(data.aging[i])}</Txt>
            </View>
          ))}
        </View>
      </View>
      {owing.map((f) => (
        <View key={f.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <Txt size={15} w={600} numberOfLines={1} style={{ flex: 1 }}>{f.name}</Txt>
            <Txt size={13} w={600} num>₹ {inr0(Math.abs(f.net))}{f.net < -0.5 ? ' Cr' : ''}</Txt>
          </View>
          {f.bills.map((b) => {
            const over = b.overdueDays > 0;
            return (
              <Pressable key={b.id} onPress={() => router.push({ pathname: '/customer/invoice/[id]', params: { id: String(b.id), acc: String(f.id) } })} accessibilityRole="button"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.bd, backgroundColor: pressed ? c.s1 : c.bg })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Txt w={500}>{b.number}</Txt><Txt size={12} color="t3">{dmy(b.date)}</Txt></View>
                  {b.dueDate ? <Txt size={12} style={{ color: over ? hot : c.t3 }}>{t('Due {date}', { date: dm(b.dueDate) })}</Txt> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Txt w={600} num>₹ {inr0(b.pending)}</Txt>
                  <T tone={over ? 'red' : 'gray'} label={over ? t(b.overdueDays === 1 ? '{n} day late' : '{n} days late', { n: b.overdueDays }) : t(b.ageDays === 1 ? '{n} day' : '{n} days', { n: b.ageDays })} />
                </View>
              </Pressable>
            );
          })}
          {Math.abs(f.onAccount) > 0.5 ? <Txt size={12} color="t3">{f.onAccount > 0 ? t('Opening balance ₹ {amount} Dr (not against a bill)', { amount: inr0(f.onAccount) }) : t('Advance ₹ {amount} Cr', { amount: inr0(-f.onAccount) })}</Txt> : null}
        </View>
      ))}
      {!owing.length ? <Empty icon="check" title={t('No unpaid bills')} text={t('None of your firms owes anything.')} /> : null}
    </>
  );
}

export default function Accounts() {
  const { account, customer } = useSession();
  const p = useLocalSearchParams<{ tab?: Sec | 'outstanding' }>();
  const [sec, setSec] = useState<Sec>((p.tab as Sec) ?? 'outstanding');
  // opened again from Home with another section: follow it
  const [seen, setSeen] = useState(`${p.tab}`);
  if (`${p.tab}` !== seen) { setSeen(`${p.tab}`); if (p.tab) setSec(p.tab as Sec); }
  const firms = (customer?.accounts ?? []).map((a) => ({ id: a.id, name: a.name }));
  const many = firms.length > 1;
  // the ledger and notes are firm by firm: the firm open in the app, unless switched here
  const [firm, setFirm] = useState<number | null>(null);
  const id = firm ?? account?.id ?? 0;
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: led } = useApi<Ledger>(id && sec === 'ledger' ? `/portal/ledger${qs({ accountId: id, from: periods()[2].from, to: periods()[2].to })}` : null);
  const firmName = firms.find((f) => f.id === id)?.name ?? account?.name ?? '';
  const sub = sec === 'outstanding' || sec === 'bills'
    ? (many ? t('All {n} firms', { n: firms.length }) + (account?.groupName ? ` · ${account.groupName}` : '') : account?.name ?? '')
    : [firmName, led?.account.code].filter(Boolean).join(' · ');

  const download = async () => {
    setBusy(true); setMsg(null);
    const fy = periods()[2];
    try {
      if (sec === 'outstanding') await openPdf('/portal/firms/statement/pdf', 'Outstanding all firms.pdf');
      else if (sec === 'ledger') await openPdf(`/portal/statement/pdf${qs({ accountId: id, from: fy.from, to: fy.to })}`, `Statement ${fy.label}.pdf`);
    } catch (e) { setMsg(e instanceof ApiError ? e.message : t('Could not download the statement.')); } finally { setBusy(false); }
  };

  return (
    <Page
      header={
        <Hdr column>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt size={22} lh={28} w={600} accessibilityRole="header">{t('Accounts')}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{sub}</Txt>
            </View>
            {(sec === 'ledger' || sec === 'outstanding') && <IB icon="download" label={t(busy ? 'Downloading statement' : 'Download statement')} dim onPress={busy ? undefined : () => void download()} />}
          </View>
          <Seg<Sec> fill fs={13} value={sec} onChange={(k) => { setSec(k); setMsg(null); }} items={[
            { key: 'outstanding', label: t('Outstanding') }, { key: 'bills', label: t('Bills') }, { key: 'ledger', label: t('Ledger') }, { key: 'notes', label: t('Dr / Cr') }]} />
        </Hdr>
      }
      style={{ paddingTop: 14 }} gap={12}>
      {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
      {(sec === 'ledger' || sec === 'notes') ? <FirmPick firms={firms} value={id} onChange={setFirm} /> : null}
      {!account ? null : sec === 'outstanding' ? <AllFirms /> : sec === 'bills' ? <BillsView firms={firms} />
        : sec === 'ledger' ? <LedgerView key={id} accountId={id} onError={setMsg} /> : <NotesView key={id} accountId={id} onError={setMsg} />}
    </Page>
  );
}
