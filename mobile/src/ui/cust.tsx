/** Pieces shared by the Customer app's screens (from its designs). */
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { dmy, rupees } from '@/lib/format';
import { useTheme } from '@/theme';
import { ChoiceSheet, T, type TagTone } from './d';
import { Icon } from './Icon';
import { useState } from 'react';
import type { Source } from '@/lib/upload';
import { Txt } from './kit';
import { t } from '@/lib/i18n';

/** aging colours: 0–30 grey, 31–60 orange, 61–90 red, 90+ dark red (designs: Home, Outstanding) */
/** ageing buckets; the label is read in the chosen language each time it is shown */
export const AGING = [
  { get label() { return t('0–30 days'); }, color: '#8F8F8F' }, { get label() { return t('31–60 days'); }, color: '#F97316' },
  { get label() { return t('61–90 days'); }, color: '#EF4444' }, { get label() { return t('90+ days'); }, color: '#991B1B' }
];

export type SaudaRow = {
  id: number; number: string; date: string; createdAt: string; status: string; label: string; tone: TagTone; amount: number; qty: number; dispatched: number; progress: number;
  lines: { itemId: number | null; brandId: number | null; company: string; item: string; grade: string | null; lot: string | null; qty: number; rate: number; listRate: number | null }[];
  offerNote: { rate: number; list: number } | null; counter: { rate: number; value: number } | null; reason: string | null; remark: string | null; lastBill: { number: string; date: string } | null;
  /** the firm it is booked for (lists of every firm of the number) */
  firmId?: number; firm?: string;
};

/** "Reliance 80/72 DTY · A+ · 1,000 kg" or "Durga 300/96 DTY · 2,040 of 3,000 kg sent" */
export function saudaLine(s: SaudaRow) {
  const l = s.lines[0];
  if (!l) return '';
  const name = [l.company, l.item].filter(Boolean).join(' ');
  if (s.dispatched > 0 && s.status !== 'COMPLETED') return `${name} · ${t('{a} of {b} kg sent', { a: s.dispatched.toLocaleString('en-IN'), b: s.qty.toLocaleString('en-IN') })}`;
  return [name, l.grade, `${l.qty.toLocaleString('en-IN')} kg`].filter(Boolean).join(' · ') + (s.lines.length > 1 ? ` +${s.lines.length - 1}` : '');
}

/** a sauda in a list (Home › Recent saudas) */
export function SaudaRowView({ s, last, showFirm = true }: { s: SaudaRow; last?: boolean; showFirm?: boolean }) {
  const { c } = useTheme();
  const l = s.lines[0];
  return (
    <Pressable onPress={() => router.push({ pathname: '/customer/sauda/[id]', params: { id: String(s.id), acc: String(s.firmId ?? '') } })}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Txt w={500}>{s.number}</Txt>
          <Txt size={12} color="t3">{dmy(s.date)}</Txt>
        </View>
        <Txt size={13} color="t2" numberOfLines={1}>{saudaLine(s)}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{[l ? `₹ ${l.rate.toFixed(2)}/kg` : null, showFirm ? s.firm : null].filter(Boolean).join(' · ')}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Txt w={500} num>{rupees(s.amount)}</Txt>
        <T label={s.label} tone={s.tone} />
      </View>
    </Pressable>
  );
}

/** .hh: section head, with an optional small grey note and a link */
export function Hh({ title, sub, link, onLink }: { title: string; sub?: string; link?: string; onLink?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Txt size={15} w={600}>{t(title)}{sub ? <Txt size={12} color="t3">{' '}{t(sub)}</Txt> : null}</Txt>
      {link ? <Pressable onPress={onLink} hitSlop={8} accessibilityRole="link"><Txt size={13} w={500} color="t2">{t(link)}</Txt></Pressable> : null}
    </View>
  );
}

