/**
 * Sales app · Book a sauda for a party: choose the party, add items from today's rates, kg and rate, book.
 * It becomes a Sales Order in the ERP under the normal rules (credit limit / rate offers → waiting for approval).
 */
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { basket, lineKey, useBasket } from '@/lib/basket';
import { initials, kg, rate, rupees } from '@/lib/format';
import type { PartyRow, RateList } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Button, Field, Initials, Input, Row, SearchBox, Txt } from '@/ui/kit';
import { BackHeader, Empty, Footer, Loading, Notice, Page } from '@/ui/layout';
import { basketTotals, OrderLineEditor } from '@/ui/OrderBuilder';
import { Seg } from '@/ui/d';
import { t } from '@/lib/i18n';

function PartyPicker({ onPicked }: { onPicked: () => void }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading } = useApi<PartyRow[]>(`/sales-app/parties${qs({ q: term, limit: 50 })}`);
  return (
    <View style={{ gap: 10 }}>
      <Txt size={15} w={600}>{t('Party')}</Txt>
      <SearchBox value={q} onChangeText={setQ} placeholder={t('Search party')} autoFocus />
      {loading && !data ? <Loading /> : (
        <View>
          {(data ?? []).map((p, i, a) => (
            <Row key={p.id} last={i === a.length - 1} onPress={() => { basket.setParty(p.id, p.name); onPicked(); }}>
              <Initials text={initials(p.name)} />
              <View style={{ flex: 1, minWidth: 0 }}><Txt w={500} numberOfLines={1}>{p.name}</Txt><Txt size={12} color="t3">{p.city ?? ' '}</Txt></View>
              <Txt size={13} color="t2" num>{rupees(p.balance)}</Txt>
            </Row>
          ))}
        </View>
      )}
    </View>
  );
}

function ItemPicker({ onDone, data, loading }: { onDone: () => void; data: RateList | null; loading: boolean }) {
  const { c } = useTheme();
  const b = useBasket();
  const [q, setQ] = useState('');
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => !q.trim() || [r.itemName, r.brandName, r.grade].some((x) => String(x ?? '').toLowerCase().includes(q.trim().toLowerCase()))), [data, q]);
  const inB = new Set(b.lines.map((l) => l.key));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt size={15} w={600}>{t('Add items')}</Txt>
        <Pressable onPress={onDone} hitSlop={8}><Txt size={13} w={500} color="t2">{t('Done')}</Txt></Pressable>
      </View>
      <SearchBox value={q} onChangeText={setQ} placeholder={t('Search item, brand or grade')} />
      {loading && !data ? <Loading /> : !rows.length ? <Empty icon="yarn" title={t('No published rates')} text={t('Publish today\'s rates in the ERP first.')} /> : (
        <View>
          {rows.map((r, i) => {
            const on = inB.has(lineKey(r));
            return (
              <Row key={lineKey(r)} last={i === rows.length - 1} onPress={() => (on ? basket.remove(lineKey(r)) : basket.add({ itemId: r.itemId, itemName: r.itemName, brandId: r.brandId, brandName: r.brandName, grade: r.grade, listRate: r.rate, gstRate: r.gstRate }))}>
                {r.brandName ? <Initials text={initials(r.brandName)} /> : <Initials icon="yarn" />}
                <View style={{ flex: 1, minWidth: 0 }}><Txt w={500} numberOfLines={1}>{r.itemName}</Txt><Txt size={12} color="t3">{[r.brandName, r.grade].filter(Boolean).join(' · ') || 'All brands'}</Txt></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt w={600} num>{rate(r.rate)}</Txt>
                  <Txt size={11} color="t3" num>{t('Dhara')} {rate(r.rate + (data?.dharaExtra ?? 1))}</Txt>
                </View>
                <Icon name={on ? 'check' : 'plus'} size={18} color={on ? c.ok : c.t1} />
              </Row>
            );
          })}
        </View>
      )}
    </View>
  );
}

