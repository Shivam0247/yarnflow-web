/** Customer app · Sauda sent (design: Booked) */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dmy, hm, rupees } from '@/lib/format';
import { sauda, type SaudaDraft } from '@/lib/sauda';
import { useTheme } from '@/theme';
import { KV, T } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Page } from '@/ui/layout';

export default function Sent() {
  const { c, dark } = useTheme();
  const ins = useSafeAreaInsets();
  const p = useLocalSearchParams<{ id: string; number: string; status: string; total: string }>();
  // the sauda just sent: kept for this screen, then the draft is cleared
  const [d] = useState<SaudaDraft | null>(() => sauda.get());
  const [at] = useState(() => new Date());
  useEffect(() => () => sauda.set(null), []);
  const waiting = p.status === 'PENDING_APPROVAL';
  const iso = at.toISOString();

  return (
    <Page header={<View />} pad={20} gap={24} style={{ paddingTop: Math.max(80, ins.top + 36), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(34,197,94,0.15)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={34} color={dark ? '#4ADE80' : '#15803D'} stroke={2.5} />
        </View>
        <Txt size={26} lh={32} w={600} center style={{ letterSpacing: -0.52 }} accessibilityRole="header">Sauda sent</Txt>
        <Txt size={15} lh={22} color="t2" center style={{ maxWidth: 310 }}>
          {d?.offer ? `Your counter offer of ₹ ${d.offer.toFixed(2)}/kg is with sales. You'll get the confirmation on WhatsApp.`
            : waiting ? 'Your sauda is with sales for approval. You\'ll get the confirmation on WhatsApp.' : 'Your sauda is booked. We\'ll tell you when it is dispatched.'}
        </Txt>
      </View>
      <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View><Txt size={12} color="t3">Sauda no.</Txt><Txt size={18} w={600}>{p.number}</Txt></View>
          <T tone={waiting ? 'orange' : 'green'} label={d?.offer ? 'Rate offered' : waiting ? 'Waiting approval' : 'Confirmed'} />
        </View>
        <View style={{ height: 1, backgroundColor: c.bd }} />
        <KV k="Sent" v={`${dmy(iso.slice(0, 10))} · ${hm(iso)}`} />
        {d && <KV k="Yarn" v={`${d.company} ${d.denier}`} />}
        {d && <KV k="Grade · lot" v={`${d.grade} · ${d.lot ?? 'Any lot'}`} />}
        {d && <KV k="Quantity" v={`${d.qty.toLocaleString('en-IN')} kg`} />}
        {d && <KV k="Rate" v={d.offer ? `₹ ${d.offer.toFixed(2)} offered · list ₹ ${d.listRate.toFixed(2)}` : `₹ ${d.listRate.toFixed(2)}`} />}
        <KV k="Transport" v="Arranged by us" />
        <KV k="Sauda value" v={rupees(Number(p.total))} bold />
      </View>
      <View style={{ marginTop: 'auto', gap: 10 }}>
        <Button large primary title="View my saudas" onPress={() => router.replace('/customer/saudas')} />
        <Button large title="Back to home" onPress={() => router.replace('/customer/home')} />
      </View>
    </Page>
  );
}
