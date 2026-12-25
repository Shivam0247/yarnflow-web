/**
 * Customer app · Book a sauda — everything on one screen, with the usual choices already made, so a sauda is
 * "enter kg → Send": grade (the yarn's main one), quantity, payment (VND / Dhara, each with its rate), then bill to,
 * deliver to and lot (defaults: the firm, its own address, any lot). A counter offer and a note are one tap away.
 * Priced by the ERP as the customer types; Send shows one short summary to confirm, then the sauda goes to sales.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, get, post, qs } from '@/lib/api';
import { brandParam, denierParams, dharaExtraOf, findDenier, loadCatalog, rateForDays, termsOf, useCatalog } from '@/lib/catalog';
import { amt2, rupees } from '@/lib/format';
import { sauda } from '@/lib/sauda';
import { useSession } from '@/lib/session';
import { useTheme, weight } from '@/theme';
import { Bar, Box, Hdr, IB, KV, T } from '@/ui/d';
import { sheetPanel } from '@/ui/frame';
import { Icon, type IconName } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t, tYarn } from '@/lib/i18n';

type Quote = { taxable: number; gst: number; total: number; cgst: number; sgst: number; igst: number; interState: boolean; gstRate: number | null;
  billTo: { name: string; gstin: string | null }; creditDays: number; reasons: string[]; outstanding: number; creditLimit: number; overdue: number };
/** a delivery option: a firm of the group (accountId) or a delivery party the group has used */
type Addr = { id: number | null; accountId: number | null; name: string; address: string; own: boolean; firm: boolean };
type Placed = { id: number; number: string; status: string; total: number; reasons: string[] };
const shipIdOf = (a: Addr) => a.accountId ?? a.id ?? 0;
const inr = (n: number) => Math.round(n).toLocaleString('en-IN');
const denOf = (name: string) => name.split(' ')[0];
const QUICK_KG = [500, 1000, 2000, 5000];
const STEP_KG = 100;

/** a titled block of the form */
function Sec({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <Txt size={15} w={600}>{t(title)}</Txt>
        {note ? <Txt size={12} color="t3" numberOfLines={1} style={{ flexShrink: 1 }}>{note}</Txt> : null}
      </View>
      {children}
    </View>
  );
}

/** one row of the "who and where" card: tap to change */
function Row({ icon, label, value, sub, onPress, last }: { icon: IconName; label: string; value: string; sub?: string; onPress?: () => void; last?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${t(label)}: ${value}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd }}>
      <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={16} color={c.t2} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={12} color="t3">{t(label)}</Txt>
        <Txt w={500} numberOfLines={1}>{value}</Txt>
        {sub ? <Txt size={12} color="t3" numberOfLines={2}>{sub}</Txt> : null}
      </View>
      {onPress ? <Txt size={13} w={600} color="t2">{t('Change')}</Txt> : null}
    </Pressable>
  );
}

