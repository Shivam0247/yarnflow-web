/** Sales app rows from the design: "Needs your approval" queue row and "Follow up today" row */
import { Linking, View } from 'react-native';
import { initials, kg, rupees } from '@/lib/format';
import type { FollowRow, QueueRow, Tag as TagT } from '@/lib/types';
import { IconButton, Initials, Row, Tag, Txt } from './kit';
import { t } from '@/lib/i18n';

export const tagTone = (t: TagT) => (t.kind === 'offer' ? 'orange' : 'red') as 'orange' | 'red';

export function QueueLine({ q, last, onPress, allTags }: { q: QueueRow; last?: boolean; onPress: () => void; allTags?: boolean }) {
  const tags = allTags ? q.tags : q.tags.slice(0, 1);
  return (
    <Row last={last} onPress={onPress}>
      <Initials text={initials(q.partyName)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w={500} numberOfLines={1}>{q.partyName}</Txt>
        <Txt size={12} color="t3" numberOfLines={1}>{q.summary} · {kg(q.qty)}{q.rate ? ` @ ₹ ${q.rate.toFixed(2)}` : ''}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Txt w={600} num>{rupees(q.amount)}</Txt>
        {tags.length ? <View style={{ flexDirection: 'row', gap: 4 }}>{tags.map((t) => <Tag key={t.kind} tone={tagTone(t)} label={t.label} />)}</View> : null}
      </View>
    </Row>
  );
}

export const call = (mobile: string | null) => {
  const d = String(mobile ?? '').replace(/\D/g, '').slice(-10);
  if (d.length === 10) void Linking.openURL(`tel:+91${d}`);
};

export function FollowLine({ f, last, onPress }: { f: FollowRow; last?: boolean; onPress?: () => void }) {
  const has = String(f.mobile ?? '').replace(/\D/g, '').length >= 10;
  return (
    <Row last={last} onPress={onPress}>
      <Initials text={initials(f.partyName)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w={500} numberOfLines={1}>{f.partyName}</Txt>
        <Txt size={12} color="hot" numberOfLines={1}>{t('{amount} overdue · oldest {n} days', { amount: rupees(f.overdue), n: f.oldestDays })}</Txt>
      </View>
      <IconButton name="phone" size={36} label={has ? t('Call {name}', { name: f.partyName }) : t('No mobile number on this party')} disabled={!has} onPress={() => call(f.mobile)} />
    </Row>
  );
}
