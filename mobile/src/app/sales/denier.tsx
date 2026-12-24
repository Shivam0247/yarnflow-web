/** Sales app · Denier stock (design: Stock — free / reserved / pending, grades with rate and free kg, active lots and who holds them) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';
import { findDenier, useCatalog, brandParam } from '@/lib/catalog';
import { dmy } from '@/lib/format';
import { useTheme } from '@/theme';
import { Hdr, IB, T } from '@/ui/d';
import { Txt } from '@/ui/kit';
import { ErrorView, Loading, Page, StaticTabBar } from '@/ui/layout';
import { useSalesTabs } from '@/ui/salesTabs';
import { t } from '@/lib/i18n';

const kg = (n: number) => Math.round(n).toLocaleString('en-IN');
const FRESH_DAYS = 10;

export default function DenierStock() {
  const { c, dark } = useTheme();
  const p = useLocalSearchParams<{ itemId: string; brandId?: string; grade?: string }>();
  const cat = useCatalog();
  const hit = findDenier(cat.data, Number(p.itemId), brandParam(p.brandId));
  const [grade, setGrade] = useState<string | null>(null);
  const ok = dark ? '#4ADE80' : '#15803D', warn = dark ? '#FB923C' : '#C2410C';
  const tabs = useSalesTabs();
  const footer = <StaticTabBar tabs={tabs} active="stock" />;
  if (!hit) {
    return <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /></Hdr>} footer={footer}>{cat.loading ? <Loading /> : cat.error ? <ErrorView error={cat.error} onRetry={cat.reload} /> : <Txt color="t3">{t('This yarn has no rate today.')}</Txt>}</Page>;
  }
  const { co, d } = hit;
  const order = cat.data!.grades.filter((g) => d.grades[g]);
  const g = grade && d.grades[grade] ? grade : p.grade && d.grades[p.grade] ? p.grade : order[0];
  const cell = d.grades[g];
  const all = Object.values(d.grades);
  const tFree = all.reduce((s, x) => s + x.free, 0), tRes = all.reduce((s, x) => s + x.reserved, 0), tPend = all.reduce((s, x) => s + x.pending, 0);
  const lots = cell.lots.filter((l) => l.total > 0.5);
  const freeTone = (f: number) => (f <= 0.5 ? c.t3 : f < 500 ? warn : ok);

  const share = () => {
    const lines = order.map((x) => `${x}: ₹ ${d.grades[x].rate.toFixed(2)}/kg${d.grades[x].free > 0.5 ? ` · ${kg(d.grades[x].free)} kg ready` : ''}`);
    void Share.share({ message: `${co.name} ${d.name} (${d.type.toLowerCase()})\nToday's rates${cat.data?.date ? ' ' + dmy(cat.data.date) : ''}, per kg + GST:\n${lines.join('\n')}` });
  };

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} dim onPress={() => (router.canGoBack() ? router.back() : router.replace('/sales/rates'))} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={13} color="t3" numberOfLines={1}>{co.name} · {d.type.toLowerCase()}</Txt>
            <Txt size={18} lh={24} w={600} numberOfLines={1}>{d.name}</Txt>
          </View>
          <IB icon="share" label={t('Share rates on WhatsApp')} dim onPress={share} />
        </Hdr>
      }
      footer={footer}
      gap={20}>
      <View style={{ flexDirection: 'row', backgroundColor: c.s1, borderRadius: 12 }}>
        {[[tFree, 'kg free'], [tRes, 'kg reserved'], [tPend, 'kg pending']].map(([v, k]) => (
          <View key={k as string} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12 }}><Txt size={16} w={600} num>{kg(v as number)}</Txt><Txt size={12} color="t3">{k}</Txt></View>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt size={15} w={600}>{t('Grade')}</Txt><Txt size={12} color="t3">{t(order.length === 1 ? '{n} grade' : '{n} grades', { n: order.length })} · {t('rate + free kg')}</Txt>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 2, gap: 6 }}>
          {order.map((x) => {
            const on = x === g, f = d.grades[x].free;
            return (
              <Pressable key={x} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setGrade(x)}
                style={{ width: 86, gap: 1, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
                <Txt size={13} w={600}>{x}</Txt>
                <Txt size={14} w={600} num>₹ {d.grades[x].rate.toFixed(2)}</Txt>
                <Txt size={11} w={500} num style={{ color: freeTone(f) }}>{f > 0.5 ? `${kg(f)} kg` : t('No stock')}</Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt size={15} w={600}>{t('Active lots')} · {g}</Txt>
          <Txt size={12} color="t3">{t(lots.length === 1 ? '{n} lot' : '{n} lots', { n: lots.length })} · {t('{kg} kg free', { kg: kg(cell.free) })}</Txt>
        </View>
        {lots.map((l) => {
          const tags = [...(l.ageDays <= FRESH_DAYS ? [{ l: t('Fresh'), t: 'green' as const }] : []), ...(l.ageDays >= 60 && l.free > 0.5 ? [{ l: t('{n} days', { n: l.ageDays }), t: 'orange' as const }] : [])];
          return (
            <View key={l.no} style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt size={16} w={600}>{l.no}</Txt>{tags.map((t) => <T key={t.l} small tone={t.t} label={t.l} />)}</View>
                  <Txt size={12} color="t3">{[l.made ? `Made ${dmy(l.made)}` : null, `${l.ageDays} ${l.ageDays === 1 ? 'day' : 'days'}`, l.boxes ? `≈ ${l.boxes} boxes` : null].filter(Boolean).join(' · ')}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end' }}><Txt size={16} w={600} num style={{ color: freeTone(l.free) }}>{kg(l.free)}</Txt><Txt size={12} color="t3">{t('kg free')}</Txt></View>
              </View>
              <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.s3 }}>
                <View style={{ width: `${(l.reserved / l.total) * 100}%`, backgroundColor: c.t1 }} /><View style={{ width: `${(l.pending / l.total) * 100}%`, backgroundColor: '#EA580C' }} />
              </View>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {[[c.t1, `Reserved ${kg(l.reserved)}`], ['#EA580C', `Pending ${kg(l.pending)}`], [c.s3, `Total ${kg(l.total)}`]].map(([col, t]) => (
                  <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: col }} /><Txt size={12} color="t2" num>{t}</Txt></View>
                ))}
              </View>
              {[...l.res.map((h) => ({ ...h, k: 'Reserved' })), ...l.pend.map((h) => ({ ...h, k: 'Pending' }))].map((h) => (
                <View key={h.k + h.so} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.bd }}>
                  <T small tone={h.k === 'Reserved' ? 'gray' : 'orange'} label={h.k} />
                  <Txt size={12} numberOfLines={1} style={{ flex: 1 }}><Txt size={12} w={600}>{h.so}</Txt> · {h.party}</Txt>
                  <Txt size={12} w={500} num>{kg(h.qty)} kg</Txt>
                </View>
              ))}
            </View>
          );
        })}
        {!lots.length ? (
          <View style={{ backgroundColor: c.s1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
            <Txt size={13} color="t2">{t('No stock in {g}. Customers can still book. Approve, and the sauda is filled from the next lot.', { g: g ?? '' })}</Txt>
          </View>
        ) : null}
      </View>
    </Page>
  );
}
