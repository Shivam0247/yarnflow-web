/** Customer app · Denier (design: Product — grade → lot → kg → counter offer → Review sauda) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { findDenier, useCatalog, brandParam, denierParams, rateForDays, termsOf } from '@/lib/catalog';
import { rupees } from '@/lib/format';
import { sauda } from '@/lib/sauda';
import { useTheme, weight } from '@/theme';
import { Bar, Hdr, IB, Switch, T } from '@/ui/d';
import { Button, Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';
import { t, tYarn } from '@/lib/i18n';

const inr = (n: number) => Math.round(n).toLocaleString('en-IN');
const denOf = (name: string) => name.split(' ')[0];

function Sec({ n, title, note }: { n?: number; title: string; note?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {n !== undefined && <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}><Txt size={11} lh={14} w={600} color="t2">{String(n)}</Txt></View>}
        <Txt size={15} w={600}>{t(title)}</Txt>
      </View>
      {note ? <Txt size={12} color="t3" numberOfLines={1}>{t(note)}</Txt> : null}
    </View>
  );
}

/** .opt: radio card */
function Opt({ on, title, sub, tag, onPress }: { on: boolean; title: string; sub: string; tag?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: on ? 5 : 1.5, borderColor: on ? c.t1 : c.bd2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt w={600}>{t(title)}</Txt>{tag ? <T small tone="green" label={tag} /> : null}</View>
        <Txt size={12} color="t3">{t(sub)}</Txt>
      </View>
    </Pressable>
  );
}

