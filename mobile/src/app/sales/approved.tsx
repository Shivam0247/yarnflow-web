/** Sales app · Approved (design: Approved) — also the "rate sent" confirmation after a counter offer */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hm } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Page } from '@/ui/layout';
import type { OrderCard } from './(tabs)/approvals';
import { t } from '@/lib/i18n';

const inr = (n: number) => `₹ ${Math.round(n).toLocaleString('en-IN')}`;

function Chk({ children }: { children: string }) {
  const { dark } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ width: 20, height: 20, borderRadius: 10, marginTop: 1, backgroundColor: 'rgba(34,197,94,0.15)', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={12} color={dark ? '#4ADE80' : '#15803D'} stroke={3} />
      </View>
      <Txt style={{ flex: 1 }}>{t(children)}</Txt>
    </View>
  );
}
function Kv({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><Txt color="t3">{t(k)}</Txt><Txt w={bold ? 600 : 400} num>{v}</Txt></View>;
}

export default function Approved() {
  const ins = useSafeAreaInsets();
  const { c, dark } = useTheme();
  const p = useLocalSearchParams<{ id: string; action?: string; by?: string; at?: string; rate?: string; next?: string; left?: string; app?: string }>();
  const ok = /^\d+$/.test(String(p.id ?? ''));
  // opened without a sauda (a reload or an old link): back to the approvals list
  useEffect(() => { if (!ok) router.replace('/sales/approvals'); }, [ok]);
  const { data: o } = useApi<OrderCard & { gstRate: number; party: { name: string } }>(ok ? `/sales-app/review/${p.id}` : null);
  const counter = p.action === 'counter';
  const left = Number(p.left ?? 0);
  const rate = counter ? Number(p.rate) : o?.rate ?? 0;
  const value = counter && o ? o.qty * rate * (1 + o.gstRate / 100) : o?.amount ?? 0;
  return (
    <Page header={<View />} pad={20} gap={24} style={{ paddingTop: Math.max(80, ins.top + 36), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: counter ? 'rgba(249,115,22,0.15)' : 'rgba(34,197,94,0.15)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={counter ? 'whatsapp' : 'check'} size={34} color={counter ? (dark ? '#FB923C' : '#C2410C') : dark ? '#4ADE80' : '#15803D'} stroke={2.5} />
        </View>
        <Txt size={26} lh={32} w={600} center style={{ letterSpacing: -0.52 }} accessibilityRole="header">{o ? `${o.number} ${t(counter ? '· rate sent' : 'approved')}` : ' '}</Txt>
        <Txt size={15} lh={22} color="t2" center>{o ? [o.partyName, o.item, o.grade].filter(Boolean).join(' · ') : ' '}</Txt>
      </View>
      {o ? (
        <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 16, gap: 10 }}>
          <Kv k={counter ? 'Your rate' : 'Final rate'} v={`₹ ${rate.toFixed(2)} / kg`} bold />
          <Kv k="Quantity · lot" v={`${o.qty.toLocaleString('en-IN')} kg · ${o.lot ?? t('any lot')}`} />
          <Kv k="Sauda value" v={inr(value)} bold />
          <Kv k={counter ? 'Sent by' : 'Approved by'} v={`${p.by ?? '—'} · ${hm(p.at)}`} />
        </View>
      ) : null}
      {o ? (
        <View style={{ gap: 12 }}>
          {counter ? (
            <>
              <Chk>{t('{party} sees ₹ {rate}/kg in their app to accept or decline', { party: o.partyName, rate: rate.toFixed(2) })}</Chk>
              <Chk>{t('Booked and reserved as soon as they accept')}</Chk>
            </>
          ) : (
            <>
              <Chk>{o.lot ? t('{kg} kg reserved from lot {lot}', { kg: o.qty.toLocaleString('en-IN'), lot: o.lot }) : t('{kg} kg reserved in grade {g}', { kg: o.qty.toLocaleString('en-IN'), g: o.grade ?? '' })}</Chk>
              <Chk>{p.app ? 'Customer told in their app' : 'Customer is not on the app yet · tell them on a call'}</Chk>
              <Chk>{t('Sent to dispatch team for packing')}</Chk>
            </>
          )}
        </View>
      ) : null}
      <View style={{ marginTop: 'auto', gap: 10 }}>
        {p.next ? <Button large primary title={t('Next approval · {n} left', { n: left })} onPress={() => router.replace(`/sales/review/${p.next}`)} /> : null}
        <Button large primary={!p.next} title={t('Back to approvals')} onPress={() => router.dismissTo('/sales/approvals')} />
      </View>
    </Page>
  );
}
