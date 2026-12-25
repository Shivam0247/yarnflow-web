/** Customer app · Confirm sauda (design: Confirm) — priced by the ERP, then sent as a Sales Order waiting for approval */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, get, post, qs } from '@/lib/api';
import { amt2, initials, rupees } from '@/lib/format';
import { loadCatalog, rateForDays, termsOf, useCatalog, dharaExtraOf } from '@/lib/catalog';
import { sauda, useSauda } from '@/lib/sauda';
import { useSession } from '@/lib/session';
import { sheetPanel } from '@/ui/frame';
import { useTheme, weight } from '@/theme';
import { Bar, Box, Hdr, IB, KV, Lg, T } from '@/ui/d';
import { Icon, type IconName } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t, tYarn } from '@/lib/i18n';

type Quote = { taxable: number; gst: number; total: number; cgst: number; sgst: number; igst: number; interState: boolean; gstRate: number | null; billTo: { name: string; gstin: string | null }; creditDays: number; usualCreditDays?: number; term?: 'VND' | 'DHARA'; dharaExtra?: number; reasons: string[]; outstanding: number; creditLimit: number; overdue: number };
/** a delivery option: a firm of the group (accountId) or a delivery party the group has used */
type Addr = { id: number | null; accountId: number | null; name: string; address: string; own: boolean; firm: boolean };
const shipIdOf = (a: Addr) => a.accountId ?? a.id ?? 0;
export type Placed = { id: number; number: string; status: string; total: number; reasons: string[] };

function Ln({ icon, label, value, sub, onPress, right, last }: { icon: IconName; label: string; value: string; sub?: string; onPress?: () => void; right?: IconName; last?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd }}>
      <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={16} color={c.t2} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={12} color="t3">{t(label)}</Txt>
        <Txt w={500}>{value}</Txt>
        {sub ? <Txt size={12} color="t3">{t(sub)}</Txt> : null}
      </View>
      {right ? <Icon name={right} size={16} color={c.t3} /> : null}
    </Pressable>
  );
}

