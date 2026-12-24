/** Small shared pieces: order status tag, rate change arrow, order row, rate row. */
import { Pressable, View } from 'react-native';
import { date, initials, kg, rate } from '@/lib/format';
import type { OrderRow, RateRow } from '@/lib/types';
import { useTheme, type Tone } from '@/theme';
import { Icon } from './Icon';
import { Initials, Row, Tag, Txt } from './kit';
import { t } from '@/lib/i18n';

/** the ERP's order status as the customer reads it */
export const statusTone = (s: string): Tone =>
  s === 'PENDING_APPROVAL' ? 'orange' : s === 'REJECTED' || s === 'CANCELLED' ? 'red' : s === 'COMPLETED' || s === 'OPEN' || s === 'PARTIAL' ? 'green' : 'grey';

export function StatusTag({ status, label }: { status: string; label: string }) {
  return <Tag tone={statusTone(status)} label={label} />;
}

/** ▲ 1.50 / ▼ 2.00 / — */
export function Change({ v }: { v: number | null | undefined }) {
  const { c } = useTheme();
  if (v === null || v === undefined || Math.abs(v) < 0.005) return <Txt size={12} color="t3">—</Txt>;
  const up = v > 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <Icon name={up ? 'up' : 'down'} size={13} color={up ? c.green.fg : c.red.fg} stroke={2.25} />
      <Txt size={12} w={500} num style={{ color: up ? c.green.fg : c.red.fg }}>{Math.abs(v).toFixed(2)}</Txt>
    </View>
  );
}

export function RateLine({ r, last, onPress, right }: { r: RateRow; last?: boolean; onPress?: () => void; right?: React.ReactNode }) {
  const sub = [r.brandName, r.grade].filter(Boolean).join(' · ') || r.groupName || t('All brands');
  return (
    <Row last={last} onPress={onPress}>
      {r.brandName ? <Initials text={initials(r.brandName)} /> : <Initials icon="yarn" />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w={500} numberOfLines={1}>{r.itemName}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{sub}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Txt w={600} num>{rate(r.rate)}<Txt size={12} color="t3"> {t('/kg')}</Txt></Txt>
        <Change v={r.change} />
      </View>
      {right}
    </Row>
  );
}

export function OrderLine({ o, last, onPress }: { o: OrderRow; last?: boolean; onPress?: () => void }) {
  return (
    <Row last={last} onPress={onPress}>
      <Initials text={o.fromApp ? 'AP' : 'SO'} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w={500} numberOfLines={1}>{o.number}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{date(o.date)} · {o.items || '—'}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Txt w={600} num>{kg(o.qty)}</Txt>
        <StatusTag status={o.status} label={o.statusLabel} />
      </View>
    </Row>
  );
}

/** a figure tile (.card small): label, big number, sub line */
export function Tile({ label, value, sub, hot, onPress }: { label: string; value: string; sub?: string; hot?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  const body = (
    <>
      <Txt size={12} color="t3">{label}</Txt>
      <Txt size={18} w={600} num color={hot ? 'hot' : 't1'} numberOfLines={1}>{value}</Txt>
      {sub ? <Txt size={12} color="t3" num numberOfLines={1}>{sub}</Txt> : null}
    </>
  );
  const st = { flex: 1, borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 2 } as const;
  if (!onPress) return <View style={st}>{body}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [st, pressed && { opacity: 0.8 }]}>{body}</Pressable>;
}
