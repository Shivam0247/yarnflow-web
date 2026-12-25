/** Yarn rates list (designs: Customer · Catalog, Sales · Rates) — company pills, grade pills, deniers with today's rate */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog, type Denier, mainGradeOf, denierParams, rateForDays, termsOf, dharaExtraOf } from '@/lib/catalog';
import { dmy, hm, r2s } from '@/lib/format';
import { sheetPanel } from './frame';
import { useTheme, weight } from '@/theme';
import { Hdr, IB, Pills, GradePills } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { ErrorView, Loading, Notice } from '@/ui/layout';
import { t, tYarn } from '@/lib/i18n';

const kindOf = (name: string) => (/\bFDY\b/i.test(name) ? 'FDY' : /\bDTY\b/i.test(name) ? 'DTY' : /\bTEX\b/i.test(name) ? 'TEX' : 'Other');
/** width of each rate column (VND, Dhara) */
const COL = 76;

export function RatesList({ staff }: { staff?: boolean }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const cat = useCatalog();
  const [co, setCo] = useState<string | null>(null);
  const [grade, setGrade] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('All');
  const [inStock, setInStock] = useState(false);
  const [open, setOpen] = useState(false);

  const companies = cat.data?.companies ?? [];
  const company = companies.find((x) => x.name === co) ?? companies[0];
  // the grades this brand sells, opening on its main one; a grade picked for another
  // brand that this one does not sell gives way to this one's main grade
  const all = cat.data?.grades ?? [];
  const sold = new Map<string, number>();
  for (const d of company?.deniers ?? []) for (const x of Object.keys(d.grades)) sold.set(x, (sold.get(x) ?? 0) + 1);
  // the brand's main grade first, then by how many of its deniers are rated in each (the grade master's order on a tie)
  const top = mainGradeOf(company, all);
  const grades = all.filter((x) => sold.has(x)).sort((a, b) => Number(b === top) - Number(a === top) || (sold.get(b) ?? 0) - (sold.get(a) ?? 0) || all.indexOf(a) - all.indexOf(b));
  const g = grade && grades.includes(grade) ? grade : mainGradeOf(company, all);
  const types = useMemo(() => ['All', ...[...new Set((cat.data?.companies ?? []).flatMap((x) => x.deniers.map((d) => kindOf(d.name))))].sort()], [cat.data]);
  const ok = (d: Denier) => (type === 'All' || kindOf(d.name) === type) && (!q.trim() || d.name.toLowerCase().includes(q.trim().toLowerCase()))
    && (!inStock || ((g ? d.grades[g]?.free : 0) ?? 0) > 0);
  const rows = (company?.deniers ?? []).filter(ok);
  const active = [...(type !== 'All' ? [{ l: type, clear: () => setType('All') }] : []), ...(inStock ? [{ l: 'In stock', clear: () => setInStock(false) }] : [])];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Hdr border={false} column gap={10}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {/* the date line wraps on a narrow phone; the filter button stays */}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={22} lh={28} w={600} accessibilityRole="header">{t(staff ? 'Rates' : 'Yarn rates')}</Txt>
            <Txt size={13} color="t3">{cat.data?.date ? `${staff ? '' : t('Today') + ', '}${dmy(cat.data.date)} · ${t('₹ per kg + GST')}${cat.data.validTill && cat.data.open ? ` · ${t('till {time}', { time: hm(cat.data.validTill) })}` : ''}` : t('₹ per kg + GST')}</Txt>
          </View>
          {/* staff: today's list (an admin publishes it from here) */}
          {staff ? <IB icon="refresh" label={t('Today\'s rates')} onPress={() => router.push('/sales/publish-rates')} /> : null}
          <IB icon="filter" label={t('Filters')} badge={active.length || undefined} onPress={() => setOpen(true)} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.s2 }}>
          <Icon name="search" size={18} color={c.t3} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('Search denier, e.g. 80/72')} placeholderTextColor={c.t3} accessibilityLabel={t('Search denier')}
            style={{ flex: 1, minWidth: 0, fontSize: 15, color: c.t1, fontFamily: weight(400), height: 42, outlineStyle: 'none' } as object} />
        </View>
        {cat.data?.date && !cat.data.open ? (
          staff ? (
            <Pressable onPress={() => router.push('/sales/publish-rates')} accessibilityRole="button">
              <Notice tone="orange" icon="info" text={t('These rates have ended, so customers cannot book. Tap to publish today\'s rates.')} />
            </Pressable>
          ) : <Notice tone="orange" icon="info" text={t('Today’s rates are being updated. You can book as soon as the new rates are out.')} />
        ) : null}
        {companies.length > 0 && (
          <Pills value={company?.name ?? ''} onChange={setCo} items={companies.map((x) => ({ key: x.name, label: x.name, n: x.deniers.length }))} />
        )}
        {active.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {active.map((a) => (
              <Pressable key={a.l} onPress={a.clear} accessibilityLabel={t('Remove filter {name}', { name: t(a.l) })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingLeft: 10, paddingRight: 8, borderRadius: 14, backgroundColor: c.s2 }}>
                <Txt size={12} w={500}>{t(a.l)}</Txt><Icon name="x" size={14} color={c.t2} />
              </Pressable>
            ))}
          </View>
        )}
      </Hdr>

      {cat.loading && !cat.data ? <Loading /> : cat.error && !cat.data ? <ErrorView error={cat.error} onRetry={cat.reload} /> : !companies.length ? (
        <View style={{ padding: 40, alignItems: 'center', gap: 8 }}>
          <Icon name="yarn" size={28} />
          <Txt size={15} w={600} center>{t('Today\'s rates are not out yet')}</Txt>
          <Txt size={13} color="t2" center>{t(staff ? 'Customers can book once today\'s rates are published.' : 'You\'ll get a notification as soon as we publish them.')}</Txt>
          {staff ? <Button primary title={t('Publish today\'s rates')} onPress={() => router.push('/sales/publish-rates')} style={{ marginTop: 8 }} /> : null}
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} stickyHeaderIndices={[0]} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: -16, paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: c.bd, backgroundColor: c.bg }}>
            <Txt size={12} w={600} color="t3">{t('Grade')}</Txt>
            <GradePills grades={grades} value={g ?? ''} onChange={setGrade} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: c.bd }}>
            <Txt size={11} lh={14} w={600} color="t3" style={{ letterSpacing: 0.22 }}>{company?.name} · {t(rows.length === 1 ? '{n} denier' : '{n} deniers', { n: rows.length })}</Txt>
            {/* two payment terms: VND (pay in 1 day) at the list rate, Dhara (15 days) at the rate + the day's difference */}
            <View style={{ flexDirection: 'row', marginRight: 26 }}>
              <Txt size={11} lh={14} w={600} color="t3" style={{ width: COL, textAlign: 'right', letterSpacing: 0.22 }}>{t('VND')} · {g}</Txt>
              <Txt size={11} lh={14} w={600} color="t3" style={{ width: COL, textAlign: 'right', letterSpacing: 0.22 }}>{t('Dhara')}</Txt>
            </View>
          </View>
          <Txt size={11} lh={15} color="t3" style={{ paddingTop: 6 }}>{t('VND: pay in {a} day · Dhara: {b} days, ₹ {x} more a kg', { a: termsOf(cat.data).vndDays, b: termsOf(cat.data).dharaDays, x: dharaExtraOf(cat.data).toFixed(2) })}</Txt>
          {rows.map((d) => {
            const cell = g ? d.grades[g] : undefined;
            return (
              <Pressable key={`${d.itemId}:${d.brandId ?? 0}`} onPress={() => router.push({ pathname: staff ? '/sales/denier' : '/customer/denier', params: denierParams(d, cell ? g : Object.keys(d.grades)[0]) })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.bd, backgroundColor: pressed ? c.s1 : 'transparent' })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={15} w={600} numberOfLines={1}>{d.name}</Txt>
                  <Txt size={12} lh={16} w={500} numberOfLines={1}>
                    <Txt size={12} lh={16} w={500} color="t3">{tYarn(d.lustre ?? d.type.split(' · ')[0])} · {t(Object.keys(d.grades).length === 1 ? '{n} grade' : '{n} grades', { n: Object.keys(d.grades).length })}</Txt>
                    {cell?.change ? <Txt size={12} lh={16} w={500} color={cell.change > 0 ? 'ok' : 'hot'}>{' '}{cell.change > 0 ? '▲' : '▼'} {Math.abs(cell.change).toFixed(2)}</Txt> : null}
                  </Txt>
                </View>
                {cell ? (
                  <View style={{ flexDirection: 'row' }}>
                    <Txt size={16} lh={22} w={600} num style={{ width: COL, textAlign: 'right' }}>{r2s(cell.rate)}</Txt>
                    <Txt size={14} lh={22} w={500} color="t2" num style={{ width: COL, textAlign: 'right' }}>{r2s(rateForDays(cell.rate, termsOf(cat.data).dharaDays, cat.data))}</Txt>
                  </View>
                ) : <Txt size={13} color="t3">{t('Not in {g}', { g: g ?? '' })}</Txt>}
                <Icon name="right" size={16} color={c.t3} />
              </Pressable>
            );
          })}
          {!rows.length && <Txt color="t3" center style={{ marginTop: 40 }}>{t('No denier matches.')}</Txt>}
          <Txt size={12} color="t3" center style={{ marginTop: 16 }}>{t('{a} of {b} deniers · tap a denier for all grades and lots', { a: rows.length, b: company?.deniers.length ?? 0 })}</Txt>
        </ScrollView>
      )}

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel={t('Close filters')} />
          <View accessibilityRole="none" style={{ ...sheetPanel, backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingHorizontal: 16, paddingBottom: Math.max(28, ins.bottom + 12), gap: 20 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.bd2, alignSelf: 'center' }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Txt size={18} w={600}>{t('Filters')}</Txt>
              <Pressable onPress={() => { setType('All'); setInStock(false); }} hitSlop={8}><Txt size={14} w={500} color="t2" style={{ textDecorationLine: 'underline' }}>{t('Reset')}</Txt></Pressable>
            </View>
            <View>
              <Txt size={13} w={600} style={{ marginBottom: 10 }}>{t('Yarn type')}</Txt>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {types.map((ty) => {
                  const on = ty === type;
                  return (
                    <Pressable key={ty} onPress={() => setType(ty)} accessibilityState={{ selected: on }}
                      style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: on ? c.ib : c.bd, backgroundColor: on ? c.ib : c.bg, justifyContent: 'center' }}>
                      <Txt size={14} w={on ? 500 : 400} style={{ color: on ? c.it : c.t2 }}>{t(ty)}</Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            {staff && (
              <Pressable onPress={() => setInStock(!inStock)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.bd }}>
                <Txt w={500}>{t('In stock only')}</Txt>
                <View style={{ width: 40, height: 24, borderRadius: 12, backgroundColor: inStock ? c.ib : c.s3 }}><View style={{ position: 'absolute', top: 3, left: inStock ? 19 : 3, width: 18, height: 18, borderRadius: 9, backgroundColor: inStock ? c.it : '#fff' }} /></View>
              </Pressable>
            )}
            <Button large primary title={t('Show {n} results', { n: rows.length })} onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