export default function DenierScreen() {
  const { c } = useTheme();
  const p = useLocalSearchParams<{ itemId: string; brandId?: string; grade?: string; qty?: string }>();
  const cat = useCatalog();
  // the list's "valid till" has passed: no saudas until the office publishes the next
  const closed = !!cat.data?.date && !cat.data.open;
  const hit = findDenier(cat.data, Number(p.itemId), brandParam(p.brandId));
  const grades = hit ? (cat.data!.grades.filter((g) => hit.d.grades[g])) : [];
  const [grade, setGrade] = useState<string | null>(null);
  const [lot, setLot] = useState<string | null>(null);
  // Book again / a usual yarn opens with the quantity booked last time
  const [kg, setKg] = useState(() => (Number(p.qty) > 0 ? Math.round(Number(p.qty)) : 1000));
  const [offerOn, setOfferOn] = useState(false);
  const [offer, setOffer] = useState('');

  if (!hit) {
    return <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /></Hdr>}>{cat.loading ? <Loading /> : cat.error ? <ErrorView error={cat.error} onRetry={cat.reload} /> : <Txt color="t3">{t('This yarn is not in today\'s rates.')}</Txt>}</Page>;
  }
  const { co, d } = hit;
  const g = grade && d.grades[grade] ? grade : p.grade && d.grades[p.grade] ? p.grade : grades[0];
  const cell = d.grades[g];
  const live = cell.lots;
  const lotSel = lot && (lot === 'ANY' || live.some((l) => l.no === lot)) ? lot : live[0]?.no ?? 'ANY';
  const list = cell.rate;
  const offerNum = parseFloat(offer);
  const rate = offerOn && offerNum > 0 ? offerNum : list;
  const ch = d.grades[g].change;
  const den = denOf(d.name);
  const cmp = (cat.data?.companies ?? []).flatMap((x) => x.deniers.filter((y) => denOf(y.name) === den).map((y) => ({ co: x.name, me: y.itemId === d.itemId && y.brandId === d.brandId, itemId: y.itemId, brandId: y.brandId, t: y.lustre ?? y.type.split(' · ')[0], cell: y.grades[g] })));
  const offerBad = offerOn && (!(offerNum > 0) || offerNum >= list);

  const review = () => {
    sauda.set({ itemId: d.itemId, brandId: d.brandId, company: co.name, denier: d.name, type: d.type, grade: g, lot: lotSel === 'ANY' ? null : lotSel, qty: kg, listRate: list,
      offer: offerOn && offerNum > 0 && offerNum < list ? offerNum : null, gstRate: d.gstRate, note: '', shipToId: null });
    router.push('/customer/confirm');
  };

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/rates'))} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={13} color="t3" numberOfLines={1}>{co.name} · {tYarn(d.type.toLowerCase())}</Txt>
            <Txt size={18} lh={24} w={600} numberOfLines={1}>{d.name}</Txt>
          </View>
          <Txt size={12} w={500} color={!ch ? 't3' : ch > 0 ? 'ok' : 'hot'}>{!ch ? t('No change today') : `${ch > 0 ? '▲' : '▼'} ${t('{n} today', { n: Math.abs(ch).toFixed(2) })}`}</Txt>
        </Hdr>
      }
      footer={
        <Bar>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={12} color="t3" numberOfLines={1}>{inr(kg)} kg × ₹ {rate.toFixed(2)} + GST</Txt>
            <Txt size={20} lh={26} w={600} num>{rupees(kg * rate)}</Txt>
          </View>
          <Button large primary title={t(closed ? 'Rates updating' : 'Review sauda')} disabled={kg <= 0 || offerBad || closed} onPress={review} style={{ flex: 1.2 }} />
        </Bar>
      }
      gap={22}>
      <View style={{ gap: 8 }}>
        <Sec n={1} title="Grade" note={`${t(grades.length === 1 ? '{n} grade' : '{n} grades', { n: grades.length })}${grades.length > 3 ? ` · ${t('scroll for more')}` : ''}`} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 2, gap: 6 }}>
          {grades.map((x) => {
            const on = x === g;
            return (
              <Pressable key={x} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { setGrade(x); setLot(null); setOffer((d.grades[x].rate - 0.5).toFixed(2)); }}
                style={{ width: 86, gap: 1, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
                <Txt size={13} w={600}>{x}</Txt>
                <Txt size={14} w={600} num>₹ {d.grades[x].rate.toFixed(2)}</Txt>
                <Txt size={11} w={500} color="t3" num numberOfLines={1}>{t('Dhara')} {rateForDays(d.grades[x].rate, termsOf(cat.data).dharaDays, cat.data).toFixed(2)}</Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ gap: 8 }}>
        <Sec n={2} title="Lot no." note="Pick a lot or let us choose" />
        {live.map((l) => <Opt key={l.no} on={lotSel === l.no} title={t('Lot {no}', { no: l.no })} tag={l.ageDays <= 10 ? t('Fresh') : undefined} sub={t('Grade {g} · ₹ {rate}/kg', { g: g ?? '', rate: list.toFixed(2) })} onPress={() => setLot(l.no)} />)}
        {live.length ? <Opt on={lotSel === 'ANY'} title="Any lot" sub="Office picks the lot · same grade and rate" onPress={() => setLot('ANY')} />
          : <Opt on title="Lot allotted by office" sub="We confirm the lot number after booking" onPress={() => setLot('ANY')} />}
      </View>

      <View style={{ gap: 8 }}>
        <Sec n={3} title="Quantity" note="Final bill on net weight" />
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {[500, 1000, 2000, 5000].map((k) => {
            const on = k === kg;
            return (
              <Pressable key={k} onPress={() => setKg(k)} accessibilityState={{ selected: on }}
                style={{ height: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg, justifyContent: 'center' }}>
                <Txt size={14} w={on ? 600 : 400} num>{inr(k)} kg</Txt>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt size={13} color="t3">{t('Or enter kg')}</Txt>
          <TextInput value={kg ? String(kg) : ''} onChangeText={(t) => setKg(parseInt(t.replace(/\D/g, ''), 10) || 0)} keyboardType="number-pad" inputMode="numeric" accessibilityLabel={t('Quantity in kg')}
            style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: c.s2, paddingHorizontal: 12, fontSize: 15, color: c.t1, fontFamily: weight(400), outlineStyle: 'none' } as object} />
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Sec n={4} title="Rate" note={t('VND ₹ {a} · Dhara ₹ {b} /kg', { a: list.toFixed(2), b: rateForDays(list, termsOf(cat.data).dharaDays, cat.data).toFixed(2) })} />
        <Txt size={12} lh={17} color="t3">{t('VND: pay in {a} day · Dhara: {b} days. You choose on the next screen.', { a: termsOf(cat.data).vndDays, b: termsOf(cat.data).dharaDays })}</Txt>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: offerOn }} onPress={() => { if (!offerOn && !offer) setOffer((list - 0.5).toFixed(2)); setOfferOn(!offerOn); }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: c.bd }}>
          <View><Txt w={500}>{t('Make a counter offer')}</Txt><Txt size={12} color="t3">{t('Agreed a lower rate on call? Enter it here')}</Txt></View>
          <Switch on={offerOn} />
        </Pressable>
        {offerOn && (
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Txt w={500}>{t('Your rate ₹')}</Txt>
              <TextInput value={offer} onChangeText={(t) => setOffer(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Your rate per kg')}
                style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: c.s2, paddingHorizontal: 12, fontSize: 15, color: c.t1, fontFamily: weight(600), borderWidth: 1, borderColor: offerBad ? c.hot : 'transparent', outlineStyle: 'none' } as object} />
              <Txt color="t3">/kg</Txt>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[0.25, 0.5, 1].map((x) => (
                <Pressable key={x} onPress={() => setOffer((list - x).toFixed(2))} style={{ flex: 1, height: 36, borderRadius: 8, borderWidth: 1, borderColor: c.bd, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt size={14} num>− {x.toFixed(2)}</Txt>
                </Pressable>
              ))}
            </View>
            <Txt size={12} lh={17} style={{ color: offerBad ? c.hot : '#C2410C' }}>{offerBad ? t('Your rate must be below ₹ {rate}', { rate: list.toFixed(2) }) : t('Sales confirms your rate. If not accepted, we\'ll call you before booking.')}</Txt>
          </View>
        )}
      </View>

      {cmp.length > 1 && (
        <View style={{ gap: 8 }}>
          <Sec title={t('{yarn} at all companies', { yarn: den })} note={t('{g} rate', { g: g ?? '' })} />
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, overflow: 'hidden' }}>
            {cmp.map((r, i) => (
              <Pressable key={r.co + i} disabled={r.me || !r.cell} onPress={() => router.replace({ pathname: '/customer/denier', params: denierParams(r, g) })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.bd }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={15} lh={20} w={r.me ? 700 : 600} numberOfLines={1}>{r.co}</Txt>
                  <Txt size={12} lh={16} w={500} color="t3" numberOfLines={1}>{r.me ? t('This yarn') : r.t}</Txt>
                </View>
                {r.cell ? <Txt size={16} lh={22} w={600} num>₹ {r.cell.rate.toFixed(2)}</Txt> : <Txt size={13} color="t3">{t('Not in {g}', { g: g ?? '' })}</Txt>}
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </Page>
  );
}