export default function Book() {
  const b = useBasket();
  // coming from a party's page: straight to adding items
  const [picking, setPicking] = useState(() => !!basket.get().partyId && !basket.get().lines.length);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tot = basketTotals(b.lines);
  // today's list: the rates are VND (pay in 1 day); Dhara (15 days) = rate + the day's difference
  const { data, loading } = useApi<RateList>('/sales-app/rates');
  const terms = data?.terms ?? { vndDays: 1, dharaDays: 15 };
  const extra = data?.dharaExtra ?? 1;
  useEffect(() => { basket.setTerm({ dharaExtra: extra, vndDays: terms.vndDays }); }, [extra, terms.vndDays]);
  const days = b.term.creditDays ?? terms.vndDays;
  const dhara = days > terms.vndDays;

  const submit = async () => {
    if (!b.partyId || !tot.ready) return;
    setBusy(true); setError(null);
    try {
      const o = await post<{ id: number; number: string; status: string }>('/sales-app/book', { partyId: b.partyId, lines: basket.payload(), remark: b.remark.trim() || null, creditDays: days });
      basket.clear();
      router.replace(o.status === 'PENDING_APPROVAL' ? `/sales/review/${o.id}` : `/sales/home`);
    } catch (e) { setError(e instanceof ApiError ? e.message : t('Could not book. Please try again.')); } finally { setBusy(false); }
  };

  return (
    <Page
      header={<BackHeader title={t('Book a sauda')} subtitle={b.partyName ?? 'Choose the party'} onBack={() => { router.back(); }} />}
      footer={b.partyId && b.lines.length && !picking ? (
        <Footer>
          {error ? <Notice tone="red" icon="alert" text={error} /> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt size={13} color="t2">{kg(tot.qty)}</Txt>
            <Txt size={13} w={600} num>{rupees(tot.total)} {t('with GST')}</Txt>
          </View>
          <Button primary title={t('Book sauda')} loading={busy} disabled={!tot.ready} onPress={submit} />
        </Footer>
      ) : undefined}
      gap={12}>
      {!b.partyId ? <PartyPicker onPicked={() => setPicking(true)} /> : (
        <>
          <Row last onPress={() => { basket.setParty(null, null); }}>
            <Initials text={initials(b.partyName)} />
            <View style={{ flex: 1 }}><Txt w={600}>{b.partyName}</Txt><Txt size={12} color="t3">{t('Tap to change party')}</Txt></View>
            <Icon name="x" size={18} />
          </Row>
          {picking ? <ItemPicker onDone={() => setPicking(false)} data={data} loading={loading} /> : (
            <>
              {/* payment term: every line takes its rate */}
              <View style={{ gap: 6 }}>
                <Txt size={15} w={600}>{t('Payment')}</Txt>
                <Seg fill value={dhara ? 'dhara' : 'vnd'} onChange={(k) => basket.setTerm({ creditDays: k === 'dhara' ? terms.dharaDays : terms.vndDays })}
                  items={[{ key: 'vnd', label: `${t('VND')} · ${t('{n} day', { n: terms.vndDays })}` }, { key: 'dhara', label: `${t('Dhara')} · ${t('{n} days', { n: terms.dharaDays })}` }]} />
                <Txt size={12} color="t3">{t('Dhara is ₹ {x} a kg more than VND today.', { x: extra.toFixed(2) })}</Txt>
              </View>
              {b.lines.map((l) => <OrderLineEditor key={l.key} l={l} offerLabel="Different rate" anyRate />)}
              <Button title={b.lines.length ? 'Add another item' : 'Add items'} icon="plus" onPress={() => setPicking(true)} />
              {b.lines.length > 0 && !tot.ready && <Notice text={t('Enter the quantity (kg) for every item.')} />}
              <Field label={t('Note')}><Input value={b.remark} onChangeText={basket.setRemark} maxLength={180} placeholder={t('Optional')} /></Field>
              <Txt size={12} color="t3">A rate below today&apos;s, or a party over its credit limit, sends the sauda for approval.</Txt>
            </>
          )}
        </>
      )}
    </Page>
  );
}