/** .up: a KYC document tile — dashed when empty, filled with a green tick when uploaded. Tapping asks camera / gallery / file. */
export function UploadTile({ label, hint, fileName, busy, onPick }: { label: string; hint: string; fileName: string | null; busy?: boolean; onPick: (s: Source) => void }) {
  const { c, dark } = useTheme();
  const [ask, setAsk] = useState(false);
  const done = !!fileName;
  const ok = dark ? '#4ADE80' : '#15803D';
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}${done ? t(', uploaded') : ''}`} disabled={busy} onPress={() => setAsk(true)}
        style={{ flex: 1, minHeight: 104, borderRadius: 12, padding: 14, gap: 8, alignItems: 'flex-start', borderWidth: 1, borderStyle: done ? 'solid' : 'dashed', borderColor: done ? c.bd : c.bd2, backgroundColor: done ? c.s1 : 'transparent' }}>
        <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator size="small" color={c.t2} /> : <Icon name={done ? 'check' : 'upload'} size={16} color={done ? ok : c.t2} />}
        </View>
        <Txt w={500}>{t(label)}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{fileName ?? t(hint)}</Txt>
      </Pressable>
      <ChoiceSheet visible={ask} title={t(label)} value={null} onClose={() => setAsk(false)} onPick={(k) => onPick(k)}
        items={[{ key: 'camera' as Source, label: t('Take a photo') }, { key: 'photos' as Source, label: t('Choose from gallery') }, { key: 'file' as Source, label: t('Choose a PDF or file') }]} />
    </>
  );
}

/** the Customer app's tabs (design: Component · Tab bar) — Home, Yarn rates, Saudas, Accounts, Profile */
export const CUST_TABS = [
  { name: 'home', href: '/customer/home', label: 'Home', icon: 'home' as const },
  { name: 'rates', href: '/customer/rates', label: 'Yarn rates', icon: 'yarn' as const },
  { name: 'saudas', href: '/customer/saudas', label: 'Saudas', icon: 'stock' as const },
  { name: 'accounts', href: '/customer/accounts', label: 'Accounts', icon: 'book' as const },
  { name: 'profile', href: '/customer/profile', label: 'Profile', icon: 'user' as const }
];

/* ------------------------------------------------------------------ several firms on one number (a party group) */
export type Firm = {
  id: number; name: string; city: string | null; gstin: string | null; groupId: number | null; groupName: string | null; creditLimit: number;
  net: number; total: number; overdue: number; aging: number[]; oldestDays: number; activeSaudas: number; onAccount: number;
  bills: { id: number; number: string; date: string; dueDate: string | null; amount: number; pending: number; ageDays: number; overdueDays: number }[];
};
export type Firms = { groups: { id: number; name: string }[]; net: number; overdue: number; aging: number[]; firms: Firm[] };

/** one row per firm: what it owes, overdue, and a tick on the firm being looked at; tapping switches to it */
export function FirmRows({ firms, current, onPick }: { firms: Firm[]; current: number | null; onPick: (id: number) => void }) {
  const { c } = useTheme();
  return (
    <View>
      {firms.map((f, i) => (
        <Pressable key={f.id} onPress={() => onPick(f.id)} accessibilityRole="button" accessibilityState={{ selected: f.id === current }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i === firms.length - 1 ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={13} w={600} color="t2">{f.name.charAt(0).toUpperCase()}</Txt></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Txt w={500} numberOfLines={1} style={{ flexShrink: 1 }}>{f.name}</Txt>
              {f.id === current ? <Icon name="check" size={14} color={c.ok} stroke={2.5} /> : null}
            </View>
            <Txt size={12} color="t3" numberOfLines={1}>{[f.city, f.activeSaudas ? t(f.activeSaudas === 1 ? '{n} active sauda' : '{n} active saudas', { n: f.activeSaudas }) : null].filter(Boolean).join(' · ') || '—'}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Txt w={600} num>{rupees(Math.abs(f.net))}{f.net < -0.5 ? ' ' + t('Cr') : ''}</Txt>
            {f.overdue > 0.5 ? <T small tone="red" label={t('{amount} overdue', { amount: rupees(f.overdue) })} /> : <T small tone="green" label={t('On time')} />}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ sauda progress
 * sent → approved → dispatched. A part dispatch does not tick the last step: that bar fills by the kg sent
 * (60% sent = 60% full) and turns green only when the whole sauda has gone. */
const STAGE: Record<string, number> = { 'Rate offered': 1, 'New rate from sales': 1, 'Waiting approval': 1, Confirmed: 2, 'Part dispatched': 3, Delivered: 4 };
const STEP_NAMES = ['Sent', 'Approved', 'Dispatched'] as const;
const LAST = STEP_NAMES.length - 1;

export function SaudaSteps({ s, compact }: { s: Pick<SaudaRow, 'label' | 'status' | 'qty' | 'dispatched'>; compact?: boolean }) {
  const { c, dark } = useTheme();
  if (s.status === 'REJECTED' || s.status === 'CANCELLED') return null;
  const stage = STAGE[s.label] ?? 0;
  const all = stage >= 4;
  const part = !all && s.dispatched > 0 && s.qty > 0 ? Math.min(0.99, s.dispatched / s.qty) : 0;
  const ok = dark ? '#4ADE80' : '#15803D';
  const busy = '#2563EB';
  // how full each step's bar is (0..1)
  const fill = (i: number) => (i < LAST ? (stage >= i + 1 || part > 0 ? 1 : 0) : all ? 1 : part);
  const colour = all ? ok : c.t1;
  const pct = Math.floor(part * 100);
  return (
    <View style={{ gap: 6 }} accessibilityRole="progressbar"
      accessibilityLabel={all ? t('All dispatched') : part ? t('{a} of {b} kg sent', { a: Math.round(s.dispatched).toLocaleString('en-IN'), b: Math.round(s.qty).toLocaleString('en-IN') }) : t(s.label)}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {STEP_NAMES.map((x, i) => (
          <View key={x} style={{ flex: 1, height: compact ? 4 : 6, borderRadius: compact ? 2 : 3, backgroundColor: c.s3, overflow: 'hidden' }}>
            <View style={{ width: `${fill(i) * 100}%`, height: '100%', borderRadius: compact ? 2 : 3, backgroundColor: i === LAST && part ? busy : colour }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {STEP_NAMES.map((x, i) => {
          const on = fill(i) > 0;
          const name = i === LAST && part ? `${t('Dispatching')} ${pct}%` : t(x);
          return <Txt key={x} size={10} w={on ? 600 : 400} color={on ? 't2' : 't3'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, color: i === LAST && part ? busy : undefined }}>{name}</Txt>;
        })}
      </View>
      {part ? (
        <Txt size={12} color="t2" num>
          {t('{a} of {b} kg sent', { a: Math.round(s.dispatched).toLocaleString('en-IN'), b: Math.round(s.qty).toLocaleString('en-IN') })}
          <Txt size={12} color="t3"> · {t('{n} kg to come', { n: Math.round(s.qty - s.dispatched).toLocaleString('en-IN') })}</Txt>
        </Txt>
      ) : null}
    </View>
  );
}