type Option = { key: string; title: string; sub?: string; tag?: string; on: boolean; disabled?: boolean; onPress: () => void };
/** a bottom sheet of choices (one picked) */
function Choose({ visible, title, note, options, onClose }: { visible: boolean; title: string; note?: string; options: Option[]; onClose: () => void }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('Close')} />
        <View style={{ ...sheetPanel, backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingHorizontal: 16, paddingBottom: Math.max(28, ins.bottom + 12), gap: 12, maxHeight: '80%' }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.bd2, alignSelf: 'center' }} />
          <View><Txt size={18} w={600}>{title}</Txt>{note ? <Txt size={12} color="t3">{note}</Txt> : null}</View>
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {options.map((o) => (
              <Pressable key={o.key} disabled={o.disabled} onPress={o.onPress} accessibilityRole="radio" accessibilityState={{ checked: o.on, disabled: o.disabled }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: o.on ? 2 : 1, borderColor: o.on ? c.t1 : c.bd, backgroundColor: o.on ? c.s1 : c.bg, opacity: o.disabled ? 0.5 : 1 }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: o.on ? 5 : 1.5, borderColor: o.on ? c.t1 : c.bd2 }} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt w={600}>{o.title}</Txt>{o.tag ? <T small tone="green" label={o.tag} /> : null}</View>
                  {o.sub ? <Txt size={12} color="t3">{o.sub}</Txt> : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function BookSauda() {
  const { c } = useTheme();
  const p = useLocalSearchParams<{ itemId: string; brandId?: string; grade?: string; qty?: string }>();
  const { account, customer, selectAccount } = useSession();
  const cat = useCatalog();
  const terms = termsOf(cat.data);
  // the list's "valid till" has passed: no saudas until the office publishes the next
  const closed = !!cat.data?.date && !cat.data.open;
  const hit = findDenier(cat.data, Number(p.itemId), brandParam(p.brandId));

  // ---- choices (each starts at the usual one) ----
  const [grade, setGrade] = useState<string | null>(null);
  const [lot, setLot] = useState<string>('ANY');
  // Book again / a usual yarn opens with the quantity booked last time
  const [kgText, setKgText] = useState(() => String(Number(p.qty) > 0 ? Math.round(Number(p.qty)) : 1000));
  const kg = parseInt(kgText.replace(/\D/g, ''), 10) || 0;
  // bill to: any firm of the party group (one owner); a firm with no group bills to itself
  const firms = (customer?.accounts ?? []).filter((a) => (account?.groupId ? a.groupId === account.groupId : a.id === account?.id));
  const [billToId, setBillToId] = useState<number | null>(null);
  const billTo = firms.find((f) => f.id === (billToId ?? account?.id)) ?? account;
  const [shipToId, setShipToId] = useState<number | null>(null);
  const [addrs, setAddrs] = useState<Addr[]>([]);
  // payment: VND (pay in 1 day) at the list rate, Dhara (15 days) at the rate + the day's difference; longer credit
  // takes the Dhara rate and waits for approval. Not chosen: the firm's usual days when Dhara, else VND
  const usual = billTo?.creditDays ?? 0;
  const [days, setDays] = useState<number | null>(null);
  const curDays = days ?? (usual > terms.vndDays ? usual : terms.vndDays);
  const allowed = Math.max(terms.dharaDays, usual);
  const longer = [...new Set([usual, 30, 45, 60, 90])].filter((n) => n > terms.dharaDays).sort((a, b) => a - b);
  // a counter offer and a note: tucked away until asked for
  const [more, setMore] = useState(false);
  const [offerText, setOfferText] = useState('');
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState<null | 'bill' | 'ship' | 'lot' | 'days'>(null);

  // ---- pricing and sending ----
  // the price of exactly what is on screen: a price worked out for earlier choices is not shown
  const [priced, setPriced] = useState<{ key: string; quote: Quote } | null>(null);
  const [qErr, setQErr] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [changed, setChanged] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dup, setDup] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    get<Addr[]>(`/portal/addresses${qs({ accountId: account.id })}`).then(setAddrs, () => setAddrs([]));
  }, [account]);

  const d = hit?.d;
  // the grade it opened with (the one tapped on, else the main one) comes first, so the chosen grade is in view
  const opened = d && p.grade && d.grades[p.grade] ? p.grade : null;
  const grades = hit ? cat.data!.grades.filter((x) => hit.d.grades[x]).sort((a, b) => Number(b === opened) - Number(a === opened)) : [];
  const g = d ? (grade && d.grades[grade] ? grade : grades[0]) : '';
  const cell = d?.grades[g];
  const vnd = cell?.rate ?? 0;
  const termRate = rateForDays(vnd, curDays, cat.data);
  const isDhara = curDays > terms.vndDays;
  const offerNum = parseFloat(offerText);
  const offer = more && offerNum > 0 ? offerNum : null;
  const offerBad = offer !== null && offer >= termRate;
  const rate = offer ?? termRate;
  const lots = cell?.lots ?? [];
  const lotNo = lot !== 'ANY' && lots.some((l) => l.no === lot) ? lot : null;
  const shipId = shipToId ?? billTo?.id ?? 0;
  const ship = addrs.find((a) => shipIdOf(a) === shipId) ?? addrs.find((a) => a.accountId === billTo?.id) ?? addrs[0];
  const kindOf = (a: Addr) => (a.accountId === billTo?.id ? t('Billing firm') : a.firm ? t('Firm of your group') : t('Delivery address'));
  const termName = (n: number) => (n <= terms.vndDays ? t('VND · {n} day', { n }) : n === terms.dharaDays ? t('Dhara · {n} days', { n }) : t('{n} days · Dhara rate', { n }));

  const body = (extra: Record<string, unknown> = {}) => d && ({
    // the rate the customer is looking at: if the office has published another since, nothing is booked
    accountId: billTo?.id, lines: [{ itemId: d.itemId, brandId: d.brandId, grade: g, lotNo, qty: kg, rate: offer && !offerBad ? offer : null, seenRate: termRate }],
    remark: note.trim() || null, shipToId: shipId && shipId !== billTo?.id ? shipId : null, creditDays: curDays, ...extra
  });
  // priced again as the customer changes anything (a short pause while typing kg)
  const key = d ? `${d.itemId}|${d.brandId}|${g}|${lotNo}|${kg}|${offer && !offerBad ? offer : ''}|${vnd}|${billTo?.id}|${shipId}|${curDays}|${dharaExtraOf(cat.data)}` : '';
  const rateChanged = (e: unknown) => {
    if (!(e instanceof ApiError) || e.code !== 'RATE_CHANGED') return false;
    const all = (e.details as { changed?: { item: string; grade: string | null; was: number; now: number }[] } | undefined)?.changed ?? [];
    // said in the chosen language, from the figures the server sent; the screen takes the new rate from the new list
    setChanged(all.length ? all.map((x) => t('Rate of {item} changed from ₹ {was} to ₹ {now}', { item: [x.item, x.grade].filter(Boolean).join(' '), was: x.was.toFixed(2), now: x.now.toFixed(2) })).join('; ') : e.message);
    void loadCatalog(true).then(() => cat.reload());
    return true;
  };
  const quote = priced && priced.key === key ? priced.quote : null;
  useEffect(() => {
    if (!d || kg <= 0 || offerBad || closed) return;
    let alive = true;
    const h = setTimeout(() => {
      post<Quote>('/portal/quote', body()).then((q) => { if (alive) { setPriced({ key, quote: q }); setQErr(null); } }, (e) => { if (alive && !rateChanged(e)) setQErr(e instanceof ApiError ? e : new ApiError(0, String(e))); });
    }, 350);
    return () => { alive = false; clearTimeout(h); };
  }, [key, attempt, closed]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hit || !d || !cell) {
    return <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /></Hdr>}>{cat.loading ? <Loading /> : cat.error ? <ErrorView error={cat.error} onRetry={cat.reload} /> : <Txt color="t3">{t('This yarn is not in today\'s rates.')}</Txt>}</Page>;
  }
  const { co } = hit;
  const ch = cell.change;
  const estimate = kg * rate;
  const den = denOf(d.name);
  const cmp = (cat.data?.companies ?? []).flatMap((x) => x.deniers.filter((y) => denOf(y.name) === den).map((y) => ({ co: x.name, me: y.itemId === d.itemId && y.brandId === d.brandId, itemId: y.itemId, brandId: y.brandId, t: y.lustre ?? y.type.split(' · ')[0], cell: y.grades[g] })));
  const canSend = kg > 0 && !offerBad && !closed && !!quote && !busy;

  const send = async (confirmDuplicate?: boolean) => {
    setBusy(true); setError(null);
    try {
      const r = await post<Placed>('/portal/orders', body(confirmDuplicate ? { confirmDuplicate: true } : {}));
      setDup(null); setAsking(false);
      sauda.set({ itemId: d.itemId, brandId: d.brandId, company: co.name, denier: d.name, type: d.type, grade: g, lot: lotNo, qty: kg, listRate: vnd, rate: termRate,
        creditDays: curDays, term: isDhara ? 'DHARA' : 'VND', offer: offer && !offerBad ? offer : null, gstRate: d.gstRate, note: note.trim(), shipToId: shipId, billTo: billTo?.name ?? '' });
      // booked for another firm of the group: the app goes over to that firm, where the sauda is
      if (billTo && billTo.id !== account?.id) await selectAccount(billTo.id);
      router.dismissAll();
      router.push({ pathname: '/customer/sent', params: { id: String(r.id), number: r.number, status: r.status, total: String(r.total) } });
    } catch (e) {
      setAsking(false);
      if (rateChanged(e)) return;
      const m = e instanceof ApiError ? e.message : t('Could not send the sauda. Please try again.');
      if (m.startsWith('DUPLICATE:')) {
        // the server names the sauda placed a few minutes ago: asked in the chosen language
        const no = /\(([^)]+)\)/.exec(m)?.[1];
        setDup(no ? t('You placed the same order ({no}) a few minutes ago. Place it again?', { no }) : t(m.slice(10)));
      } else setError(m);
    } finally { setBusy(false); }
  };

  const summary = [
    `${inr(kg)} kg · ${d.name} · ${g}${lotNo ? ` · ${t('Lot {no}', { no: lotNo })}` : ''}`,
    `${termName(curDays)} · ₹ ${rate.toFixed(2)}/kg${offer ? ` (${t('your offer')})` : ''}`,
    `${t('Bill to')}: ${billTo?.name ?? ''}`,
    ship && shipIdOf(ship) !== billTo?.id ? `${t('Deliver to')}: ${ship.name}` : '',
    quote ? `${t('Estimated total')}: ₹ ${amt2(quote.total)}` : ''
  ].filter(Boolean).join('\n');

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
        <>
          {/* told before sending, not after: sales checks these before confirming */}
          {quote && (quote.overdue > 0.5 || quote.reasons.includes('Over credit limit')) ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
              <Notice tone="orange" icon="info" text={[
                quote.reasons.includes('Over credit limit') ? t('This sauda takes you over your credit limit of {limit} (now {due} due)', { limit: rupees(quote.creditLimit), due: rupees(quote.outstanding) }) : '',
                quote.overdue > 0.5 ? t('{amount} is overdue', { amount: rupees(quote.overdue) }) : ''
              ].filter(Boolean).join(t(' and ')) + t('. Sales will check before confirming — paying the overdue bills gets it confirmed sooner.')} />
            </View>
          ) : null}
          {changed ? <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Notice tone="orange" icon="alert" text={`${changed}. ${t('The total below is at the new rate — send again to book.')}`} /></View> : null}
          {error ? <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Notice tone="red" icon="alert" text={error} /></View> : null}
          <Bar>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt size={12} color="t3" numberOfLines={1}>{inr(kg)} kg × ₹ {rate.toFixed(2)} + GST</Txt>
              <Txt size={20} lh={26} w={600} num>{quote ? rupees(quote.total) : kg > 0 ? `≈ ${rupees(estimate)}` : '—'}</Txt>
            </View>
            <Button large primary title={t(closed ? 'Rates updating' : 'Send sauda')} disabled={!canSend} loading={busy} onPress={() => setAsking(true)} style={{ flex: 1.2 }} />
          </Bar>
        </>
      }
      gap={20}>
      {closed ? <Notice tone="orange" icon="info" text={t('Today\'s rates are being updated. You can book as soon as the new rates are out.')} /> : null}

      {/* 1 · grade (one grade: just named) */}
      {grades.length > 1 ? (
        <Sec title="Grade" note={grades.length > 3 ? t('scroll for more') : undefined}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
            {grades.map((x) => {
              const on = x === g;
              return (
                <Pressable key={x} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${x}, ₹ ${d.grades[x].rate.toFixed(2)}`} onPress={() => { setGrade(x); setLot('ANY'); }}
                  style={{ minWidth: 84, gap: 1, paddingVertical: on ? 8 : 9, paddingHorizontal: on ? 11 : 12, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
                  <Txt size={13} w={600}>{x}</Txt>
                  <Txt size={14} w={600} num>₹ {d.grades[x].rate.toFixed(2)}</Txt>
                </Pressable>
              );
            })}
          </ScrollView>
        </Sec>
      ) : null}

      {/* 2 · quantity: the one thing to type */}
      <Sec title="Quantity" note={t('Final bill on net weight')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => setKgText(String(Math.max(0, kg - STEP_KG)))} accessibilityRole="button" accessibilityLabel={t('{n} kg less', { n: STEP_KG })} hitSlop={4}
            style={{ width: 52, height: 56, borderRadius: 12, borderWidth: 1, borderColor: c.bd, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="minus" size={20} />
          </Pressable>
          <View style={{ flex: 1, height: 56, borderRadius: 12, borderWidth: 2, borderColor: kg > 0 ? c.t1 : c.hot, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 }}>
            <TextInput value={kgText} onChangeText={(v) => setKgText(v.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" inputMode="numeric" selectTextOnFocus accessibilityLabel={t('Quantity in kg')}
              style={{ flex: 1, minWidth: 0, fontSize: 24, color: c.t1, fontFamily: weight(600), textAlign: 'center', outlineStyle: 'none' } as object} />
            <Txt size={15} w={500} color="t3">kg</Txt>
          </View>
          <Pressable onPress={() => setKgText(String(kg + STEP_KG))} accessibilityRole="button" accessibilityLabel={t('{n} kg more', { n: STEP_KG })} hitSlop={4}
            style={{ width: 52, height: 56, borderRadius: 12, borderWidth: 1, borderColor: c.bd, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={20} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {QUICK_KG.map((k) => {
            const on = k === kg;
            return (
              <Pressable key={k} onPress={() => setKgText(String(k))} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flex: 1, height: 38, borderRadius: 10, borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.t1 : c.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Txt size={13} w={600} num style={{ color: on ? c.bg : c.t2 }} numberOfLines={1} adjustsFontSizeToFit>{inr(k)}</Txt>
              </Pressable>
            );
          })}
        </View>
      </Sec>

      {/* 3 · payment: the rate goes with it */}
      <Sec title="Payment" note={t('Dhara is ₹ {x} a kg more', { x: dharaExtraOf(cat.data).toFixed(2) })}>
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
          {[{ n: terms.vndDays, name: t('VND'), sub: t('Pay in {n} day', { n: terms.vndDays }), r: vnd }, { n: terms.dharaDays, name: t('Dhara'), sub: t('{n} days', { n: terms.dharaDays }), r: rateForDays(vnd, terms.dharaDays, cat.data) }].map((o) => {
            // longer credit is still the Dhara rate: the Dhara card stays chosen
            const on = o.n === terms.vndDays ? !isDhara : isDhara;
            return (
              <Pressable key={o.n} onPress={() => setDays(o.n)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${o.name}, ${o.sub}, ₹ ${o.r.toFixed(2)}`}
                style={{ flex: 1, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, borderRadius: 12, paddingVertical: on ? 10 : 11, paddingHorizontal: on ? 11 : 12, gap: 2, backgroundColor: on ? c.s1 : c.bg }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Txt size={14} w={600}>{o.name}</Txt>
                  <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: on ? 5 : 1.5, borderColor: on ? c.t1 : c.bd2 }} />
                </View>
                <Txt size={12} color="t3">{o.sub}</Txt>
                <Txt size={18} w={600} num>₹ {o.r.toFixed(2)}<Txt size={12} color="t3">/kg</Txt></Txt>
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => setSheet('days')} hitSlop={6} accessibilityRole="button">
          <Txt size={13} w={500} color={isDhara && curDays > allowed ? 'hot' : 't2'}>
            {isDhara && curDays !== terms.dharaDays ? `${t('{n} days credit at the Dhara rate', { n: curDays })}${curDays > allowed ? ` · ${t('sales will confirm')}` : ''} · ` : ''}
            <Txt size={13} w={600} style={{ textDecorationLine: 'underline' }}>{t(isDhara && curDays !== terms.dharaDays ? 'Change' : 'Need more days?')}</Txt>
          </Txt>
        </Pressable>
      </Sec>

      {/* 4 · who and where: the usual ones already chosen */}
      <Box gap={0} pad={[2, 14]}>
        <Row icon="file" label="Bill to" value={billTo?.name ?? ''} sub={quote?.billTo.gstin ? `GSTIN ${quote.billTo.gstin}` : undefined} onPress={firms.length > 1 ? () => setSheet('bill') : undefined} />
        <Row icon="pin" label="Deliver to" value={ship ? ship.name : '…'} sub={ship ? [kindOf(ship), ship.address].filter(Boolean).join(' · ') : undefined} onPress={addrs.length > 1 ? () => setSheet('ship') : undefined} />
        <Row icon="yarn" label="Lot" value={lotNo ? t('Lot {no}', { no: lotNo }) : t(lots.length ? 'Any lot' : 'Lot allotted by office')}
          sub={lotNo ? undefined : t('Office picks the lot · same grade and rate')} onPress={lots.length ? () => setSheet('lot') : undefined} last />
      </Box>

      {/* 5 · a counter offer or a note, only when wanted */}
      {!more ? (
        <Pressable onPress={() => setMore(true)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
          <Icon name="plus" size={16} color={c.t2} />
          <Txt w={500} color="t2">{t('Counter offer or note for sales')}</Txt>
        </Pressable>
      ) : (
        <Box gap={10}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt w={600}>{t('Your rate (optional)')}</Txt>
            <Pressable onPress={() => { setMore(false); setOfferText(''); setNote(''); }} hitSlop={8}><Txt size={13} color="t3">{t('Remove')}</Txt></Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: c.s2, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: offerBad ? c.hot : 'transparent' }}>
              <Txt color="t3">₹ </Txt>
              <TextInput value={offerText} onChangeText={(v) => setOfferText(v.replace(/[^0-9.]/g, ''))} placeholder={termRate.toFixed(2)} placeholderTextColor={c.t3} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Your rate per kg')}
                style={{ flex: 1, minWidth: 0, fontSize: 15, color: c.t1, fontFamily: weight(600), outlineStyle: 'none' } as object} />
              <Txt color="t3">/kg</Txt>
            </View>
            {[0.25, 0.5, 1].map((x) => (
              <Pressable key={x} onPress={() => setOfferText((termRate - x).toFixed(2))} style={{ height: 44, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: c.bd, alignItems: 'center', justifyContent: 'center' }}>
                <Txt size={13} num>−{x}</Txt>
              </Pressable>
            ))}
          </View>
          <Txt size={12} lh={17} style={{ color: offerBad ? c.hot : '#C2410C' }}>{offerBad ? t('Your rate must be below ₹ {rate}', { rate: termRate.toFixed(2) }) : offer ? t('Sales confirms your rate. If not accepted, we\'ll call you before booking.') : t('Leave empty to book at ₹ {rate}', { rate: termRate.toFixed(2) })}</Txt>
          <TextInput value={note} onChangeText={(v) => setNote(v.slice(0, 180))} placeholder={t('Note for sales team (optional)')} placeholderTextColor={c.t3} accessibilityLabel={t('Note for sales team')}
            style={{ height: 44, borderRadius: 10, backgroundColor: c.s2, paddingHorizontal: 12, fontSize: 15, color: c.t1, fontFamily: weight(400), outlineStyle: 'none' } as object} />
        </Box>
      )}

      {/* 6 · the price, worked out by the office's own books */}
      {kg > 0 && !offerBad && !closed ? (qErr ? <ErrorView error={qErr} onRetry={() => { setQErr(null); setAttempt((n) => n + 1); }} /> : (
        <Box gap={8}>
          <KV k={`${t('Taxable')} · ${inr(kg)} kg × ₹ ${rate.toFixed(2)}`} v={quote ? amt2(quote.taxable) : '…'} />
          {quote ? (quote.interState
            ? <KV k={`IGST ${quote.gstRate ?? ''}%`} v={amt2(quote.igst)} />
            : <><KV k={`CGST ${quote.gstRate ? quote.gstRate / 2 : ''}%`} v={amt2(quote.cgst)} /><KV k={`SGST ${quote.gstRate ? quote.gstRate / 2 : ''}%`} v={amt2(quote.sgst)} /></>) : null}
          <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 8 }}><KV k={t('Estimated total')} v={quote ? `₹ ${amt2(quote.total)}` : '…'} bold /></View>
          <Txt size={12} color="t3">{t('Final sale bill on actual net weight · freight, if any, on sale bill')}</Txt>
        </Box>
      )) : null}

      {/* the same denier at the other companies: one tap to switch */}
      {cmp.length > 1 ? (
        <Sec title={t('{yarn} at all companies', { yarn: den })} note={t('{g} rate', { g })}>
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, overflow: 'hidden' }}>
            {cmp.map((r, i) => (
              <Pressable key={r.co + i} disabled={r.me || !r.cell} onPress={() => router.replace({ pathname: '/customer/denier', params: { ...denierParams(r, g), qty: String(kg || '') } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.bd, backgroundColor: r.me ? c.s1 : c.bg }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={15} lh={20} w={r.me ? 700 : 600} numberOfLines={1}>{r.co}</Txt>
                  <Txt size={12} lh={16} w={500} color="t3" numberOfLines={1}>{r.me ? t('This yarn') : r.t}</Txt>
                </View>
                {r.cell ? <Txt size={16} lh={22} w={600} num>₹ {r.cell.rate.toFixed(2)}</Txt> : <Txt size={13} color="t3">{t('Not in {g}', { g })}</Txt>}
              </Pressable>
            ))}
          </View>
        </Sec>
      ) : null}

      <Choose visible={sheet === 'bill'} title={t('Bill to')} note={t('Firms of {group}', { group: account?.groupName ?? '' })} onClose={() => setSheet(null)}
        options={firms.map((f) => {
          const held = f.status === 'ON_HOLD';
          return { key: String(f.id), title: f.name, sub: held ? t('On hold: no new saudas. Please call the office.') : [f.gstin ? `GSTIN ${f.gstin}` : null, f.city].filter(Boolean).join(' · '),
            on: f.id === billTo?.id, disabled: held, onPress: () => { setBillToId(f.id); setShipToId(null); setDays(null); setSheet(null); } };
        })} />
      <Choose visible={sheet === 'ship'} title={t('Deliver to')} onClose={() => setSheet(null)}
        options={[...addrs].sort((x, y) => Number(y.accountId === billTo?.id) - Number(x.accountId === billTo?.id) || Number(y.firm) - Number(x.firm)).map((a) => ({ key: String(shipIdOf(a)), title: a.name, sub: [kindOf(a), a.address].filter(Boolean).join(' · '),
          on: shipIdOf(a) === shipId, onPress: () => { setShipToId(shipIdOf(a)); setSheet(null); } }))} />
      <Choose visible={sheet === 'lot'} title={t('Lot')} note={t('Grade {g} · ₹ {rate}/kg', { g, rate: termRate.toFixed(2) })} onClose={() => setSheet(null)}
        options={[{ key: 'ANY', title: t('Any lot'), sub: t('Office picks the lot · same grade and rate'), on: !lotNo, onPress: () => { setLot('ANY'); setSheet(null); } },
          ...lots.map((l) => ({ key: l.no, title: t('Lot {no}', { no: l.no }), tag: l.ageDays <= 10 ? t('Fresh') : undefined, on: lotNo === l.no, onPress: () => { setLot(l.no); setSheet(null); } }))]} />
      <Choose visible={sheet === 'days'} title={t('Payment')} note={t('VND: pay in {a} day · Dhara: {b} days, ₹ {x} more a kg', { a: terms.vndDays, b: terms.dharaDays, x: dharaExtraOf(cat.data).toFixed(2) })} onClose={() => setSheet(null)}
        options={[terms.vndDays, terms.dharaDays, ...longer].map((n) => ({ key: String(n), title: termName(n),
          sub: `₹ ${rateForDays(vnd, n, cat.data).toFixed(2)}/kg${n > allowed ? ` · ${t('sales will confirm')}` : n === usual && n > terms.vndDays ? ` · ${t('Your usual credit')}` : ''}`,
          on: curDays === n, onPress: () => { setDays(n); setSheet(null); } }))} />
      <ConfirmSheet visible={asking} title={t('Send this sauda?')} text={summary} confirm={t('Send sauda')} busy={busy} onConfirm={() => void send()} onClose={() => setAsking(false)} />
      <ConfirmSheet visible={!!dup} title={t('Send it again?')} text={dup ?? ''} confirm={t('Send again')} busy={busy} onConfirm={() => void send(true)} onClose={() => setDup(null)} />
    </Page>
  );
}