type Option = { key: string; title: string; sub?: string; on: boolean; disabled?: boolean; onPress: () => void };
/** a bottom sheet of choices (one picked) */
function Sheet({ visible, title, note, options, onClose }: { visible: boolean; title: string; note?: string; options: Option[]; onClose: () => void }) {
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
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: o.on ? c.t1 : c.bd, backgroundColor: o.on ? c.s1 : c.bg, opacity: o.disabled ? 0.5 : 1 }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: o.on ? 5 : 1.5, borderColor: o.on ? c.t1 : c.bd2 }} />
                <View style={{ flex: 1 }}><Txt w={600}>{o.title}</Txt>{o.sub ? <Txt size={12} color="t3">{o.sub}</Txt> : null}</View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function Confirm() {
  const { c } = useTheme();
  const { account, customer, selectAccount } = useSession();
  const d = useSauda();
  // bill to: any firm of the same party group (one owner); a firm with no group bills to itself
  const firms = (customer?.accounts ?? []).filter((a) => (account?.groupId ? a.groupId === account.groupId : a.id === account?.id));
  const [billToId, setBillToId] = useState<number | null>(null);
  const billTo = firms.find((f) => f.id === (billToId ?? account?.id)) ?? account;
  const [pickBill, setPickBill] = useState(false);
  // payment terms: VND (pay in 1 day) at the list rate, Dhara (15 days) at the rate + the day's difference; longer
  // credit takes the Dhara rate and waits for approval. Not chosen: the firm's usual days when Dhara, else VND
  const cat = useCatalog().data;
  const terms = termsOf(cat);
  const usual = billTo?.creditDays ?? 0;
  const [days, setDays] = useState<number | null>(null);
  const curDays = days ?? (usual > terms.vndDays ? usual : terms.vndDays);
  const allowed = Math.max(terms.dharaDays, usual);
  const [pickDays, setPickDays] = useState(false);
  const longer = [...new Set([usual, 30, 45, 60, 90])].filter((n) => n > terms.dharaDays).sort((a, b) => a - b);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<ApiError | null>(null);
  const [addrs, setAddrs] = useState<Addr[]>([]);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dup, setDup] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const body = (extra: Record<string, unknown> = {}) => d && ({
    // the list rate the customer is looking at: if the office has published another since, nothing is booked
    accountId: billTo?.id, lines: [{ itemId: d.itemId, brandId: d.brandId, grade: d.grade, lotNo: d.lot, qty: d.qty, rate: d.offer, seenRate: rateForDays(d.listRate, curDays, cat) }],
    // the billing firm's own address is the default (none sent)
    remark: d.note.trim() || null, shipToId: d.shipToId && d.shipToId !== billTo?.id ? d.shipToId : null,
    creditDays: curDays, ...extra
  });
  const key = d ? `${d.itemId}|${d.grade}|${d.lot}|${d.qty}|${d.offer}|${d.listRate}|${billTo?.id}|${curDays}|${dharaExtraOf(cat)}` : '';
  // the office published new rates while this was open: take the new rate, say what changed, price again
  const [changed, setChanged] = useState<string | null>(null);
  const rateChanged = (e: unknown) => {
    if (!(e instanceof ApiError) || e.code !== 'RATE_CHANGED') return false;
    const all = (e.details as { changed?: { itemId: number; item: string; grade: string | null; was: number; now: number }[] } | undefined)?.changed ?? [];
    const ch = all.find((x) => x.itemId === d?.itemId);
    // the server says the rate of the chosen term: the draft keeps the VND rate
    if (ch) sauda.patch({ listRate: curDays > terms.vndDays ? Math.round((ch.now - dharaExtraOf(cat)) * 100) / 100 : ch.now });
    // said in the chosen language, from the figures the server sent
    setChanged(all.length ? all.map((x) => t('Rate of {item} changed from ₹ {was} to ₹ {now}', { item: [x.item, x.grade].filter(Boolean).join(' '), was: x.was.toFixed(2), now: x.now.toFixed(2) })).join('; ') : e.message);
    void loadCatalog(true);
    return true;
  };
  useEffect(() => {
    if (!d) return;
    let alive = true;
    post<Quote>('/portal/quote', body()).then((q) => { if (alive) { setQuote(q); setQErr(null); } }, (e) => { if (alive && !rateChanged(e)) setQErr(e instanceof ApiError ? e : new ApiError(0, String(e))); });
    return () => { alive = false; };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!account) return;
    get<Addr[]>(`/portal/addresses${qs({ accountId: account.id })}`).then(setAddrs, () => setAddrs([]));
  }, [account]);

  if (!d) return <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /></Hdr>}><Txt color="t3">{t('Choose a yarn from Yarn rates first.')}</Txt></Page>;
  const termRate = rateForDays(d.listRate, curDays, cat);
  const rate = d.offer && d.offer > 0 ? d.offer : termRate;
  const isDhara = curDays > terms.vndDays;
  const vndRate = d.listRate, dharaRate = rateForDays(d.listRate, terms.dharaDays, cat);
  const termName = (n: number) => (n <= terms.vndDays ? t('VND · {n} day', { n }) : n === terms.dharaDays ? t('Dhara · {n} days', { n }) : t('{n} days · Dhara rate', { n }));
  const shipId = d.shipToId ?? billTo?.id ?? 0;
  const ship = addrs.find((a) => shipIdOf(a) === shipId) ?? addrs.find((a) => a.accountId === billTo?.id) ?? addrs[0];
  const kindOf = (a: Addr) => (a.accountId === billTo?.id ? t('Billing firm') : a.firm ? t('Firm of your group') : t('Delivery address'));

  const send = async (confirmDuplicate?: boolean) => {
    setBusy(true); setError(null);
    try {
      const r = await post<Placed>('/portal/orders', body(confirmDuplicate ? { confirmDuplicate: true } : {}));
      setDup(null);
      // booked for another firm of the group: the app goes over to that firm, where the sauda is
      if (billTo && billTo.id !== account?.id) await selectAccount(billTo.id);
      router.dismissAll();
      router.push({ pathname: '/customer/sent', params: { id: String(r.id), number: r.number, status: r.status, total: String(r.total) } });
    } catch (e) {
      const m = e instanceof ApiError ? e.message : t('Could not send the sauda. Please try again.');
      if (rateChanged(e)) return;
      if (m.startsWith('DUPLICATE:')) {
        // the server names the sauda placed a few minutes ago: asked in the chosen language
        const no = /\(([^)]+)\)/.exec(m)?.[1];
        setDup(no ? t('You placed the same order ({no}) a few minutes ago. Place it again?', { no }) : t(m.slice(10)));
      } else setError(m);
    } finally { setBusy(false); }
  };

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} onPress={() => router.back()} />
          <View><Txt size={17} w={600}>{t('Confirm sauda')}</Txt><Txt size={12} color="t3">{t('One company · one denier')}</Txt></View>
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
            <View style={{ flex: 1 }}>
              <Txt size={12} color="t3">{t('Sauda total')}</Txt>
              <Txt size={20} lh={26} w={600} num>{quote ? rupees(quote.total) : '…'}</Txt>
            </View>
            <Button large primary title={t('Send sauda')} loading={busy} disabled={!quote} onPress={() => void send()} style={{ flex: 1.3 }} />
          </Bar>
        </>
      }
      gap={12}>
      <Box gap={10}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Lg text={initials(d.company)} size={36} />
          <View style={{ flex: 1 }}>
            <Txt size={12} color="t3">{d.company}</Txt>
            <Txt size={17} w={600}>{d.denier} · {tYarn(d.type.split(' · ')[0].toLowerCase())}</Txt>
          </View>
          <Pressable onPress={() => router.back()} hitSlop={8}><Txt size={13} w={500} style={{ textDecorationLine: 'underline' }}>{t('Change')}</Txt></Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[[t('Grade'), d.grade], [t('Lot'), d.lot ?? t('Any')], [t('Quantity'), `${d.qty.toLocaleString('en-IN')} kg`]].map(([k, v]) => (
            <View key={k} style={{ flex: 1, backgroundColor: c.s1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 }}>
              <Txt size={12} color="t3">{k}</Txt><Txt w={600} num>{v}</Txt>
            </View>
          ))}
        </View>
      </Box>

      <Box gap={10}>
        {/* payment term: the rate goes with it */}
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
          {[{ n: terms.vndDays, name: t('VND'), sub: t('Pay in {n} day', { n: terms.vndDays }), r: vndRate }, { n: terms.dharaDays, name: t('Dhara'), sub: t('{n} days', { n: terms.dharaDays }), r: dharaRate }].map((o) => {
            // longer credit is still the Dhara rate: the Dhara card stays chosen, the days shown under the cards
            const on = o.n === terms.vndDays ? !isDhara : isDhara;
            return (
              <Pressable key={o.n} onPress={() => setDays(o.n)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${o.name}, ${o.sub}, ₹ ${o.r.toFixed(2)}`}
                style={{ flex: 1, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, borderRadius: 12, paddingVertical: on ? 9 : 10, paddingHorizontal: on ? 11 : 12, gap: 2, backgroundColor: on ? c.s1 : c.bg }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Txt size={13} w={600}>{o.name}</Txt>
                  <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: on ? 5 : 1.5, borderColor: on ? c.t1 : c.bd2 }} />
                </View>
                <Txt size={11} color="t3">{o.sub}</Txt>
                <Txt size={16} w={600} num>₹ {o.r.toFixed(2)}<Txt size={11} color="t3">/kg</Txt></Txt>
              </Pressable>
            );
          })}
        </View>
        {isDhara && curDays !== terms.dharaDays ? <Txt size={12} color={curDays > allowed ? 'hot' : 't2'}>{t('{n} days credit at the Dhara rate', { n: curDays })}{curDays > allowed ? ` · ${t('sales will confirm')}` : ''}</Txt> : null}
        {d.offer ? (
          <>
            <KV k={`${t('List rate')} · ${d.grade}`} v={`₹ ${termRate.toFixed(2)}/kg`} strike tone="t3" />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Txt w={600}>{t('Your counter offer')}</Txt><Txt size={17} w={600} num>₹ {d.offer.toFixed(2)}/kg</Txt>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <T tone="orange" label={t('Needs rate approval')} />
              <Txt size={12} lh={17} color="t3" style={{ flex: 1 }}>{t('Sales confirms within 30 min. If not accepted, we call you before booking.')}</Txt>
            </View>
          </>
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt w={600}>{t('Rate')} · {d.grade} · {t(isDhara ? 'Dhara' : 'VND')}</Txt><Txt size={17} w={600} num>₹ {termRate.toFixed(2)}/kg</Txt>
          </View>
        )}
      </Box>

      <Box gap={0} pad={[4, 16]}>
        <Ln icon="file" label="Bill to" value={billTo?.name ?? ''} sub={quote?.billTo.gstin ? `GSTIN ${quote.billTo.gstin}` : undefined}
          right={firms.length > 1 ? 'right' : undefined} onPress={firms.length > 1 ? () => setPickBill(true) : undefined} />
        <Ln icon="pin" label="Deliver to" value={ship ? ship.name : '…'} sub={ship ? [kindOf(ship), ship.address].filter(Boolean).join(' · ') : undefined}
          right={addrs.length > 1 ? 'right' : undefined} onPress={addrs.length > 1 ? () => setPick(true) : undefined} />
        <Ln icon="wallet" label="Payment" value={termName(curDays)}
          sub={curDays > allowed ? t('More than {n} days · sales will confirm', { n: allowed }) : t('Days to pay after the bill')}
          right="right" onPress={() => setPickDays(true)} />
        <Ln icon="truck" label="Dispatch & transport" value={t('Arranged by {name}', { name: account?.companyName ?? t('us') })} sub="Transporter shows after e-way bill" right="lock" last />
      </Box>

      {qErr ? <ErrorView error={qErr} onRetry={() => { setQErr(null); setAttempt((n) => n + 1); }} /> : !quote ? <Loading label={t('Pricing your sauda…')} /> : (
        <Box gap={10}>
          <KV k={`${t('Taxable')} · ${d.qty.toLocaleString('en-IN')} kg × ₹ ${rate.toFixed(2)}`} v={amt2(quote.taxable)} />
          {quote.interState
            ? <KV k={`IGST ${quote.gstRate ?? ''}%`} v={amt2(quote.igst)} />
            : <><KV k={`CGST ${quote.gstRate ? quote.gstRate / 2 : ''}%`} v={amt2(quote.cgst)} /><KV k={`SGST ${quote.gstRate ? quote.gstRate / 2 : ''}%`} v={amt2(quote.sgst)} /></>}
          <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}><KV k={t('Estimated total')} v={`₹ ${amt2(quote.total)}`} bold /></View>
          <Txt size={12} color="t3">{t('Final sale bill on actual net weight · freight, if any, on sale bill')}{quote.creditDays ? ` · ${t('{n} days credit', { n: quote.creditDays })}` : ''}</Txt>
        </Box>
      )}

      <View style={{ gap: 6 }}>
        <Txt size={13} color="t3">{t('Note for sales team')}</Txt>
        <TextInput value={d.note} onChangeText={(t) => sauda.patch({ note: t.slice(0, 180) })} placeholder={t('Optional')} placeholderTextColor={c.t3}
          style={{ height: 44, borderRadius: 10, backgroundColor: c.s2, paddingHorizontal: 12, fontSize: 15, color: c.t1, fontFamily: weight(400), outlineStyle: 'none' } as object} />
      </View>

      <Sheet visible={pickBill} title={t('Bill to')} note={t('Firms of {group}', { group: account?.groupName ?? '' })} onClose={() => setPickBill(false)}
        options={firms.map((f) => {
          const held = f.status === 'ON_HOLD';
          return { key: String(f.id), title: f.name, sub: held ? t('On hold: no new saudas. Please call the office.') : [f.gstin ? `GSTIN ${f.gstin}` : null, f.city].filter(Boolean).join(' · '),
            on: f.id === billTo?.id, disabled: held, onPress: () => { setBillToId(f.id); setPickBill(false); } };
        })} />
      <Sheet visible={pickDays} title={t('Payment')} note={t('VND: pay in {a} day · Dhara: {b} days, ₹ {x} more a kg', { a: terms.vndDays, b: terms.dharaDays, x: dharaExtraOf(cat).toFixed(2) })} onClose={() => setPickDays(false)}
        options={[terms.vndDays, terms.dharaDays, ...longer].map((n) => ({ key: String(n), title: termName(n),
          sub: `₹ ${rateForDays(d.listRate, n, cat).toFixed(2)}/kg${n > allowed ? ` · ${t('sales will confirm')}` : n === usual && n > terms.vndDays ? ` · ${t('Your usual credit')}` : ''}`,
          on: curDays === n, onPress: () => { setDays(n); setPickDays(false); } }))} />
      <Sheet visible={pick} title={t('Deliver to')} onClose={() => setPick(false)}
        options={[...addrs].sort((x, y) => Number(y.accountId === billTo?.id) - Number(x.accountId === billTo?.id) || Number(y.firm) - Number(x.firm)).map((a) => ({ key: String(shipIdOf(a)), title: a.name, sub: [kindOf(a), a.address].filter(Boolean).join(' · '),
          on: shipIdOf(a) === shipId, onPress: () => { sauda.patch({ shipToId: shipIdOf(a) }); setPick(false); } }))} />
      <ConfirmSheet visible={!!dup} title={t('Send it again?')} text={dup ?? ''} confirm={t('Send again')} busy={busy} onConfirm={() => void send(true)} onClose={() => setDup(null)} />
    </Page>
  );
}
